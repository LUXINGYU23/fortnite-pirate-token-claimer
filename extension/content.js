// Minimal, strictly whitelisted same-origin fetch bridge for https://www.fortnite.com.
// Every request is validated here in addition to the Rust/WASM core:
//   - GET only allows the exact shop/jam-tracks/csrf/profile endpoints plus
//     single-segment `/item-shop/<category>.data` read-only routes.
//   - POST only allows `/item-shop/purchase.data` with { csrfToken, offerId, expectedTotalPrice }
//     and expectedTotalPrice === "0".
(() => {
  const ALLOWED_GET = new Set([
    '/item-shop.data?_routes=routes%2Fitem-shop._index',
    '/item-shop/jam-tracks.data?_routes=routes%2Fitem-shop.jam-tracks._index',
    '/item-shop/resources/csrf-token.data?_routes=routes%2Fitem-shop.resources.csrf-token',
    '/item-shop/resources/get-profile.data?_routes=routes%2Fitem-shop.resources.get-profile',
  ]);
  const CATEGORY_DATA_RE = /^\/item-shop\/[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])\.data$/;
  const PURCHASE_PATH = '/item-shop/purchase.data';
  const ALLOWED_FORM_KEYS = new Set(['csrfToken', 'offerId', 'expectedTotalPrice']);
  const IGNORED_SLUGS = new Set([
    'login', 'logout', 'purchase', 'resources', 'search', 'cart',
    'checkout', 'faq', 'help', 'support', 'redeem', 'vbucks', 'v-bucks',
    'gifts', 'gifting',
  ]);

  function discoverPageCategories() {
    const slugs = new Set();
    for (const a of document.querySelectorAll('a[href]')) {
      try {
        const u = new URL(a.getAttribute('href'), location.origin);
        if (u.origin !== location.origin) continue;
        const m = u.pathname.match(/^\/item-shop\/([a-z0-9-]+)\/?$/i);
        if (!m) continue;
        const slug = m[1].toLowerCase();
        if (slug.length >= 2 && slug.length <= 40 && !IGNORED_SLUGS.has(slug)) {
          slugs.add(slug);
        }
      } catch (_) {
        // ignore malformed href
      }
    }
    return [...slugs];
  }

  function isAllowedGet(path) {
    if (ALLOWED_GET.has(path)) return true;
    return typeof path === 'string' && CATEGORY_DATA_RE.test(path);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;

    if (msg.type === 'fpc:ping') {
      sendResponse({
        ok: true,
        href: location.href,
        discoveredCategories: discoverPageCategories(),
      });
      return false;
    }

    if (msg.type !== 'fpc:request') return false;

    (async () => {
      try {
        const { method, path, body } = msg;
        if (method === 'GET') {
          if (!isAllowedGet(path)) {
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
