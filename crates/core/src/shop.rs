use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

const MAX_WALK_DEPTH: usize = 32;

const IGNORED_SUBROUTES: &[&str] = &[
    "login",
    "logout",
    "purchase",
    "resources",
    "search",
    "cart",
    "checkout",
    "faq",
    "help",
    "support",
    "redeem",
    "vbucks",
    "v-bucks",
    "gifts",
    "gifting",
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum OfferCategory {
    Bundles,
    Outfits,
    Sidekicks,
    Emotes,
    Pickaxes,
    BackBlings,
    Gliders,
    Wraps,
    JamTracks,
    Instruments,
    CarCosmetics,
    Kicks,
    Other,
}

impl OfferCategory {
    pub const ALL_ORDERED: &[OfferCategory] = &[
        OfferCategory::Bundles,
        OfferCategory::Sidekicks,
        OfferCategory::Outfits,
        OfferCategory::Emotes,
        OfferCategory::Pickaxes,
        OfferCategory::BackBlings,
        OfferCategory::Gliders,
        OfferCategory::Wraps,
        OfferCategory::JamTracks,
        OfferCategory::Instruments,
        OfferCategory::CarCosmetics,
        OfferCategory::Kicks,
        OfferCategory::Other,
    ];
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub offer_id: String,
    pub title: String,
    pub asset_type: Option<String>,
    pub offer_main_type: Option<String>,
    pub ownership_status: Option<String>,
    pub currency_type: Option<String>,
    pub final_price: Option<i64>,
    pub base_price: i64,
    pub image_url: Option<String>,
    pub color1: Option<String>,
    pub color2: Option<String>,
}

impl Offer {
    /// True strictly when the item is priced at 0 V-Bucks (`MtxCurrency`).
    pub fn is_free_vbucks(&self) -> bool {
        self.final_price == Some(0)
            && self
                .currency_type
                .as_deref()
                .map(|c| c.eq_ignore_ascii_case("MtxCurrency"))
                .unwrap_or(false)
    }

    pub fn is_bundle(&self) -> bool {
        if self
            .asset_type
            .as_deref()
            .map(|s| s.to_ascii_lowercase().contains("bundle"))
            .unwrap_or(false)
        {
            return true;
        }
        self.offer_main_type
            .as_deref()
            .map(|s| s.to_ascii_lowercase().contains("bundle"))
            .unwrap_or(false)
    }

    pub fn is_jam_track(&self) -> bool {
        self.category() == OfferCategory::JamTracks
    }

    pub fn category(&self) -> OfferCategory {
        if self.is_bundle() {
            return OfferCategory::Bundles;
        }
        let combined = format!(
            "{} {}",
            self.asset_type.as_deref().unwrap_or(""),
            self.offer_main_type.as_deref().unwrap_or("")
        )
        .to_ascii_lowercase();

        if combined.contains("jamtrack")
            || combined.contains("jam_track")
            || combined.contains("jam track")
            || combined.contains("sparks_song")
        {
            return OfferCategory::JamTracks;
        }
        if combined.contains("sidekick")
            || combined.contains("companion")
            || combined.contains("pet")
        {
            return OfferCategory::Sidekicks;
        }
        if combined.contains("kick")
            || combined.contains("shoe")
            || combined.contains("footwear")
        {
            return OfferCategory::Kicks;
        }
        if combined.contains("vehicle")
            || combined.contains("car")
            || combined.contains("wheel")
            || combined.contains("boost")
            || combined.contains("decal")
            || combined.contains("drift")
            || combined.contains("suv")
            || combined.contains("trail")
        {
            return OfferCategory::CarCosmetics;
        }
        if combined.contains("instrument")
            || combined.contains("guitar")
            || combined.contains("bass")
            || combined.contains("drum")
            || combined.contains("keytar")
            || combined.contains("mic")
            || combined.contains("sparks_")
        {
            return OfferCategory::Instruments;
        }
        if combined.contains("outfit") || combined.contains("character") {
            return OfferCategory::Outfits;
        }
        if combined.contains("emote") || combined.contains("dance") {
            return OfferCategory::Emotes;
        }
        if combined.contains("pickaxe") || combined.contains("harvesting") {
            return OfferCategory::Pickaxes;
        }
        if combined.contains("backbling")
            || combined.contains("back bling")
            || combined.contains("back_bling")
            || combined.contains("backpack")
        {
            return OfferCategory::BackBlings;
        }
        if combined.contains("glider") {
            return OfferCategory::Gliders;
        }
        if combined.contains("wrap") {
            return OfferCategory::Wraps;
        }
        OfferCategory::Other
    }

    pub fn is_owned(&self) -> bool {
        self.ownership_status
            .as_deref()
            .map(|s| s.eq_ignore_ascii_case("owned"))
            .unwrap_or(false)
    }

    pub fn is_real_money(&self) -> bool {
        self.currency_type
            .as_deref()
            .map(|s| s.eq_ignore_ascii_case("RealMoney"))
            .unwrap_or(false)
    }

    /// Skips Epic's dummy `"TBD"` placeholder entries (which cannot be claimed),
    /// while keeping real songs whose server IDs look like `sid_placeholder_NNN`.
    pub fn is_tbd_placeholder(&self) -> bool {
        has_whole_word_tbd(&self.title) || has_whole_word_tbd(&self.offer_id)
    }
}

fn has_whole_word_tbd(s: &str) -> bool {
    s.split(|c: char| !c.is_ascii_alphanumeric())
        .any(|tok| tok.eq_ignore_ascii_case("tbd"))
}

fn json_as_i64(val: &Value) -> Option<i64> {
    if let Some(i) = val.as_i64() {
        return Some(i);
    }
    if let Some(u) = val.as_u64() {
        return i64::try_from(u).ok();
    }
    if let Some(f) = val.as_f64()
        && f.is_finite()
        && f.fract() == 0.0
    {
        return Some(f as i64);
    }
    if let Some(s) = val.as_str() {
        let cleaned: String = s.chars().filter(|c| c.is_ascii_digit() || *c == '-').collect();
        if !cleaned.is_empty() {
            return cleaned.parse::<i64>().ok();
        }
    }
    None
}

const ORIGINAL_PRICE_KEYS: &[&str] = &[
    "regularPrice",
    "basePrice",
    "originalPrice",
    "strikeoutPrice",
    "fullPrice",
    "listPrice",
    "undiscountedPrice",
    "preDiscountPrice",
    "previousPrice",
    "bundleRegularPrice",
    "totalPrice",
    "discountPrice",
    "regular",
    "base",
    "original",
];

/// Extracts the best pre-discount original V-Bucks price from `pricing` and
/// optionally the parent offer/bundle object (falling back to summing nested
/// child item prices when a dynamic bundle reports `basePrice: 0`).
fn extract_original_price(
    pricing: &serde_json::Map<String, Value>,
    offer_obj: Option<&serde_json::Map<String, Value>>,
) -> i64 {
    let mut best = 0i64;
    for key in ORIGINAL_PRICE_KEYS {
        if let Some(p) = pricing.get(*key).and_then(json_as_i64)
            && p > best
        {
            best = p;
        }
        if let Some(obj) = offer_obj
            && let Some(p) = obj.get(*key).and_then(json_as_i64)
            && p > best
        {
            best = p;
        }
    }
    if best > 0 {
        return best;
    }
    if let Some(fp) = pricing.get("finalPrice").and_then(json_as_i64)
        && fp > 0
    {
        return fp;
    }
    // Fallback for dynamic bundles whose outer price is 0: sum nested item prices if present.
    if let Some(obj) = offer_obj {
        for arr_key in ["items", "bundleItems", "containedItems", "grants"] {
            if let Some(arr) = obj.get(arr_key).and_then(Value::as_array) {
                let mut sum = 0i64;
                for child in arr {
                    if let Some(cm) = child.as_object() {
                        if let Some(cp) = cm.get("pricing").and_then(Value::as_object) {
                            let child_p = extract_original_price(cp, Some(cm));
                            if child_p > 0 {
                                sum += child_p;
                                continue;
                            }
                        }
                        for key in ORIGINAL_PRICE_KEYS {
                            if let Some(p) = cm.get(*key).and_then(json_as_i64)
                                && p > 0
                            {
                                sum += p;
                                break;
                            }
                        }
                    }
                }
                if sum > 0 {
                    return sum;
                }
            }
        }
    }
    0
}

/// Validates a single-segment category slug (e.g. `jam-tracks`, `kicks`, `vehicles`).
pub fn is_valid_category_slug(slug: &str) -> bool {
    let len = slug.len();
    if !(2..=40).contains(&len) {
        return false;
    }
    if !slug
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return false;
    }
    if slug.starts_with('-') || slug.ends_with('-') {
        return false;
    }
    !IGNORED_SUBROUTES.contains(&slug)
}

