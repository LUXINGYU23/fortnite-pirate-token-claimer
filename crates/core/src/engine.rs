use crate::protocol::{
    CSRF_PATH, JAM_TRACKS_PATH, PROFILE_PATH, PURCHASE_PATH, ParsedMainShop, PurchaseOutcome,
    SHOP_PATH, build_free_purchase_form, category_data_path, parse_balance_response,
    parse_category_response, parse_csrf_response, parse_jam_tracks_response,
    parse_purchase_response, parse_shop_response,
};
use crate::shop::{
    CategoryBucket, Offer, OfferCategory, ShopSnapshot, build_claim_plan, has_active_pirate_token,
    is_valid_category_slug, merge_offer_lists,
};
use futures::stream::{self, StreamExt};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::pin::Pin;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};

pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + 'a>>;

#[derive(Debug, Clone)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}

/// Abstract HTTP + timer transport implemented by the WASM bridge (in browser)
/// or by mocks in unit tests.
pub trait ShopTransport {
    fn get(&self, path: String) -> BoxFuture<'_, Result<HttpResponse, String>>;
    fn post_form(
        &self,
        path: String,
        form_body: String,
    ) -> BoxFuture<'_, Result<HttpResponse, String>>;
    fn sleep_ms(&self, ms: u32) -> BoxFuture<'_, ()>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimConfig {
    /// Concurrent purchase requests (clamped to 1..=4, default 2 for gentle pacing).
    pub concurrency: usize,
    /// Delay between consecutive claims per worker in milliseconds (default 250ms).
    pub request_delay_ms: u32,
    /// Max attempts per offer on transient/rate-limit errors (default 4).
    pub max_retries: usize,
    /// If true, only inspects the shop and reports what would be claimed; never calls purchase.
    pub dry_run: bool,
    /// Additional category slugs discovered from the live shop page DOM (e.g. `kicks`, `vehicles`).
    #[serde(default)]
    pub extra_categories: Vec<String>,
    /// Optional subset of categories selected by the user in the Category Picker UI.
    /// When `None`, every free category is claimed.
    #[serde(default)]
    pub selected_categories: Option<Vec<OfferCategory>>,
}

impl Default for ClaimConfig {
    fn default() -> Self {
        Self {
            concurrency: 2,
            request_delay_ms: 250,
            max_retries: 4,
            dry_run: false,
            extra_categories: Vec::new(),
            selected_categories: None,
        }
    }
}

