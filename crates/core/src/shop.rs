use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

const MAX_WALK_DEPTH: usize = 16;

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
}

impl Offer {
    /// True strictly when the item is priced at 0 V-Bucks (`MtxCurrency`).
    pub fn is_free_vbucks(&self) -> bool {
        self.final_price == Some(0) && self.currency_type.as_deref() == Some("MtxCurrency")
    }

    pub fn is_bundle(&self) -> bool {
        if self.asset_type.as_deref() == Some("dynamicbundle") {
            return true;
        }
        self.offer_main_type
            .as_deref()
            .map(|s| s.to_ascii_lowercase().contains("bundle"))
            .unwrap_or(false)
    }

    pub fn is_owned(&self) -> bool {
        self.ownership_status.as_deref() == Some("owned")
    }

    pub fn is_real_money(&self) -> bool {
        self.currency_type.as_deref() == Some("RealMoney")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopSnapshot {
    pub logged_in: bool,
    pub offers: Vec<Offer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimPlan {
    pub bundles: Vec<Offer>,
    pub singles: Vec<Offer>,
    pub not_covered: Vec<Offer>,
    pub already_owned: usize,
}

impl ClaimPlan {
    pub fn total_free(&self) -> usize {
        self.bundles.len() + self.singles.len()
    }
}

/// Recursively walks the decoded Item Shop route data and collects unique offers
/// containing both `offerId` and `pricing`.
pub fn collect_offers(root: &Value) -> Vec<Offer> {
    let mut offers = Vec::new();
    let mut seen_ids = HashSet::new();
    walk_value(root, 0, &mut seen_ids, &mut offers);
    offers
}

fn walk_value(val: &Value, depth: usize, seen_ids: &mut HashSet<String>, out: &mut Vec<Offer>) {
    if depth > MAX_WALK_DEPTH {
        return;
    }
    match val {
        Value::Object(map) => {
            if let (Some(offer_id), Some(pricing)) = (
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
                    let final_price = pricing.get("finalPrice").and_then(Value::as_i64);
                    let base_price = pricing
                        .get("basePrice")
                        .and_then(Value::as_i64)
                        .unwrap_or(0);
                    let image_url = extract_thumb(map.get("image"));

                    out.push(Offer {
                        offer_id: offer_id.to_string(),
                        title,
                        asset_type,
                        offer_main_type,
                        ownership_status,
                        currency_type,
                        final_price,
                        base_price,
                        image_url,
                    });
                }
                return;
            }

            for v in map.values() {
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
    for key in ["sm", "xs", "md"] {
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
        if offer.currency_type.as_deref() == Some("MtxCurrency") {
            vb_total += 1;
            if offer.is_free_vbucks() {
                vb_free += 1;
            }
        }
    }
    vb_total > 0 && vb_free * 2 > vb_total
}

/// Builds a claiming plan that processes bundles first (largest `base_price` first)
/// so items included in bundles are automatically skipped in the singles pass.
pub fn build_claim_plan(offers: &[Offer]) -> ClaimPlan {
    let mut bundles = Vec::new();
    let mut singles = Vec::new();
    let mut not_covered = Vec::new();
    let mut already_owned = 0usize;

    for offer in offers {
        if offer.is_owned() {
            already_owned += 1;
            continue;
        }
        if offer.is_free_vbucks() {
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

    ClaimPlan {
        bundles,
        singles,
        not_covered,
        already_owned,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn collects_and_plans_bundles_first() {
        let tree = json!({
            "sections": [
                {
                    "items": [
                        {
                            "offerId": "single_1",
                            "title": "Cool Pickaxe",
                            "assetType": "item",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 800 }
                        },
                        {
                            "offerId": "bundle_small",
                            "title": "Small Bundle",
                            "assetType": "dynamicbundle",
                            "ownershipStatus": "notOwned",
                            "pricing": { "currencyType": "MtxCurrency", "finalPrice": 0, "basePrice": 1500 }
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

        let offers = collect_offers(&tree);
        assert_eq!(offers.len(), 5);
        assert!(has_active_pirate_token(&offers));

        let plan = build_claim_plan(&offers);
        assert_eq!(plan.already_owned, 1);
        assert_eq!(plan.not_covered.len(), 1);
        assert_eq!(plan.bundles.len(), 2);
        assert_eq!(plan.bundles[0].offer_id, "bundle_big");
        assert_eq!(plan.bundles[1].offer_id, "bundle_small");
        assert_eq!(plan.singles.len(), 1);
        assert_eq!(plan.singles[0].offer_id, "single_1");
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
            },
        ];
        assert!(!has_active_pirate_token(&offers));
    }
}