/// Extracts single-segment `/item-shop/<category>` slugs referenced anywhere
/// inside the decoded shop JSON (such as "View All" links or category tabs).
pub fn discover_category_slugs(root: &Value) -> Vec<String> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    walk_slugs(root, 0, &mut seen, &mut found);
    found
}

fn walk_slugs(val: &Value, depth: usize, seen: &mut HashSet<String>, out: &mut Vec<String>) {
    if depth > MAX_WALK_DEPTH {
        return;
    }
    match val {
        Value::String(s) => {
            if let Some(slug) = extract_category_slug_from_url(s)
                && seen.insert(slug.clone())
            {
                out.push(slug);
            }
        }
        Value::Object(map) => {
            for v in map.values() {
                walk_slugs(v, depth + 1, seen, out);
            }
        }
        Value::Array(items) => {
            for item in items {
                walk_slugs(item, depth + 1, seen, out);
            }
        }
        _ => {}
    }
}

pub fn extract_category_slug_from_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let path = if let Some(rest) = trimmed.strip_prefix("https://www.fortnite.com") {
        rest
    } else if let Some(rest) = trimmed.strip_prefix("https://fortnite.com") {
        rest
    } else if trimmed.starts_with('/') {
        trimmed
    } else {
        return None;
    };

    let without_query = path.split(['?', '#']).next().unwrap_or("");
    let rest = without_query.strip_prefix("/item-shop/")?;
    let slug = rest.trim_end_matches('/');
    if slug.contains('/') {
        return None;
    }
    let lower = slug.to_ascii_lowercase();
    if is_valid_category_slug(&lower) {
        Some(lower)
    } else {
        None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryBucket {
    pub category: OfferCategory,
    pub count: usize,
    pub total_vbucks_value: i64,
    pub preview_images: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopSnapshot {
    pub logged_in: bool,
    pub offers: Vec<Offer>,
    pub jam_tracks_loaded: bool,
    pub scanned_routes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimPlan {
    pub bundles: Vec<Offer>,
    pub singles: Vec<Offer>,
    pub owned_free: Vec<Offer>,
    pub not_covered: Vec<Offer>,
    pub already_owned: usize,
    pub free_jam_tracks: usize,
    pub total_vbucks_value: i64,
    pub categories: Vec<CategoryBucket>,
}

impl ClaimPlan {
    pub fn total_free(&self) -> usize {
        self.bundles.len() + self.singles.len()
    }
}

/// Recursively walks a decoded Item Shop route tree and collects unique offers
/// containing both `offerId` and `pricing` (either directly or inside `forSale`).
pub fn collect_offers(root: &Value) -> Vec<Offer> {
    let mut offers = Vec::new();
    let mut seen_ids = HashSet::new();
    walk_value(root, 0, &mut seen_ids, &mut offers);
    offers
}

/// Parses Epic's dedicated `/item-shop/jam-tracks` route payload where `offerId`
/// and `pricing` live under `track.forSale`, while `title`, `artist`,
/// `ownershipStatus`, and `media.albumArtUrl` live on the parent track object.
pub fn collect_jam_track_offers(root: &Value) -> Vec<Offer> {
    let mut offers = Vec::new();
    let mut seen_ids = HashSet::new();

    if let Some(tracks) = root.get("jamTracks").and_then(Value::as_array) {
        for track in tracks {
            if let Some(offer) = parse_wrapped_offer(track, Some("jamtrack"))
                && !offer.is_tbd_placeholder()
                && seen_ids.insert(offer.offer_id.clone())
            {
                offers.push(offer);
            }
        }
    }

    for extra in collect_offers(root) {
        if !extra.is_tbd_placeholder() && seen_ids.insert(extra.offer_id.clone()) {
            offers.push(extra);
        }
    }

    offers
}

fn parse_wrapped_offer(entry: &Value, default_asset_type: Option<&str>) -> Option<Offer> {
    let obj = entry.as_object()?;
    let sale = obj.get("forSale")?.as_object()?;
    let offer_id = sale.get("offerId").and_then(Value::as_str)?;
    let pricing = sale.get("pricing")?.as_object()?;
    if offer_id.is_empty() {
        return None;
    }

    let raw_title = obj
        .get("title")
        .and_then(Value::as_str)
        .or_else(|| sale.get("title").and_then(Value::as_str))
        .unwrap_or(offer_id);
    let artist = obj
        .get("artist")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let title = match artist {
        Some(a) if !raw_title.contains(a) => format!("{raw_title} - {a}"),
        _ => raw_title.to_string(),
    };

    let asset_type = obj
        .get("assetType")
        .and_then(Value::as_str)
        .or_else(|| sale.get("assetType").and_then(Value::as_str))
        .or(default_asset_type)
        .map(ToString::to_string);
    let offer_main_type = sale
        .get("offerMainType")
        .and_then(Value::as_str)
        .or_else(|| obj.get("offerMainType").and_then(Value::as_str))
        .map(ToString::to_string);
    let ownership_status = obj
        .get("ownershipStatus")
        .and_then(Value::as_str)
        .or_else(|| sale.get("ownershipStatus").and_then(Value::as_str))
        .map(ToString::to_string);
    let currency_type = pricing
        .get("currencyType")
        .and_then(Value::as_str)
        .map(ToString::to_string);
    let final_price = pricing.get("finalPrice").and_then(json_as_i64);
    let base_price = extract_original_price(pricing, Some(sale)).max(extract_original_price(pricing, Some(obj)));
    let image_url = obj
        .get("media")
        .and_then(|m| m.get("albumArtUrl"))
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or_else(|| extract_thumb(obj.get("image")))
        .or_else(|| extract_thumb(sale.get("image")));
    let color1 = obj
        .get("color1")
        .and_then(Value::as_str)
        .or_else(|| sale.get("color1").and_then(Value::as_str))
        .map(ToString::to_string)
        .or_else(|| {
            if default_asset_type == Some("jamtrack") {
                Some("#c084fc".to_string())
            } else {
                None
            }
        });
    let color2 = obj
        .get("color2")
        .and_then(Value::as_str)
        .or_else(|| sale.get("color2").and_then(Value::as_str))
        .map(ToString::to_string)
        .or_else(|| {
            if default_asset_type == Some("jamtrack") {
                Some("#6366f1".to_string())
            } else {
                None
            }
        });

    Some(Offer {
        offer_id: offer_id.to_string(),
        title,
        asset_type,
        offer_main_type,
        ownership_status,
        currency_type,
        final_price,
        base_price,
        image_url,
        color1,
        color2,
    })
}

/// Merges multiple offer lists by `offer_id`, preserving richer metadata
/// (album art, title, colors, ownership status) and filtering out `"TBD"` placeholders.
pub fn merge_offer_lists(lists: Vec<Vec<Offer>>) -> Vec<Offer> {
    let mut order: Vec<String> = Vec::new();
    let mut map: HashMap<String, Offer> = HashMap::new();

    for list in lists {
        for offer in list {
            if offer.is_tbd_placeholder() {
                continue;
            }
            if let Some(existing) = map.get_mut(&offer.offer_id) {
                if !existing.is_owned() && offer.is_owned() {
                    existing.ownership_status = offer.ownership_status;
                }
                if existing.image_url.is_none() && offer.image_url.is_some() {
                    existing.image_url = offer.image_url;
                }
                if existing.asset_type.is_none() && offer.asset_type.is_some() {
                    existing.asset_type = offer.asset_type;
                }
                if existing.offer_main_type.is_none() && offer.offer_main_type.is_some() {
                    existing.offer_main_type = offer.offer_main_type;
                }
                if existing.color1.is_none() && offer.color1.is_some() {
                    existing.color1 = offer.color1;
                }
                if existing.color2.is_none() && offer.color2.is_some() {
                    existing.color2 = offer.color2;
                }
                if existing.title == existing.offer_id && offer.title != offer.offer_id {
                    existing.title = offer.title;
                }
                if offer.base_price > existing.base_price {
                    existing.base_price = offer.base_price;
                }
            } else {
                order.push(offer.offer_id.clone());
                map.insert(offer.offer_id.clone(), offer);
            }
        }
    }

    order
        .into_iter()
        .filter_map(|id| map.remove(&id))
        .collect()
}

fn walk_value(val: &Value, depth: usize, seen_ids: &mut HashSet<String>, out: &mut Vec<Offer>) {
    if depth > MAX_WALK_DEPTH {
        return;
    }
    match val {
        Value::Object(map) => {
            if let Some(offer) = parse_wrapped_offer(val, None) {
                if !offer.is_tbd_placeholder() && seen_ids.insert(offer.offer_id.clone()) {
                    out.push(offer);
                }
            } else if let (Some(offer_id), Some(pricing)) = (
                map.get("offerId").and_then(Value::as_str),
                map.get("pricing").and_then(Value::as_object),
            ) {
                if !offer_id.is_empty() && seen_ids.insert(offer_id.to_string()) {
                    let title = map
                        .get("title")
                        .and_then(Value::as_str)
                        .unwrap_or(offer_id)
                        .to_string();
                    let asset_type = map
                        .get("assetType")
                        .and_then(Value::as_str)
                        .map(ToString::to_string);
                    let offer_main_type = map
                        .get("offerMainType")
                        .and_then(Value::as_str)
                        .map(ToString::to_string);
                    let ownership_status = map
                        .get("ownershipStatus")
                        .and_then(Value::as_str)
                        .map(ToString::to_string);
                    let currency_type = pricing
                        .get("currencyType")
                        .and_then(Value::as_str)
                        .map(ToString::to_string);
                    let final_price = pricing.get("finalPrice").and_then(json_as_i64);
                    let base_price = extract_original_price(pricing, Some(map));
                    let image_url = extract_thumb(map.get("image"));
                    let color1 = map
                        .get("color1")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .map(ToString::to_string);
                    let color2 = map
                        .get("color2")
                        .and_then(Value::as_str)
                        .filter(|s| !s.is_empty())
                        .map(ToString::to_string);

                    let offer = Offer {
                        offer_id: offer_id.to_string(),
                        title,
                        asset_type,
                        offer_main_type,
                        ownership_status,
                        currency_type,
                        final_price,
                        base_price,
                        image_url,
                        color1,
                        color2,
                    };
                    if !offer.is_tbd_placeholder() {
                        out.push(offer);
                    }
                }
            }

            for (k, v) in map {
                if k == "pricing" || k == "image" || k == "media" || k == "forSale" {
                    continue;
                }
                walk_value(v, depth + 1, seen_ids, out);
            }
        }
        Value::Array(items) => {
            for item in items {
                walk_value(item, depth + 1, seen_ids, out);
            }
        }
        _ => {}
    }
}

fn extract_thumb(image: Option<&Value>) -> Option<String> {
    let target = match image? {
        Value::Array(arr) => arr.first()?,
        other => other,
    };
    let obj = target.as_object()?;
    for key in ["sm", "xs", "md", "lg", "url"] {
        if let Some(url) = obj.get(key).and_then(Value::as_str)
            && !url.is_empty()
        {
            return Some(url.to_string());
        }
    }
    None
}

/// Detects whether the account currently has an active Pirate Shop Access token:
/// more than half of all V-Bucks (`MtxCurrency`) items in the shop show up as 0 V-Bucks.
pub fn has_active_pirate_token(offers: &[Offer]) -> bool {
    let mut vb_total = 0usize;
    let mut vb_free = 0usize;
    for offer in offers {
        if offer
            .currency_type
            .as_deref()
            .map(|c| c.eq_ignore_ascii_case("MtxCurrency"))
            .unwrap_or(false)
        {
            vb_total += 1;
            if offer.is_free_vbucks() {
                vb_free += 1;
            }
        }
    }
    vb_total > 0 && vb_free * 2 > vb_total
}

/// Builds a claiming plan that processes bundles first (largest `base_price` first)
/// and optionally filters to `selected_categories`.
pub fn build_claim_plan(
    offers: &[Offer],
    selected_categories: Option<&HashSet<OfferCategory>>,
) -> ClaimPlan {
    let mut bundles = Vec::new();
    let mut singles = Vec::new();
    let mut owned_free = Vec::new();
    let mut not_covered = Vec::new();
    let mut already_owned = 0usize;
    let mut free_jam_tracks = 0usize;
    let mut total_vbucks_value = 0i64;
    let mut bucket_map: HashMap<OfferCategory, CategoryBucket> = HashMap::new();

    for offer in offers {
        if offer.is_tbd_placeholder() {
            continue;
        }
        if offer.is_owned() {
            already_owned += 1;
            if offer.is_free_vbucks() {
                owned_free.push(offer.clone());
            }
            continue;
        }
        if offer.is_free_vbucks() {
            let cat = offer.category();
            // Always populate full category buckets for picker UI.
            let entry = bucket_map.entry(cat).or_insert_with(|| CategoryBucket {
                category: cat,
                count: 0,
                total_vbucks_value: 0,
                preview_images: Vec::new(),
            });
            entry.count += 1;
            entry.total_vbucks_value += offer.base_price.max(0);
            if entry.preview_images.len() < 3
                && let Some(url) = &offer.image_url
            {
                entry.preview_images.push(url.clone());
            }

            if let Some(allowed) = selected_categories
                && !allowed.contains(&cat)
            {
                continue;
            }

            total_vbucks_value += offer.base_price.max(0);
            if cat == OfferCategory::JamTracks {
                free_jam_tracks += 1;
            }
            if offer.is_bundle() {
                bundles.push(offer.clone());
            } else {
                singles.push(offer.clone());
            }
        } else {
            not_covered.push(offer.clone());
        }
    }

    bundles.sort_by(|a, b| b.base_price.cmp(&a.base_price));

    let mut categories = Vec::new();
    for cat in OfferCategory::ALL_ORDERED {
        if let Some(bucket) = bucket_map.remove(cat) {
            categories.push(bucket);
        }
    }

    ClaimPlan {
        bundles,
        singles,
        owned_free,
        not_covered,
        already_owned,
        free_jam_tracks,
        total_vbucks_value,
        categories,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn collects_and_plans_bundles_first_with_categories_and_value() {
        let tree = json!({
            "sections": [
                {
                    "viewAllUrl": "/item-shop/kicks",
                    "itemDetail": "/item-shop/outfits/some-skin-123",
                    "loginUrl": "/item-shop/login",
                    "items": [
                        {
                            "offerId": "single_1",
                            "title": "Cool Pickaxe",
                            "assetType": "pickaxe",
                            "color1": "#54c7ec",
                            "color2": "#1c7ed6",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0.0, "basePrice": 800 }
                        },
                        {
                            "offerId": "bundle_small",
                            "title": "Small Bundle",
                            "assetType": "dynamicbundle",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 0, "regularPrice": "1,500" }
                        },
                        {
                            "offerId": "bundle_big",
                            "title": "Mega Bundle",
                            "offerMainType": "Bundle",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 3000 }
                        },
                        {
                            "offerId": "cash_pack",
                            "title": "Starter Pack",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "RealMoney", "finalPrice": 449, "basePrice": 449 }
                        },
                        {
                            "offerId": "owned_skin",
                            "title": "Owned Skin",
                            "ownershipStatus": "owned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 1200 }
                        }
                    ]
                }
            ]
        });

        let slugs = discover_category_slugs(&tree);
        assert_eq!(slugs, vec!["kicks"]);

        let offers = collect_offers(&tree);
        assert_eq!(offers.len(), 5);
        assert!(has_active_pirate_token(&offers));
        assert_eq!(offers[0].category(), OfferCategory::Pickaxes);
        assert_eq!(offers[0].color1.as_deref(), Some("#54c7ec"));

        let plan = build_claim_plan(&offers, None);
        assert_eq!(plan.already_owned, 1);
        assert_eq!(plan.not_covered.len(), 1);
        assert_eq!(plan.bundles.len(), 2);
        assert_eq!(plan.bundles[0].offer_id, "bundle_big");
        assert_eq!(plan.bundles[1].offer_id, "bundle_small");
        assert_eq!(plan.singles.len(), 1);
        assert_eq!(plan.total_vbucks_value, 5300);
        assert_eq!(plan.categories.len(), 2);

        // Filter to Pickaxes only
        let mut only_pickaxes = HashSet::new();
        only_pickaxes.insert(OfferCategory::Pickaxes);
        let filtered = build_claim_plan(&offers, Some(&only_pickaxes));
        assert_eq!(filtered.bundles.len(), 0);
        assert_eq!(filtered.singles.len(), 1);
        assert_eq!(filtered.total_vbucks_value, 800);
    }

    #[test]
    fn collects_jam_tracks_skips_tbd_and_keeps_placeholder_ids() {
        let jam_data = json!({
            "jamTracks": [
                {
                    "title": "Blinding Lights",
                    "artist": "The Weeknd",
                    "ownershipStatus": "notOwned",
                    "media": { "albumArtUrl": "https://cdn.example/bl.jpg" },
                    "forSale": {
                        "offerId": "sid_placeholder_42",
                        "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 500 }
                    }
                },
                {
                    "title": "TBD",
                    "artist": "Unknown",
                    "ownershipStatus": "notOwned",
                    "forSale": {
                        "offerId": "dummy_tbd_offer",
                        "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 500 }
                    }
                },
                {
                    "title": "Already Owned Track",
                    "artist": "Artist",
                    "ownershipStatus": "owned",
                    "forSale": {
                        "offerId": "track_owned",
                        "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 500 }
                    }
                }
            ]
        });

        let tracks = collect_jam_track_offers(&jam_data);
        assert_eq!(tracks.len(), 2);
        assert_eq!(tracks[0].offer_id, "sid_placeholder_42");
        assert_eq!(tracks[0].title, "Blinding Lights - The Weeknd");
        assert_eq!(tracks[0].image_url.as_deref(), Some("https://cdn.example/bl.jpg"));
        assert!(tracks[0].is_jam_track());

        let plan = build_claim_plan(&tracks, None);
        assert_eq!(plan.free_jam_tracks, 1);
        assert_eq!(plan.already_owned, 1);
    }

    #[test]
    fn detects_absence_of_pirate_token() {
        let offers = vec![
            Offer {
                offer_id: "a".into(),
                title: "A".into(),
                asset_type: None,
                offer_main_type: None,
                ownership_status: None,
                currency_type: Some("MtxCurrency".into()),
                final_price: Some(1200),
                base_price: 1200,
                image_url: None,
                color1: None,
                color2: None,
            },
            Offer {
                offer_id: "b".into(),
                title: "B".into(),
                asset_type: None,
                offer_main_type: None,
                ownership_status: None,
                currency_type: Some("MtxCurrency".into()),
                final_price: Some(800),
                base_price: 800,
                image_url: None,
                color1: None,
                color2: None,
            },
        ];
        assert!(!has_active_pirate_token(&offers));
    }
}
