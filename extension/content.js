// Minimal, strictly whitelisted same-origin fetch bridge for https://www.fortnite.com.
// Every request is validated here IN ADDITION to the Rust/WASM core:
//   - Only 3 exact GET endpoints and 1 exact POST endpoint are allowed.
//   - POST /item-shop/purchase.data MUST contain ONLY { csrfToken, offerId, expectedTotalPrice }
//     and expectedTotalPrice MUST strictly equal "0".
//   - Never reads passwords, never injects creator codes, never contacts third-party hosts.
(() => {
  const ALLOWED_GET = new Set([
    '/item-shop.data?_routes=routes%2Fitem-shop._index',
    '/item-shop/resources/csrf-token.data?_routes=routes%2Fitem-shop.resources.csrf-token',
    '/item-shop/resources/get-profile.data?_routes=routes%2Fitem-shop.resources.get-profile',
  ]);
  const PURCHASE_PATH = '/item-shop/purchase.data';
  const ALLOWED_FORM_KEYS = new Set(['csrfToken', 'offerId', 'expectedTotalPrice']);

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;

    if (msg.type === 'fpc:ping') {
      sendResponse({ ok: true, href: location.href });
      return false;
    }

    if (msg.type !== 'fpc:request') return false;

    (async () => {
      try {
        const { method, path, body } = msg;
        if (method === 'GET') {
          if (!ALLOWED_GET.has(path)) {
            throw new Error(`Blocked non-whitelisted GET path: ${path}`);
          }
          const res = await fetch(path, { method: 'GET', credentials: 'include' });
          sendResponse({ ok: true, status: res.status, body: await res.text() });
          return;
        }

        if (method === 'POST') {
          if (path !== PURCHASE_PATH) {
            throw new Error(`Blocked non-whitelisted POST path: ${path}`);
          }
          const params = new URLSearchParams(String(body || ''));
          for (const key of params.keys()) {
            if (!ALLOWED_FORM_KEYS.has(key)) {
              throw new Error(`Blocked unexpected form parameter: ${key}`);
            }
          }
          if (params.get('expectedTotalPrice') !== '0') {
            throw new Error('Safety block: expectedTotalPrice MUST be "0"');
          }
          const res = await fetch(path, {
            method: 'POST',
            credentials: 'include',
            body: params,
          });
          sendResponse({ ok: true, status: res.status, body: await res.text() });
          return;
        }

        throw new Error(`Unsupported HTTP method: ${method}`);
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
    })();

    return true;
  });
})();
