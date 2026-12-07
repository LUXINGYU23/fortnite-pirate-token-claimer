// Strictly whitelisted same-origin fetch bridge + in-page Theater Modal launcher
// for https://www.fortnite.com/item-shop.
// Every request is validated here in addition to the Rust/WASM core:
//   - GET only allows the exact shop/jam-tracks/csrf/profile endpoints plus
//     single-segment `/item-shop/<category>.data` read-only routes.
//   - POST only allows `/item-shop/purchase.data` with { csrfToken, offerId, expectedTotalPrice }
//     and expectedTotalPrice === "0".
(() => {
  if (window.__fpcBridgeLoaded) return;
  window.__fpcBridgeLoaded = true;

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
  const SHOP_PAGE_RE = /^\/item-shop(\/|$)/i;
  const EXT_ORIGIN = chrome.runtime.getURL('').slice(0, -1);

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

  async function executeWhitelistedRequest({ method, path, body }) {
    if (method === 'GET') {
      if (!isAllowedGet(path)) {
        throw new Error(`Blocked non-whitelisted GET path: ${path}`);
      }
      const res = await fetch(path, { method: 'GET', credentials: 'include' });
      return { status: res.status, body: await res.text() };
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
      return { status: res.status, body: await res.text() };
    }

    throw new Error(`Unsupported HTTP method: ${method}`);
  }

  // ============ Side Panel chrome.runtime bridge ============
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

    if (msg.type === 'fpc:openModal') {
      openTheaterModal();
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type !== 'fpc:request') return false;

    executeWhitelistedRequest(msg)
      .then((data) => sendResponse({ ok: true, ...data }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));

    return true;
  });

  // ============ In-Page Shadow DOM Floating Launcher & Theater Modal ============
  let modalOverlay = null;
  let activeModalToken = null;
  let activeIframe = null;
  let prevOverflow = '';

  function closeTheaterModal(reload = false) {
    if (modalOverlay) {
      modalOverlay.remove();
      modalOverlay = null;
      activeIframe = null;
      activeModalToken = null;
      document.documentElement.style.overflow = prevOverflow;
    }
    if (reload) location.reload();
  }

  function openTheaterModal() {
    if (modalOverlay) return;
    const tokenBytes = new Uint8Array(16);
    crypto.getRandomValues(tokenBytes);
    activeModalToken = [...tokenBytes].map((b) => b.toString(16).padStart(2, '0')).join('');

    const host = document.createElement('div');
    host.id = 'fpc-modal-host';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      .scrim {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        background: rgba(8, 5, 18, 0.72);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        animation: fpcFadeIn 0.2s ease;
      }
      @keyframes fpcFadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      .frame {
        width: min(640px, 95vw);
        height: min(760px, 90vh);
        border: none;
        border-radius: 22px;
        background: transparent;
        box-shadow: 0 32px 90px rgba(0, 0, 0, 0.7);
      }
    `;

    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.addEventListener('click', (e) => {
      if (e.target === scrim) closeTheaterModal(false);
    });

    const iframe = document.createElement('iframe');
    iframe.className = 'frame';
    iframe.src = `${chrome.runtime.getURL('panel.html')}?mode=modal#${activeModalToken}`;
    iframe.allow = 'clipboard-write';
    scrim.appendChild(iframe);

    shadow.appendChild(style);
    shadow.appendChild(scrim);
    document.body.appendChild(host);

    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    modalOverlay = host;
    activeIframe = iframe;
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== EXT_ORIGIN) return;
    const msg = e.data;
    if (!msg || msg.__fpc !== 'modal' || !activeModalToken || msg.token !== activeModalToken) return;

    if (msg.action === 'close') {
      closeTheaterModal(Boolean(msg.reload));
      return;
    }

    const reply = (ok, data, error) => {
      activeIframe?.contentWindow?.postMessage(
        { __fpc: 'parent', token: activeModalToken, id: msg.id, ok, data, error },
        EXT_ORIGIN
      );
    };

    if (msg.action === 'ping') {
      reply(true, {
        href: location.href,
        discoveredCategories: discoverPageCategories(),
      });
      return;
    }

    if (msg.action === 'request') {
      executeWhitelistedRequest(msg)
        .then((data) => reply(true, data))
        .catch((err) => reply(false, null, String(err?.message || err)));
    }
  });

  // Floating launcher button (Shadow DOM isolated from Fortnite's React tree & CSS)
  let fabHost = null;

  function syncFab() {
    const onShop = SHOP_PAGE_RE.test(location.pathname);
    if (!onShop) {
      fabHost?.remove();
      fabHost = null;
      return;
    }
    if (fabHost && fabHost.isConnected) return;

    const host = document.createElement('div');
    host.id = 'fpc-fab-host';
    const shadow = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = `
      .fab {
        position: fixed;
        right: 22px;
        bottom: 24px;
        z-index: 2147483640;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 11px 18px;
        border: 1.5px solid rgba(253, 224, 71, 0.55);
        border-radius: 999px;
        background: linear-gradient(135deg, #2a1142 0%, #9d174d 55%, #ec4899 100%);
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
        font-size: 13.5px;
        font-weight: 800;
        letter-spacing: 0.2px;
        cursor: pointer;
        box-shadow: 0 10px 30px rgba(236, 72, 153, 0.42), 0 0 0 1px rgba(255,255,255,0.12) inset;
        transition: transform 0.16s cubic-bezier(.34,1.56,.64,1), filter 0.16s;
      }
      .fab:hover {
        transform: translateY(-2px) scale(1.03);
        filter: brightness(1.08);
      }
      .fab:active { transform: scale(0.97); }
      .fab-ico {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
    `;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fab';
    btn.title = 'Fortnite Pirate Claimer (Rust/WASM)';
    btn.innerHTML = `<span class="fab-ico"><img src="${chrome.runtime.getURL('icons/icon32.png')}" width="20" height="20" alt="" style="display:block;border-radius:5px"></span><span>Claim All Free · 一键领取</span>`;
    btn.addEventListener('click', openTheaterModal);

    shadow.appendChild(style);
    shadow.appendChild(btn);
    document.body.appendChild(host);
    fabHost = host;
  }

  syncFab();
  setInterval(syncFab, 1200);
})();