impl ClaimConfig {
    pub fn sanitized(&self) -> Self {
        Self {
            concurrency: self.concurrency.clamp(1, 4),
            request_delay_ms: self.request_delay_ms.min(5_000),
            max_retries: self.max_retries.clamp(1, 6),
            dry_run: self.dry_run,
            extra_categories: self
                .extra_categories
                .iter()
                .map(|s| s.to_ascii_lowercase())
                .filter(|s| is_valid_category_slug(s))
                .take(12)
                .collect(),
            selected_categories: self.selected_categories.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum NoticeKind {
    SignInRequired,
    NoPirateToken,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ItemStatus {
    Working,
    Claimed,
    ViaBundle,
    AlreadyOwned,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfferSummary {
    pub offer_id: String,
    pub title: String,
    pub category: OfferCategory,
    pub is_bundle: bool,
    pub is_jam_track: bool,
    pub base_price: i64,
    pub image_url: Option<String>,
    pub color1: Option<String>,
    pub color2: Option<String>,
}

impl From<&Offer> for OfferSummary {
    fn from(o: &Offer) -> Self {
        Self {
            offer_id: o.offer_id.clone(),
            title: o.title.clone(),
            category: o.category(),
            is_bundle: o.is_bundle(),
            is_jam_track: o.is_jam_track(),
            base_price: o.base_price,
            image_url: o.image_url.clone(),
            color1: o.color1.clone(),
            color2: o.color2.clone(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotCoveredItem {
    pub title: String,
    pub currency_type: Option<String>,
    pub final_price: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FailedItem {
    pub offer_id: String,
    pub title: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopInspection {
    pub logged_in: bool,
    pub has_token: bool,
    pub jam_tracks_loaded: bool,
    pub scanned_routes: Vec<String>,
    pub free_bundles: usize,
    pub free_singles: usize,
    pub free_jam_tracks: usize,
    pub total_free: usize,
    pub total_vbucks_value: i64,
    pub already_owned: usize,
    pub not_covered: usize,
    pub vbucks_balance: Option<i64>,
    pub categories: Vec<CategoryBucket>,
    pub preview_items: Vec<OfferSummary>,
    pub owned_free_items: Vec<OfferSummary>,
    pub not_covered_items: Vec<NotCoveredItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimReport {
    pub dry_run: bool,
    pub stopped: bool,
    pub safety_aborted: bool,
    pub jam_tracks_loaded: bool,
    pub scanned_routes: Vec<String>,
    pub claimed: usize,
    pub claimed_vbucks_value: i64,
    pub granted_cosmetics: usize,
    pub via_bundle: usize,
    pub already_owned: usize,
    pub failed: Vec<FailedItem>,
    pub not_covered: Vec<NotCoveredItem>,
    pub start_balance: Option<i64>,
    pub end_balance: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ClaimEvent {
    Status {
        message: String,
    },
    Notice {
        kind: NoticeKind,
        message: String,
    },
    PlanReady {
        total_free: usize,
        bundles: usize,
        singles: usize,
        jam_tracks: usize,
        not_covered: usize,
        jam_tracks_loaded: bool,
        scanned_routes: Vec<String>,
        start_balance: Option<i64>,
        dry_run: bool,
        items: Vec<OfferSummary>,
    },
    ItemUpdate {
        offer_id: String,
        title: String,
        status: ItemStatus,
        detail: Option<String>,
        granted: usize,
    },
    BalanceChecked {
        phase: String,
        start: Option<i64>,
        current: Option<i64>,
    },
    Finished {
        report: ClaimReport,
    },
    Error {
        message: String,
    },
}

/// Inspects the full shop (main shop + Jam Tracks + any discovered category sub-routes)
/// without performing any purchases.
pub async fn inspect_shop<T: ShopTransport>(
    transport: &T,
    extra_categories: &[String],
) -> Result<ShopInspection, String> {
    let (shop_res, bal_res) = futures::future::join(
        load_all_shops(transport, extra_categories),
        get_balance(transport),
    )
    .await;
    let shop = shop_res?;
    let has_token = shop.logged_in && has_active_pirate_token(&shop.offers);
    let plan = build_claim_plan(&shop.offers, None);

    let mut preview_items = Vec::with_capacity(plan.total_free());
    for o in plan.bundles.iter().chain(plan.singles.iter()) {
        preview_items.push(OfferSummary::from(o));
    }
    let owned_free_items: Vec<OfferSummary> = plan.owned_free.iter().map(OfferSummary::from).collect();
    let not_covered_items = plan
        .not_covered
        .iter()
        .map(|o| NotCoveredItem {
            title: o.title.clone(),
            currency_type: o.currency_type.clone(),
            final_price: o.final_price,
        })
        .collect();

    Ok(ShopInspection {
        logged_in: shop.logged_in,
        has_token,
        jam_tracks_loaded: shop.jam_tracks_loaded,
        scanned_routes: shop.scanned_routes,
        free_bundles: plan.bundles.len(),
        free_singles: plan.singles.len().saturating_sub(plan.free_jam_tracks),
        free_jam_tracks: plan.free_jam_tracks,
        total_free: plan.total_free(),
        total_vbucks_value: plan.total_vbucks_value,
        already_owned: plan.already_owned,
        not_covered: plan.not_covered.len(),
        vbucks_balance: bal_res,
        categories: plan.categories,
        preview_items,
        owned_free_items,
        not_covered_items,
    })
}

/// Executes the bundle-first free-item claiming workflow across the main Item Shop,
/// the full Jam Tracks catalog, and any discovered category sub-routes.
pub async fn run_claim<T, F>(
    transport: &T,
    config: ClaimConfig,
    stop: Arc<AtomicBool>,
    mut emit: F,
) -> Result<ClaimReport, String>
where
    T: ShopTransport,
    F: FnMut(ClaimEvent),
{
    let cfg = config.sanitized();
    let emit_cell = Mutex::new(&mut emit);

    let send = |ev: ClaimEvent| {
        if let Ok(mut f) = emit_cell.lock() {
            (**f)(ev);
        }
    };

    send(ClaimEvent::Status {
        message: "Scanning Item Shop, Jam Tracks & categories…".to_string(),
    });

    let (shop_res, csrf_res, start_balance) = futures::future::join3(
        load_all_shops(transport, &cfg.extra_categories),
        get_csrf(transport),
        get_balance(transport),
    )
    .await;

    let shop = shop_res?;
    if !shop.logged_in {
        let msg = "Not signed in on fortnite.com. Please sign in with your Pirate Token account."
            .to_string();
        send(ClaimEvent::Notice {
            kind: NoticeKind::SignInRequired,
            message: msg.clone(),
        });
        return Err(msg);
    }

    if !has_active_pirate_token(&shop.offers) {
        let msg = "No active Pirate Shop Access token detected on this account. Nothing was bought."
            .to_string();
        send(ClaimEvent::Notice {
            kind: NoticeKind::NoPirateToken,
            message: msg.clone(),
        });
        return Err(msg);
    }

    let selected_set: Option<HashSet<OfferCategory>> = cfg
        .selected_categories
        .as_ref()
        .map(|v| v.iter().copied().collect());
    let plan = build_claim_plan(&shop.offers, selected_set.as_ref());
    let not_covered_items: Vec<NotCoveredItem> = plan
        .not_covered
        .iter()
        .map(|o| NotCoveredItem {
            title: o.title.clone(),
            currency_type: o.currency_type.clone(),
            final_price: o.final_price,
        })
        .collect();

    let all_targets: Vec<OfferSummary> = plan
        .bundles
        .iter()
        .chain(plan.singles.iter())
        .map(OfferSummary::from)
        .collect();

    send(ClaimEvent::PlanReady {
        total_free: plan.total_free(),
        bundles: plan.bundles.len(),
        singles: plan.singles.len().saturating_sub(plan.free_jam_tracks),
        jam_tracks: plan.free_jam_tracks,
        not_covered: not_covered_items.len(),
        jam_tracks_loaded: shop.jam_tracks_loaded,
        scanned_routes: shop.scanned_routes.clone(),
        start_balance,
        dry_run: cfg.dry_run,
        items: all_targets,
    });

    if cfg.dry_run || plan.total_free() == 0 {
        let report = ClaimReport {
            dry_run: cfg.dry_run,
            stopped: false,
            safety_aborted: false,
            jam_tracks_loaded: shop.jam_tracks_loaded,
            scanned_routes: shop.scanned_routes,
            claimed: 0,
            claimed_vbucks_value: 0,
            granted_cosmetics: 0,
            via_bundle: 0,
            already_owned: 0,
            failed: Vec::new(),
            not_covered: not_covered_items,
            start_balance,
            end_balance: start_balance,
        };
        send(ClaimEvent::Finished {
            report: report.clone(),
        });
        return Ok(report);
    }

    let csrf_token = Mutex::new(csrf_res?);
    let stats = Mutex::new(RunningStats::default());
    let safety_aborted = Arc::new(AtomicBool::new(false));

    // Phase 1: Claim bundles first (largest base_price first).
    if !plan.bundles.is_empty() && !stop.load(Ordering::Relaxed) {
        send(ClaimEvent::Status {
            message: format!("Opening {} bundles…", plan.bundles.len()),
        });
        process_batch(
            transport,
            &plan.bundles,
            &cfg,
            &csrf_token,
            &stop,
            &stats,
            &send,
        )
        .await;
    }

    // Mid-run safety verification + deduplicate singles/tracks already granted by bundles.
    let mut remaining_singles = plan.singles;
    if !stop.load(Ordering::Relaxed) && !remaining_singles.is_empty() {
        if !plan.bundles.is_empty() {
            send(ClaimEvent::Status {
                message: "Verifying V-Bucks balance & filtering bundle items…".to_string(),
            });
            let (shop2_res, mid_bal) = futures::future::join(
                load_all_shops(transport, &cfg.extra_categories),
                get_balance(transport),
            )
            .await;

            send(ClaimEvent::BalanceChecked {
                phase: "mid-run".to_string(),
                start: start_balance,
                current: mid_bal,
            });

            if let (Some(sb), Some(mb)) = (start_balance, mid_bal)
                && mb < sb
            {
                safety_aborted.store(true, Ordering::Relaxed);
                stop.store(true, Ordering::Relaxed);
                let msg = format!(
                    "Safety stop: V-Bucks balance changed from {sb} to {mb}. Claiming aborted immediately."
                );
                send(ClaimEvent::Error {
                    message: msg.clone(),
                });
                return Err(msg);
            }

            if let Ok(shop2) = shop2_res {
                let fresh: HashMap<String, Offer> = shop2
                    .offers
                    .into_iter()
                    .map(|o| (o.offer_id.clone(), o))
                    .collect();

                let mut next_singles = Vec::with_capacity(remaining_singles.len());
                for offer in remaining_singles {
                    if let Some(updated) = fresh.get(&offer.offer_id) {
                        if updated.is_owned() {
                            if let Ok(mut s) = stats.lock() {
                                s.via_bundle += 1;
                            }
                            send(ClaimEvent::ItemUpdate {
                                offer_id: offer.offer_id.clone(),
                                title: offer.title.clone(),
                                status: ItemStatus::ViaBundle,
                                detail: Some("Granted via bundle".to_string()),
                                granted: 0,
                            });
                            continue;
                        }
                        if !updated.is_free_vbucks() {
                            let reason = "No longer free (skipped)".to_string();
                            if let Ok(mut s) = stats.lock() {
                                s.failed.push(FailedItem {
                                    offer_id: offer.offer_id.clone(),
                                    title: offer.title.clone(),
                                    reason: reason.clone(),
                                });
                            }
                            send(ClaimEvent::ItemUpdate {
                                offer_id: offer.offer_id.clone(),
                                title: offer.title.clone(),
                                status: ItemStatus::Failed,
                                detail: Some(reason),
                                granted: 0,
                            });
                            continue;
                        }
                    }
                    next_singles.push(offer);
                }
                remaining_singles = next_singles;
            }
        }

        // Phase 2: Claim remaining free singles & Jam Tracks.
        if !stop.load(Ordering::Relaxed) && !remaining_singles.is_empty() {
            send(ClaimEvent::Status {
                message: format!("Claiming {} remaining items & Jam Tracks…", remaining_singles.len()),
            });
            process_batch(
                transport,
                &remaining_singles,
                &cfg,
                &csrf_token,
                &stop,
                &stats,
                &send,
            )
            .await;
        }
    }

    let end_balance = get_balance(transport).await;
    send(ClaimEvent::BalanceChecked {
        phase: "final".to_string(),
        start: start_balance,
        current: end_balance,
    });

    let final_stats = stats.into_inner().unwrap_or_default();
    let report = ClaimReport {
        dry_run: false,
        stopped: stop.load(Ordering::Relaxed),
        safety_aborted: safety_aborted.load(Ordering::Relaxed),
        jam_tracks_loaded: shop.jam_tracks_loaded,
        scanned_routes: shop.scanned_routes,
        claimed: final_stats.claimed,
        claimed_vbucks_value: final_stats.claimed_vbucks_value,
        granted_cosmetics: final_stats.granted_cosmetics,
        via_bundle: final_stats.via_bundle,
        already_owned: final_stats.already_owned,
        failed: final_stats.failed,
        not_covered: not_covered_items,
        start_balance,
        end_balance,
    };

    send(ClaimEvent::Finished {
        report: report.clone(),
    });
    Ok(report)
}

#[derive(Default)]
struct RunningStats {
    claimed: usize,
    claimed_vbucks_value: i64,
    granted_cosmetics: usize,
    via_bundle: usize,
    already_owned: usize,
    failed: Vec<FailedItem>,
}

async fn process_batch<T, S>(
    transport: &T,
    offers: &[Offer],
    cfg: &ClaimConfig,
    csrf_token: &Mutex<String>,
    stop: &Arc<AtomicBool>,
    stats: &Mutex<RunningStats>,
    send: &S,
) where
    T: ShopTransport,
    S: Fn(ClaimEvent),
{
    stream::iter(offers.iter())
        .for_each_concurrent(cfg.concurrency, |offer| async move {
            if stop.load(Ordering::Relaxed) {
                return;
            }
            send(ClaimEvent::ItemUpdate {
                offer_id: offer.offer_id.clone(),
                title: offer.title.clone(),
                status: ItemStatus::Working,
                detail: None,
                granted: 0,
            });

            let outcome = claim_single(transport, offer, cfg, csrf_token, stop).await;
            match outcome {
                PurchaseOutcome::Claimed { granted } => {
                    if let Ok(mut s) = stats.lock() {
                        s.claimed += 1;
                        s.claimed_vbucks_value += offer.base_price.max(0);
                        s.granted_cosmetics += granted;
                    }
                    send(ClaimEvent::ItemUpdate {
                        offer_id: offer.offer_id.clone(),
                        title: offer.title.clone(),
                        status: ItemStatus::Claimed,
                        detail: None,
                        granted,
                    });
                }
                PurchaseOutcome::AlreadyOwned => {
                    if let Ok(mut s) = stats.lock() {
                        s.already_owned += 1;
                    }
                    send(ClaimEvent::ItemUpdate {
                        offer_id: offer.offer_id.clone(),
                        title: offer.title.clone(),
                        status: ItemStatus::AlreadyOwned,
                        detail: Some("Already owned".to_string()),
                        granted: 0,
                    });
                }
                PurchaseOutcome::Failed(reason)
                | PurchaseOutcome::Retryable(reason)
                | PurchaseOutcome::CsrfExpired(reason) => {
                    if let Ok(mut s) = stats.lock() {
                        s.failed.push(FailedItem {
                            offer_id: offer.offer_id.clone(),
                            title: offer.title.clone(),
                            reason: reason.clone(),
                        });
                    }
                    send(ClaimEvent::ItemUpdate {
                        offer_id: offer.offer_id.clone(),
                        title: offer.title.clone(),
                        status: ItemStatus::Failed,
                        detail: Some(reason),
                        granted: 0,
                    });
                }
            }

            if cfg.request_delay_ms > 0 && !stop.load(Ordering::Relaxed) {
                transport.sleep_ms(cfg.request_delay_ms).await;
            }
        })
        .await;
}

async fn claim_single<T: ShopTransport>(
    transport: &T,
    offer: &Offer,
    cfg: &ClaimConfig,
    csrf_token: &Mutex<String>,
    stop: &Arc<AtomicBool>,
) -> PurchaseOutcome {
    for attempt in 0..cfg.max_retries {
        if stop.load(Ordering::Relaxed) {
            return PurchaseOutcome::Failed("Stopped".to_string());
        }

        let current_csrf = csrf_token
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let form = build_free_purchase_form(&current_csrf, &offer.offer_id);

        let resp = transport
            .post_form(PURCHASE_PATH.to_string(), form)
            .await;

        let outcome = match resp {
            Ok(http) => parse_purchase_response(http.status, &http.body),
            Err(e) => PurchaseOutcome::Retryable(e),
        };

        match outcome {
            PurchaseOutcome::Claimed { .. } | PurchaseOutcome::AlreadyOwned => return outcome,
            PurchaseOutcome::CsrfExpired(err) => {
                if attempt < 2
                    && let Ok(fresh) = get_csrf(transport).await
                {
                    if let Ok(mut guard) = csrf_token.lock() {
                        *guard = fresh;
                    }
                    continue;
                }
                return PurchaseOutcome::Failed(err);
            }
            PurchaseOutcome::Retryable(err) => {
                if attempt + 1 < cfg.max_retries {
                    let backoff_ms = 2000u32.saturating_mul((attempt as u32) + 1);
                    transport.sleep_ms(backoff_ms).await;
                    continue;
                }
                return PurchaseOutcome::Failed(format!("Rate-limit/timeout retries exhausted: {err}"));
            }
            PurchaseOutcome::Failed(_) => return outcome,
        }
    }

    PurchaseOutcome::Failed("Epic asked to slow down — please try again shortly".to_string())
}

async fn load_all_shops<T: ShopTransport>(
    transport: &T,
    extra_categories: &[String],
) -> Result<ShopSnapshot, String> {
    let (main_res, jam_res) =
        futures::future::join(load_main_shop(transport), load_jam_tracks(transport)).await;

    let main_shop = main_res?;
    let mut scanned_routes = vec!["item-shop".to_string()];
    let mut offer_lists = vec![main_shop.offers];

    let jam_tracks_loaded = match jam_res {
        Ok(jam_offers) => {
            scanned_routes.push("jam-tracks".to_string());
            offer_lists.push(jam_offers);
            true
        }
        Err(_) => false,
    };

    // Collect additional single-segment category sub-routes discovered from both
    // the main shop JSON and the live shop page DOM (skipping `jam-tracks` already loaded).
    let mut seen_slugs: HashSet<String> = HashSet::new();
    seen_slugs.insert("jam-tracks".to_string());
    let mut dynamic_slugs: Vec<String> = Vec::new();
    for slug in main_shop
        .discovered_slugs
        .into_iter()
        .chain(extra_categories.iter().cloned())
    {
        let lower = slug.to_ascii_lowercase();
        if is_valid_category_slug(&lower) && seen_slugs.insert(lower.clone()) {
            dynamic_slugs.push(lower);
        }
    }

    if !dynamic_slugs.is_empty() {
        let fetched: Vec<(String, Result<Vec<Offer>, String>)> =
            stream::iter(dynamic_slugs.into_iter())
                .map(|slug| async move {
                    let res = load_category(transport, &slug).await;
                    (slug, res)
                })
                .buffer_unordered(3)
                .collect()
                .await;

        for (slug, res) in fetched {
            if let Ok(offers) = res
                && !offers.is_empty()
            {
                scanned_routes.push(slug);
                offer_lists.push(offers);
            }
        }
    }

    Ok(ShopSnapshot {
        logged_in: main_shop.logged_in,
        offers: merge_offer_lists(offer_lists),
        jam_tracks_loaded,
        scanned_routes,
    })
}

async fn load_main_shop<T: ShopTransport>(transport: &T) -> Result<ParsedMainShop, String> {
    let resp = transport.get(SHOP_PATH.to_string()).await?;
    if !(200..300).contains(&resp.status) {
        return Err(format!("读取商城失败 (HTTP {})", resp.status));
    }
    parse_shop_response(&resp.body)
}

async fn load_jam_tracks<T: ShopTransport>(transport: &T) -> Result<Vec<Offer>, String> {
    let resp = transport.get(JAM_TRACKS_PATH.to_string()).await?;
    if !(200..300).contains(&resp.status) {
        return Err(format!("读取唱片目录失败 (HTTP {})", resp.status));
    }
    parse_jam_tracks_response(&resp.body)
}

async fn load_category<T: ShopTransport>(
    transport: &T,
    slug: &str,
) -> Result<Vec<Offer>, String> {
    let path = category_data_path(slug)
        .ok_or_else(|| format!("Invalid category slug: {slug}"))?;
    let resp = transport.get(path).await?;
    if !(200..300).contains(&resp.status) {
        return Err(format!("HTTP {}", resp.status));
    }
    parse_category_response(&resp.body)
}

async fn get_csrf<T: ShopTransport>(transport: &T) -> Result<String, String> {
    let resp = transport.get(CSRF_PATH.to_string()).await?;
    if !(200..300).contains(&resp.status) {
        return Err(format!("获取 CSRF Token 失败 (HTTP {})", resp.status));
    }
    parse_csrf_response(&resp.body)
}

async fn get_balance<T: ShopTransport>(transport: &T) -> Option<i64> {
    let resp = transport.get(PROFILE_PATH.to_string()).await.ok()?;
    if !(200..300).contains(&resp.status) {
        return None;
    }
    parse_balance_response(&resp.body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    struct MockTransport {
        shop_calls: AtomicUsize,
        purchase_forms: Mutex<Vec<String>>,
        balance_sequence: Mutex<Vec<i64>>,
        shop_first: String,
        shop_second: String,
        jam_tracks: String,
        kicks_cat: String,
    }

    impl MockTransport {
        fn new(balance_sequence: Vec<i64>) -> Self {
            // Main shop: 1 free bundle + 2 free singles (1 granted by bundle).
            let shop_first = r#"[
                {"_1": 2},
                "routes/item-shop._index",
                {"_3": 4},
                "data",
                {"_5": 6, "_7": 8},
                "isLoggedIn",
                true,
                "items",
                [9, 10, 11],
                {"_12": 13, "_14": 15, "_16": 17, "_18": 19, "_20": 21},
                {"_12": 22, "_14": 23, "_16": 24, "_18": 19, "_20": 25},
                {"_12": 26, "_14": 27, "_16": 24, "_18": 19, "_20": 25},
                "offerId", "bundle_1",
                "title", "Pirate Bundle",
                "assetType", "dynamicbundle",
                "ownershipStatus", "notOwned",
                "pricing", {"_28": 29, "_30": 31, "_32": 33},
                "single_in_bundle", "Bundled Emote",
                "item", {"_28": 29, "_30": 31, "_32": 34},
                "single_other", "Standalone Wrap",
                "currencyType", "MtxCurrency",
                "finalPrice", 0,
                "basePrice", 2000,
                500
            ]"#
            .to_string();

            let shop_second = shop_first.replace(
                r#"{"_12": 22, "_14": 23, "_16": 24, "_18": 19, "_20": 25}"#,
                r#"{"_12": 22, "_14": 23, "_16": 24, "_18": 35, "_20": 25}"#,
            );
            let shop_second = shop_second.trim_end().strip_suffix(']').unwrap().to_string()
                + r#", "owned"]"#;

            // Jam Tracks sub-route: 1 real track + 1 dummy TBD track (must be skipped).
            let jam_tracks = r#"[
                {"_1": 2},
                "routes/item-shop.jam-tracks._index",
                {"_3": 4},
                "data",
                {"_5": 6},
                "jamTracks",
                [7, 8],
                {"_9": 10, "_11": 12, "_13": 14, "_15": 16},
                {"_9": 17, "_11": 12, "_13": 14, "_15": 18},
                "title", "Take On Me",
                "artist", "a-ha",
                "ownershipStatus", "notOwned",
                "forSale", {"_19": 20, "_21": 22},
                "TBD",
                {"_19": 23, "_21": 22},
                "offerId", "jam_offer_1",
                "pricing", {"_24": 25, "_26": 27, "_28": 29},
                "jam_tbd_dummy",
                "currencyType", "MtxCurrency",
                "finalPrice", 0,
                "basePrice", 500
            ]"#
            .to_string();

            // Dynamic category sub-route `/item-shop/kicks.data`.
            let kicks_cat = r#"[
                {"_1": 2},
                "routes/item-shop.kicks._index",
                {"_3": 4},
                "data",
                {"_5": 6},
                "offers",
                [7],
                {"_8": 9, "_10": 11, "_12": 13, "_14": 15},
                "offerId", "kicks_offer_1",
                "title", "Pirate Sneakers",
                "ownershipStatus", "notOwned",
                "pricing", {"_16": 17, "_18": 19, "_20": 21},
                "currencyType", "MtxCurrency",
                "finalPrice", 0,
                "basePrice", 800
            ]"#
            .to_string();

            Self {
                shop_calls: AtomicUsize::new(0),
                purchase_forms: Mutex::new(Vec::new()),
                balance_sequence: Mutex::new(balance_sequence),
                shop_first,
                shop_second,
                jam_tracks,
                kicks_cat,
            }
        }
    }

    impl ShopTransport for MockTransport {
        fn get(&self, path: String) -> BoxFuture<'_, Result<HttpResponse, String>> {
            Box::pin(async move {
                if path == SHOP_PATH {
                    let n = self.shop_calls.fetch_add(1, Ordering::SeqCst);
                    let body = if n == 0 {
                        self.shop_first.clone()
                    } else {
                        self.shop_second.clone()
                    };
                    return Ok(HttpResponse { status: 200, body });
                }
                if path == JAM_TRACKS_PATH {
                    return Ok(HttpResponse {
                        status: 200,
                        body: self.jam_tracks.clone(),
                    });
                }
                if path == "/item-shop/kicks.data" {
                    return Ok(HttpResponse {
                        status: 200,
                        body: self.kicks_cat.clone(),
                    });
                }
                if path == CSRF_PATH {
                    let body = r#"[
                        {"_1": 2},
                        "routes/item-shop.resources.csrf-token",
                        {"_3": 4},
                        "data",
                        {"_5": 6},
                        "csrfToken",
                        "test_csrf_123"
                    ]"#
                    .to_string();
                    return Ok(HttpResponse { status: 200, body });
                }
                if path == PROFILE_PATH {
                    let mut seq = self.balance_sequence.lock().unwrap();
                    let bal = if seq.len() > 1 { seq.remove(0) } else { seq[0] };
                    let body = format!(
                        r#"[
                            {{"_1": 2}},
                            "routes/item-shop.resources.get-profile",
                            {{"_3": 4}},
                            "data",
                            {{"_5": 6}},
                            "fortniteProfile",
                            {{"_7": 8}},
                            "vbucksWallet",
                            {{"_9": 10}},
                            "balance",
                            {bal}
                        ]"#
                    );
                    return Ok(HttpResponse { status: 200, body });
                }
                Err(format!("unexpected path: {path}"))
            })
        }

        fn post_form(
            &self,
            path: String,
            form_body: String,
        ) -> BoxFuture<'_, Result<HttpResponse, String>> {
            Box::pin(async move {
                assert_eq!(path, PURCHASE_PATH);
                assert!(
                    form_body.contains("expectedTotalPrice=0"),
                    "must hardcode expectedTotalPrice=0"
                );
                self.purchase_forms.lock().unwrap().push(form_body);
                let body = r#"[
                    {"_1": 2},
                    "data",
                    {"_3": 4, "_1": 5},
                    "success",
                    true,
                    {"_6": 7},
                    "notifications",
                    [8],
                    {"_9": 10},
                    "lootResult",
                    {"_11": 12},
                    "items",
                    [13],
                    {"_14": 15},
                    "itemType",
                    "AthenaCharacter:cid_test"
                ]"#
                .to_string();
                Ok(HttpResponse { status: 200, body })
            })
        }

        fn sleep_ms(&self, _ms: u32) -> BoxFuture<'_, ()> {
            Box::pin(async {})
        }
    }

    #[test]
    fn claims_bundles_jam_tracks_and_dynamic_categories() {
        let transport = MockTransport::new(vec![1500, 1500, 1500]);
        let stop = Arc::new(AtomicBool::new(false));
        let mut events = Vec::new();
        let cfg = ClaimConfig {
            concurrency: 1,
            request_delay_ms: 0,
            max_retries: 2,
            dry_run: false,
            extra_categories: vec!["kicks".to_string()],
            selected_categories: None,
        };

        let report = futures::executor::block_on(run_claim(&transport, cfg, stop, |ev| {
            events.push(ev);
        }))
        .unwrap();

        assert!(report.jam_tracks_loaded);
        assert_eq!(
            report.scanned_routes,
            vec!["item-shop", "jam-tracks", "kicks"]
        );
        // bundle_1 + single_other + jam_offer_1 + kicks_offer_1 (TBD skipped, single_in_bundle via bundle!)
        assert_eq!(report.claimed, 4);
        assert_eq!(report.via_bundle, 1);
        assert_eq!(report.start_balance, Some(1500));
        assert_eq!(report.end_balance, Some(1500));
        assert!(report.failed.is_empty());

        let forms = transport.purchase_forms.lock().unwrap();
        assert_eq!(forms.len(), 4);
        assert!(forms[0].contains("offerId=bundle_1"));
        assert!(forms[1].contains("offerId=single_other"));
        assert!(forms[2].contains("offerId=jam_offer_1"));
        assert!(forms[3].contains("offerId=kicks_offer_1"));
    }

    #[test]
    fn aborts_immediately_if_vbucks_balance_drops() {
        let transport = MockTransport::new(vec![1500, 1000]);
        let stop = Arc::new(AtomicBool::new(false));
        let cfg = ClaimConfig {
            concurrency: 1,
            request_delay_ms: 0,
            max_retries: 2,
            dry_run: false,
            extra_categories: Vec::new(),
            selected_categories: None,
        };

        let err = futures::executor::block_on(run_claim(&transport, cfg, stop, |_| {})).unwrap_err();
        assert!(err.contains("Safety stop"));
        assert_eq!(transport.purchase_forms.lock().unwrap().len(), 1);
    }

    #[test]
    fn dry_run_never_sends_purchase_requests() {
        let transport = MockTransport::new(vec![1500]);
        let stop = Arc::new(AtomicBool::new(false));
        let cfg = ClaimConfig {
            dry_run: true,
            ..ClaimConfig::default()
        };

        let report = futures::executor::block_on(run_claim(&transport, cfg, stop, |_| {})).unwrap();
        assert!(report.dry_run);
        assert!(report.jam_tracks_loaded);
        assert_eq!(report.claimed, 0);
        assert!(transport.purchase_forms.lock().unwrap().is_empty());
    }
}
