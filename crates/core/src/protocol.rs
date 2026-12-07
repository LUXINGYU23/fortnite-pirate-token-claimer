use crate::shop::{ShopSnapshot, collect_offers};
use crate::turbo_stream::decode_turbo_stream;
use serde_json::Value;

pub const SHOP_PATH: &str = "/item-shop.data?_routes=routes%2Fitem-shop._index";
pub const CSRF_PATH: &str =
    "/item-shop/resources/csrf-token.data?_routes=routes%2Fitem-shop.resources.csrf-token";
pub const PROFILE_PATH: &str =
    "/item-shop/resources/get-profile.data?_routes=routes%2Fitem-shop.resources.get-profile";
pub const PURCHASE_PATH: &str = "/item-shop/purchase.data";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PurchaseOutcome {
    Claimed { granted: usize },
    AlreadyOwned,
    CsrfExpired(String),
    Retryable(String),
    Failed(String),
}

/// Builds the `application/x-www-form-urlencoded` body for `/item-shop/purchase.data`.
///
/// Safety invariant:
/// - `expectedTotalPrice` is ALWAYS hardcoded to `"0"`.
/// - No creator code or any third-party field is ever included.
pub fn build_free_purchase_form(csrf_token: &str, offer_id: &str) -> String {
    format!(
        "csrfToken={}&offerId={}&expectedTotalPrice=0",
        form_urlencode(csrf_token),
        form_urlencode(offer_id)
    )
}

fn form_urlencode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'*' => {
                out.push(byte as char);
            }
            b' ' => out.push('+'),
            b => {
                out.push('%');
                out.push(hex_digit(b >> 4));
                out.push(hex_digit(b & 0x0f));
            }
        }
    }
    out
}

fn hex_digit(nibble: u8) -> char {
    match nibble {
        0..=9 => (b'0' + nibble) as char,
        10..=15 => (b'A' + (nibble - 10)) as char,
        _ => '0',
    }
}

pub fn parse_shop_response(raw: &str) -> Result<ShopSnapshot, String> {
    let decoded = decode_turbo_stream(raw)?;
    let data = decoded
        .get("routes/item-shop._index")
        .and_then(|r| r.get("data"))
        .ok_or_else(|| "Could not read Item Shop route data".to_string())?;

    let logged_in = data.get("isLoggedIn").and_then(Value::as_bool) != Some(false);
    let offers = collect_offers(data);
    Ok(ShopSnapshot { logged_in, offers })
}

pub fn parse_csrf_response(raw: &str) -> Result<String, String> {
    let decoded = decode_turbo_stream(raw)?;
    let token = decoded
        .get("routes/item-shop.resources.csrf-token")
        .and_then(|r| r.get("data"))
        .and_then(|d| d.get("csrfToken"))
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Could not obtain CSRF token from Epic".to_string())?;
    Ok(token.to_string())
}

pub fn parse_balance_response(raw: &str) -> Option<i64> {
    let decoded = decode_turbo_stream(raw).ok()?;
    decoded
        .get("routes/item-shop.resources.get-profile")
        .and_then(|r| r.get("data"))
        .and_then(|d| d.get("fortniteProfile"))
        .and_then(|p| p.get("vbucksWallet"))
        .and_then(|w| w.get("balance"))
        .and_then(Value::as_i64)
}

pub fn parse_purchase_response(http_status: u16, raw: &str) -> PurchaseOutcome {
    let decoded = match decode_turbo_stream(raw) {
        Ok(v) => v,
        Err(_) => {
            if http_status == 429 || http_status >= 500 {
                return PurchaseOutcome::Retryable(format!("HTTP {http_status}"));
            }
            return PurchaseOutcome::Failed(format!("HTTP {http_status} (non-stream response)"));
        }
    };

    let data = decoded.get("data").unwrap_or(&Value::Null);
    if data.get("success").and_then(Value::as_bool) == Some(true) {
        let granted = data
            .get("data")
            .and_then(|d| d.get("notifications"))
            .and_then(Value::as_array)
            .map(|notifs| {
                notifs
                    .iter()
                    .filter_map(|n| n.get("lootResult")?.get("items")?.as_array())
                    .map(Vec::len)
                    .sum()
            })
            .unwrap_or(0);
        return PurchaseOutcome::Claimed { granted };
    }

    let raw_err = data
        .get("error")
        .and_then(Value::as_str)
        .map(ToString::to_string)
        .unwrap_or_else(|| format!("HTTP {http_status}"));
    let err = raw_err
        .strip_prefix("HttpError:")
        .map(str::trim)
        .unwrap_or(raw_err.trim())
        .to_string();
    let lower = err.to_ascii_lowercase();

    if lower.contains("already own") {
        return PurchaseOutcome::AlreadyOwned;
    }
    if lower.contains("csrf") {
        return PurchaseOutcome::CsrfExpired(err);
    }
    if http_status == 429
        || http_status >= 500
        || lower.contains("throttl")
        || lower.contains("too many")
        || lower.contains("rate limit")
        || lower.contains("timeout")
        || lower.contains("temporar")
    {
        return PurchaseOutcome::Retryable(err);
    }

    let truncated: String = err.chars().take(140).collect();
    PurchaseOutcome::Failed(truncated)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn form_body_always_enforces_zero_price() {
        let form = build_free_purchase_form("tok+1/2", "offer:abc=1");
        assert_eq!(
            form,
            "csrfToken=tok%2B1%2F2&offerId=offer%3Aabc%3D1&expectedTotalPrice=0"
        );
        assert!(form.ends_with("expectedTotalPrice=0"));
        assert!(!form.contains("creator"));
    }

    #[test]
    fn parses_purchase_success_and_errors() {
        let ok_raw = r#"[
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
            [13, 14],
            {"_15": 16},
            {"_15": 17},
            "itemType",
            "AthenaCharacter:cid_1",
            "AthenaBackpack:bid_1"
        ]"#;
        assert_eq!(
            parse_purchase_response(200, ok_raw),
            PurchaseOutcome::Claimed { granted: 2 }
        );

        let owned_raw = r#"[{"_1": 2}, "data", {"_3": 4, "_5": 6}, "success", false, "error", "HttpError: You already own this item"]"#;
        assert_eq!(
            parse_purchase_response(400, owned_raw),
            PurchaseOutcome::AlreadyOwned
        );

        let csrf_raw = r#"[{"_1": 2}, "data", {"_3": 4, "_5": 6}, "success", false, "error", "Invalid CSRF token"]"#;
        assert!(matches!(
            parse_purchase_response(403, csrf_raw),
            PurchaseOutcome::CsrfExpired(_)
        ));
    }
}
