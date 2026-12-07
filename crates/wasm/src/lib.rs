use fortnite_pirate_core::engine::{
    self, BoxFuture, ClaimConfig, ClaimEvent, HttpResponse, ShopTransport,
};
use fortnite_pirate_core::protocol::{
    CSRF_PATH, JAM_TRACKS_PATH, PROFILE_PATH, PURCHASE_PATH, SHOP_PATH,
};
use js_sys::{Function, Promise, Reflect};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;

struct JsTransport {
    request_fn: Function,
    sleep_fn: Function,
}

impl JsTransport {
    fn invoke_request(
        &self,
        method: &'static str,
        path: String,
        body: Option<String>,
    ) -> BoxFuture<'_, Result<HttpResponse, String>> {
        let request_fn = self.request_fn.clone();
        Box::pin(async move {
            let js_method = JsValue::from_str(method);
            let js_path = JsValue::from_str(&path);
            let js_body = match body {
                Some(b) => JsValue::from_str(&b),
                None => JsValue::NULL,
            };

            let promise_val = request_fn
                .call3(&JsValue::NULL, &js_method, &js_path, &js_body)
                .map_err(js_err_to_string)?;
            let promise: Promise = promise_val
                .dyn_into()
                .map_err(|_| "Transport request callback must return a Promise".to_string())?;
            let resp_val = JsFuture::from(promise).await.map_err(js_err_to_string)?;

            let status = Reflect::get(&resp_val, &JsValue::from_str("status"))
                .ok()
                .and_then(|v| v.as_f64())
                .map(|n| n as u16)
                .ok_or_else(|| "Transport response missing numeric `status`".to_string())?;

            let body = Reflect::get(&resp_val, &JsValue::from_str("body"))
                .ok()
                .and_then(|v| v.as_string())
                .unwrap_or_default();

            Ok(HttpResponse { status, body })
        })
    }
}

impl ShopTransport for JsTransport {
    fn get(&self, path: String) -> BoxFuture<'_, Result<HttpResponse, String>> {
        self.invoke_request("GET", path, None)
    }

    fn post_form(
        &self,
        path: String,
        form_body: String,
    ) -> BoxFuture<'_, Result<HttpResponse, String>> {
        self.invoke_request("POST", path, Some(form_body))
    }

    fn sleep_ms(&self, ms: u32) -> BoxFuture<'_, ()> {
        let sleep_fn = self.sleep_fn.clone();
        Box::pin(async move {
            if let Ok(val) = sleep_fn.call1(&JsValue::NULL, &JsValue::from_f64(ms as f64))
                && let Ok(promise) = val.dyn_into::<Promise>()
            {
                let _ = JsFuture::from(promise).await;
            }
        })
    }
}

fn js_err_to_string(err: JsValue) -> String {
    if let Some(s) = err.as_string() {
        return s;
    }
    if let Ok(msg) = Reflect::get(&err, &JsValue::from_str("message"))
        && let Some(s) = msg.as_string()
    {
        return s;
    }
    format!("{err:?}")
}

#[wasm_bindgen]
pub struct ClaimSession {
    stop_flag: Arc<AtomicBool>,
}

#[wasm_bindgen]
impl ClaimSession {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            stop_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn stop(&self) {
        self.stop_flag.store(true, Ordering::Relaxed);
    }

    pub fn reset(&self) {
        self.stop_flag.store(false, Ordering::Relaxed);
    }
}

impl Default for ClaimSession {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
pub fn whitelisted_endpoints() -> JsValue {
    let endpoints = [
        SHOP_PATH,
        JAM_TRACKS_PATH,
        "/item-shop/<category>.data (discovered categories)",
        CSRF_PATH,
        PROFILE_PATH,
        PURCHASE_PATH,
    ];
    serde_wasm_bindgen::to_value(&endpoints).unwrap_or(JsValue::NULL)
}

#[wasm_bindgen]
pub async fn inspect_shop(
    extra_categories_js: JsValue,
    request_fn: Function,
    sleep_fn: Function,
) -> Result<JsValue, JsValue> {
    let extra_categories: Vec<String> =
        if extra_categories_js.is_null() || extra_categories_js.is_undefined() {
            Vec::new()
        } else {
            serde_wasm_bindgen::from_value(extra_categories_js).unwrap_or_default()
        };
    let transport = JsTransport {
        request_fn,
        sleep_fn,
    };
    let inspection = engine::inspect_shop(&transport, &extra_categories)
        .await
        .map_err(|e| JsValue::from_str(&e))?;
    serde_wasm_bindgen::to_value(&inspection).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub async fn run_claim(
    session: &ClaimSession,
    config_js: JsValue,
    request_fn: Function,
    sleep_fn: Function,
    on_event: Function,
) -> Result<JsValue, JsValue> {
    let config: ClaimConfig = if config_js.is_null() || config_js.is_undefined() {
        ClaimConfig::default()
    } else {
        serde_wasm_bindgen::from_value(config_js).map_err(|e| JsValue::from_str(&e.to_string()))?
    };

    session.reset();
    let transport = JsTransport {
        request_fn,
        sleep_fn,
    };

    let emit = move |ev: ClaimEvent| {
        if let Ok(js_ev) = serde_wasm_bindgen::to_value(&ev) {
            let _ = on_event.call1(&JsValue::NULL, &js_ev);
        }
    };

    let report = engine::run_claim(&transport, config, session.stop_flag.clone(), emit)
        .await
        .map_err(|e| JsValue::from_str(&e))?;

    serde_wasm_bindgen::to_value(&report).map_err(|e| JsValue::from_str(&e.to_string()))
}
