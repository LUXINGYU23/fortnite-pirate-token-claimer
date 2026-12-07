use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

const MAX_DEPTH: usize = 64;

/// Decodes Epic's React Router / Remix `.data` Turbo-Stream JSON payload into
/// a standard `serde_json::Value`.
///
/// Format overview:
/// - The payload is a JSON array `arr`. Root value lives at index `0`.
/// - Negative integer references encode special JS values (`-1`/`-7` undefined,
///   `-2` null, `-3..-5` NaN/Infinity, `-6` -0).
/// - Object keys are encoded as `"_<index>"` where `arr[index]` is the string key.
/// - Object values and array items are integer indices into `arr`.
/// - Tagged arrays `["D", epoch_ms]` represent Dates; `["Z"]` represents `{}`.
pub fn decode_turbo_stream(raw: &str) -> Result<Value, String> {
    let parsed: Value = serde_json::from_str(raw).map_err(|e| format!("Invalid JSON: {e}"))?;
    let arr = parsed
        .as_array()
        .ok_or_else(|| "Expected Turbo-Stream root JSON array".to_string())?;
    if arr.is_empty() {
        return Ok(Value::Null);
    }

    let mut cache: HashMap<usize, Value> = HashMap::new();
    let mut visiting: HashSet<usize> = HashSet::new();
    resolve_index(arr, 0, &mut cache, &mut visiting, 0)
}

fn resolve_ref(
    arr: &[Value],
    val: &Value,
    cache: &mut HashMap<usize, Value>,
    visiting: &mut HashSet<usize>,
    depth: usize,
) -> Result<Value, String> {
    if let Some(idx) = val.as_i64() {
        if idx < 0 {
            return Ok(match idx {
                -6 => Value::from(0),
                _ => Value::Null,
            });
        }
        return resolve_index(arr, idx as usize, cache, visiting, depth);
    }
    Ok(val.clone())
}

fn resolve_index(
    arr: &[Value],
    idx: usize,
    cache: &mut HashMap<usize, Value>,
    visiting: &mut HashSet<usize>,
    depth: usize,
) -> Result<Value, String> {
    if depth > MAX_DEPTH {
        return Err("Turbo-Stream nesting depth exceeded".to_string());
    }
    if let Some(cached) = cache.get(&idx) {
        return Ok(cached.clone());
    }
    if !visiting.insert(idx) {
        // Break cycles cleanly.
        return Ok(Value::Null);
    }

    let entry = match arr.get(idx) {
        Some(v) => v,
        None => {
            visiting.remove(&idx);
            return Ok(Value::Null);
        }
    };

    let resolved = match entry {
        Value::Array(items) => {
            if let Some(tag) = items.first().and_then(Value::as_str) {
                match tag {
                    "D" => {
                        if let Some(ms) = items.get(1).and_then(Value::as_i64) {
                            Value::String(format_epoch_ms(ms))
                        } else {
                            Value::Null
                        }
                    }
                    "Z" => Value::Object(Map::new()),
                    _ => Value::Array(items.clone()),
                }
            } else {
                let mut out = Vec::with_capacity(items.len());
                for item in items {
                    out.push(resolve_ref(arr, item, cache, visiting, depth + 1)?);
                }
                Value::Array(out)
            }
        }
        Value::Object(obj) => {
            let mut out = Map::with_capacity(obj.len());
            for (raw_key, raw_val) in obj {
                let key = if let Some(rest) = raw_key.strip_prefix('_') {
                    if let Ok(key_idx) = rest.parse::<usize>() {
                        arr.get(key_idx)
                            .and_then(Value::as_str)
                            .unwrap_or(raw_key)
                            .to_string()
                    } else {
                        raw_key.clone()
                    }
                } else {
                    raw_key.clone()
                };
                let val = resolve_ref(arr, raw_val, cache, visiting, depth + 1)?;
                out.insert(key, val);
            }
            Value::Object(out)
        }
        primitive => primitive.clone(),
    };

    visiting.remove(&idx);
    cache.insert(idx, resolved.clone());
    Ok(resolved)
}

/// Lightweight UTC timestamp formatter (RFC 3339 millisecond precision) without
/// pulling in external date crates.
fn format_epoch_ms(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    let millis = ms.rem_euclid(1000);
    let days = secs.div_euclid(86_400);
    let secs_of_day = secs.rem_euclid(86_400);
    let hour = secs_of_day / 3600;
    let minute = (secs_of_day % 3600) / 60;
    let second = secs_of_day % 60;

    // Howard Hinnant's civil-from-days algorithm.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn decodes_nested_object_and_special_indices() {
        let payload = r#"[
            {"_1": 2, "_3": 4, "_5": -2, "_6": -6},
            "data",
            {"_7": 8, "_9": 10},
            "meta",
            [11, 12],
            "empty",
            "negZero",
            "csrfToken",
            "abc123",
            "createdAt",
            ["D", 1700000000000],
            "x",
            ["Z"]
        ]"#;

        let decoded = decode_turbo_stream(payload).unwrap();
        assert_eq!(decoded["data"]["csrfToken"], json!("abc123"));
        assert_eq!(
            decoded["data"]["createdAt"],
            json!("2023-11-14T22:13:20.000Z")
        );
        assert_eq!(decoded["meta"], json!(["x", {}]));
        assert_eq!(decoded["empty"], Value::Null);
        assert_eq!(decoded["negZero"], json!(0));
    }

    #[test]
    fn handles_cycles_gracefully() {
        let payload = r#"[{"_1": 0}, "self"]"#;
        let decoded = decode_turbo_stream(payload).unwrap();
        assert_eq!(decoded["self"], Value::Null);
    }
}
