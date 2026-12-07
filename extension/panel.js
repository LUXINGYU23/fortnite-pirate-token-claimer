import init, {
  ClaimSession,
  inspect_shop,
  run_claim,
  whitelisted_endpoints,
} from './pkg/fortnite_pirate_wasm.js';

const SHOP_URL = 'https://www.fortnite.com/item-shop';
const $ = (id) => document.getElementById(id);

const I18N = {
  zh: {
    brandSub: '纯开源 · 固定 0 V 币安全领取',
    connChecking: '检测商城页连接…',
    connConnected: '已连接 www.fortnite.com 同源桥接',
    connNoTab: '未检测到打开的 fortnite.com 商城页',
    connNeedReload: '商城页在安装扩展前打开，需刷新建立连接',
    openShop: '打开商城',
    reloadTab: '刷新连接',
    readyLabel: '当前可免费领取',
    itemsUnit: '件商品',
    tokenChecking: '检测中',
    tokenActive: '海盗代币生效',
    tokenNone: '无生效代币',
    tokenSignedOut: '未登录',
    statBundles: '捆绑包',
    statSingles: '单品',
    statJamTracks: '唱片',
    statOwned: '已拥有',
    scannedPrefix: '已扫描：',
    jamTag: '曲',
    jamTagFull: '唱片',
    concurrencyLabel: '并发数',
    delayLabel: '请求间隔',
    claimAll: '一键领取全部免费商品',
    dryRun: 'Dry Run',
    stop: '停止',
    summaryTitle: '本次执行报告',
    reloadShopView: '刷新商城页查看',
    itemsTitle: '待领清单（捆绑包优先）',
    auditSummary: '接口白名单与安全说明',
    auditDesc:
      '解析、排期与 V 币余额校验均在本地 Rust/WASM 中运行。页面桥接脚本仅放行以下 4 个 www.fortnite.com 同源路径，并硬编码校验 expectedTotalPrice=0。',
    guardOpenShop: '请先在浏览器打开并登录 fortnite.com/item-shop',
    guardReload: '点击上方「刷新连接」即可连接商城页',
    guardSignedOut: '未登录状态，已锁定领取按钮',
    guardNoToken: '未检测到生效代币，已锁定领取按钮',
    guardReady: (bal) => `海盗代币生效 · 当前余额 ${bal}（硬编码 0 V 币下单）`,
    guardStart: (bal) => `V 币防扣守卫：初始余额 ${bal} V-Bucks`,
    guardSafe: (bal) => `V 币零消耗确认 · 当前余额 ${bal} V-Bucks`,
    guardAlert: (s, e) => `安全熔断警报：V 币余额 ${s} → ${e}！`,
    guardErr: '读取商城出错，未执行任何购买操作',
    noticeSignInTitle: '尚未登录 Epic 账号',
    noticeSignInBody: '请先在 fortnite.com 网页商城登录带有海盗代币的账号，再点右上角 ↻ 刷新。',
    noticeNoTokenTitle: '未检测到生效中的海盗代币',
    noticeNoTokenBody: '当前账号商城仍显示正常付费价格，为确保安全不会发送任何购买请求。',
    noticeAllDoneTitle: '今日商城已全部领完',
    noticeAllDoneBody: '当前货架所有可免费领取的商品都已在你的仓库中，等下次商城轮换再回来即可。',
    bundleTag: '包',
    bundleTagFull: '捆绑包',
    pending: '待处理',
    working: '领取中…',
    claimed: (g) => (g > 0 ? `已领 +${g}` : '已领取'),
    viaBundle: '随包入库',
    alreadyOwned: '已拥有',
    failed: '跳过',
    totalMeta: (n) => `共 ${n} 项`,
    notCoveredSummary: (n) => `代币未覆盖的商品（${n} 件）`,
    realMoney: '现金直购包',
    failedSummary: (n) => `查看 ${n} 件跳过/失败原因`,
    stopping: '正在等待当前请求结束后停止…',
    dryRunRunning: '正在执行 Dry Run 预览…',
    engineStarting: '正在启动 Rust/WASM 引擎…',
    dryRunDone: 'Dry Run 预览完成（零请求下单）',
    runDone: '全部处理完成',
    runAborted: '任务中止',
    toastClaimed: (t) => `✓ 已领取：${t}`,
  },
  en: {
    brandSub: 'Open Source · 0 V-Bucks Safety Guard',
    connChecking: 'Checking Item Shop tab…',
    connConnected: 'Connected to www.fortnite.com (same-origin)',
    connNoTab: 'No fortnite.com Item Shop tab open',
    connNeedReload: 'Shop tab opened before extension — reload to connect',
    openShop: 'Open Shop',
    reloadTab: 'Reload Tab',
    readyLabel: 'Free Items Ready',
    itemsUnit: 'items',
    tokenChecking: 'Checking',
    tokenActive: 'Token Active',
    tokenNone: 'No Token',
    tokenSignedOut: 'Signed Out',
    statBundles: 'Bundles',
    statSingles: 'Singles',
    statJamTracks: 'Jam Tracks',
    statOwned: 'Owned',
    scannedPrefix: 'Scanned:',
    jamTag: 'JAM',
    jamTagFull: 'Jam Track',
    concurrencyLabel: 'Concurrency',
    delayLabel: 'Request Delay',
    claimAll: 'Claim All Free Items',
    dryRun: 'Dry Run',
    stop: 'Stop',
    summaryTitle: 'Run Summary',
    reloadShopView: 'Reload Shop Tab',
    itemsTitle: 'Queue (Bundles First)',
    auditSummary: 'Endpoint Whitelist & Safety',
    auditDesc:
      'Turbo-Stream decoding, bundle-first scheduling, and V-Bucks balance checks run locally in Rust/WASM. The page bridge only allows the 4 same-origin www.fortnite.com paths below and enforces expectedTotalPrice=0.',
    guardOpenShop: 'Open and sign in to fortnite.com/item-shop first',
    guardReload: 'Click "Reload Tab" above to attach the same-origin bridge',
    guardSignedOut: 'Signed out — claiming locked',
    guardNoToken: 'No active Pirate Token — claiming locked',
    guardReady: (bal) => `Token active · Balance ${bal} (hardcoded 0 V-Bucks guard)`,
    guardStart: (bal) => `V-Bucks Guard: initial balance ${bal} V-Bucks`,
    guardSafe: (bal) => `V-Bucks untouched · ${bal} V-Bucks`,
    guardAlert: (s, e) => `SAFETY ABORT: V-Bucks changed ${s} → ${e}!`,
    guardErr: 'Shop read failed — zero purchases attempted',
    noticeSignInTitle: 'Sign in required',
    noticeSignInBody: 'Sign in on fortnite.com with your Pirate Token account, then click ↻ to refresh.',
    noticeNoTokenTitle: 'No active Pirate Shop Token',
    noticeNoTokenBody: 'Items still cost V-Bucks on this account. Nothing will be purchased.',
    noticeAllDoneTitle: 'Everything claimed!',
    noticeAllDoneBody: 'You already own every free item in today’s shop. Check back after the next rotation.',
    bundleTag: 'PKG',
    bundleTagFull: 'Bundle',
    pending: 'Queued',
    working: 'Claiming…',
    claimed: (g) => (g > 0 ? `+${g}` : 'Claimed'),
    viaBundle: 'Via Bundle',
    alreadyOwned: 'Owned',
    failed: 'Skipped',
    totalMeta: (n) => `${n} total`,
    notCoveredSummary: (n) => `Items not covered by token (${n})`,
    realMoney: 'Real-money pack',
    failedSummary: (n) => `View ${n} skipped/failed items`,
    stopping: 'Stopping after current requests…',
    dryRunRunning: 'Running Dry Run preview…',
    engineStarting: 'Starting Rust/WASM engine…',
    dryRunDone: 'Dry Run complete (0 purchases sent)',
    runDone: 'Finished',
    runAborted: 'Aborted',
    toastClaimed: (t) => `✓ Claimed: ${t}`,
  },
};

const els = {
  confetti: $('confetti-canvas'),
  btnLang: $('btn-lang'),
  btnTheme: $('btn-theme'),
  btnRefresh: $('btn-refresh'),
  connDot: $('conn-dot'),
  connLabel: $('conn-label'),
  tabActions: $('tab-actions'),
  btnOpenShop: $('btn-open-shop'),
  btnReloadTab: $('btn-reload-tab'),
  statTotal: $('stat-total'),
  tokenPill: $('token-pill'),
  statBundles: $('stat-bundles'),
  statSingles: $('stat-singles'),
  statJamTracks: $('stat-jamtracks'),
  statOwned: $('stat-owned'),
  routesStrip: $('routes-strip'),
  guardBar: $('guard-bar'),
  guardText: $('guard-text'),
  segConcurrency: $('seg-concurrency'),
  segDelay: $('seg-delay'),
  btnClaim: $('btn-claim'),
  btnDryRun: $('btn-dryrun'),
  btnStop: $('btn-stop'),
  progressWrap: $('progress-wrap'),
  statusText: $('status-text'),
  elapsedText: $('elapsed-text'),
  progressCount: $('progress-count'),
  progressFill: $('progress-fill'),
  toastBar: $('toast-bar'),
  noticeCard: $('notice-card'),
  noticeTitle: $('notice-title'),
  noticeBody: $('notice-body'),
  summaryCard: $('summary-card'),
  summaryBody: $('summary-body'),
  btnReloadAfter: $('btn-reload-after'),
  failedDetails: $('failed-details'),
  failedSummary: $('failed-summary'),
  failedList: $('failed-list'),
  itemsCard: $('items-card'),
  itemsMeta: $('items-meta'),
  itemsContainer: $('items-container'),
  viewGrid: $('view-grid'),
  viewList: $('view-list'),
  notCoveredCard: $('notcovered-card'),
  notCoveredSummary: $('notcovered-summary'),
  notCoveredList: $('notcovered-list'),
  endpointsList: $('endpoints-list'),
};

let lang = localStorage.getItem('fpc_lang') === 'en' ? 'en' : 'zh';
let theme = localStorage.getItem('fpc_theme') === 'light' ? 'light' : 'dark';
let viewMode = localStorage.getItem('fpc_view') === 'list' ? 'list' : 'grid';
let concurrency = Number(localStorage.getItem('fpc_conc')) || 2;
let delayMs = localStorage.getItem('fpc_delay') != null ? Number(localStorage.getItem('fpc_delay')) : 250;

let wasmReady = false;
let session = null;
let activeTabId = null;
let discoveredCategories = [];
let isRunning = false;
let currentItems = [];
let itemStates = new Map();
let totalTargets = 0;
let doneTargets = 0;
let runStartTime = 0;
let elapsedTimer = null;

const t = () => I18N[lang];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('fpc_theme', theme);
}

function applyLang() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  els.btnLang.textContent = lang === 'zh' ? 'EN' : '中文';
  localStorage.setItem('fpc_lang', lang);
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    if (typeof t()[key] === 'string') node.textContent = t()[key];
  });
}

function syncSegButtons(container, activeVal) {
  container.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.val) === activeVal);
  });
}

function setConn(text, tone) {
  els.connLabel.textContent = text;
  els.connDot.className = `pulse-dot is-${tone}`;
}

function setTokenPill(text, tone) {
  els.tokenPill.textContent = text;
  els.tokenPill.className = `status-pill is-${tone}`;
}

function setGuard(text, tone = 'ok') {
  els.guardText.textContent = text;
  els.guardBar.className = 'guard-banner' + (tone === 'ok' ? '' : ` is-${tone}`);
}

function showNotice(title, body, isError = false) {
  els.noticeTitle.textContent = title;
  els.noticeBody.textContent = body;
  els.noticeCard.classList.toggle('is-error', isError);
  els.noticeCard.hidden = false;
}

function hideNotice() {
  els.noticeCard.hidden = true;
}

async function findFortniteTab() {
  const tabs = await chrome.tabs.query({ url: 'https://www.fortnite.com/*' });
  if (!tabs.length) return null;
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  const score = (tab) =>
    (tab.id === current?.id ? 4 : 0) +
    (/\/item-shop\/?([?#]|$)/.test(tab.url || '') ? 2 : 0) +
    (tab.windowId === current?.windowId ? 1 : 0);
  return tabs.sort((a, b) => score(b) - score(a))[0];
}

async function makeTransportRequest(method, path, body) {
  if (activeTabId == null) throw new Error('Not connected to fortnite.com');
  const resp = await chrome.tabs.sendMessage(activeTabId, {
    type: 'fpc:request',
    method,
    path,
    body,
  });
  if (!resp || !resp.ok) {
    throw new Error(resp?.error || 'Bridge request failed — please reload the Item Shop tab');
  }
  return { status: resp.status, body: resp.body };
}

function renderEndpoints() {
  const paths = whitelisted_endpoints() || [];
  els.endpointsList.innerHTML = '';
  for (const p of paths) {
    const li = document.createElement('li');
    li.textContent = p;
    els.endpointsList.appendChild(li);
  }
}

function renderRoutes(routes) {
  if (!routes || !routes.length) {
    els.routesStrip.hidden = true;
    return;
  }
  els.routesStrip.hidden = false;
  els.routesStrip.innerHTML = '';
  const prefix = document.createElement('span');
  prefix.textContent = t().scannedPrefix;
  els.routesStrip.appendChild(prefix);
  for (const r of routes) {
    const chip = document.createElement('span');
    chip.className = 'route-chip';
    chip.textContent = r;
    els.routesStrip.appendChild(chip);
  }
}

function renderNotCovered(items) {
  if (!items || !items.length) {
    els.notCoveredCard.hidden = true;
    return;
  }
  els.notCoveredCard.hidden = false;
  els.notCoveredSummary.textContent = t().notCoveredSummary(items.length);
  els.notCoveredList.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = item.title;
    const price = document.createElement('span');
    price.className = 'muted';
    price.textContent =
      item.currencyType === 'RealMoney'
        ? t().realMoney
        : `${(item.finalPrice ?? 0).toLocaleString()} V-Bucks`;
    li.appendChild(name);
    li.appendChild(price);
    els.notCoveredList.appendChild(li);
  }
}

function badgeSymbol(status) {
  if (status === 'claimed') return '✓';
  if (status === 'viaBundle' || status === 'alreadyOwned') return '✦';
  if (status === 'failed') return '!';
  return '';
}

function statusLabel(st) {
  if (!st) return t().pending;
  switch (st.status) {
    case 'working': return t().working;
    case 'claimed': return t().claimed(st.granted || 0);
    case 'viaBundle': return t().viaBundle;
    case 'alreadyOwned': return t().alreadyOwned;
    case 'failed': return st.detail || t().failed;
    default: return t().pending;
  }
}

function renderItems() {
  els.viewGrid.classList.toggle('is-active', viewMode === 'grid');
  els.viewList.classList.toggle('is-active', viewMode === 'list');
  els.itemsContainer.className = viewMode === 'grid' ? 'items-grid' : 'items-list';
  els.itemsContainer.innerHTML = '';

  if (!currentItems.length) {
    els.itemsCard.hidden = true;
    return;
  }
  els.itemsCard.hidden = false;
  els.itemsMeta.textContent = t().totalMeta(currentItems.length);

  for (const item of currentItems) {
    const st = itemStates.get(item.offerId);
    const stateCls = st ? ` s-${st.status}` : '';
    const tooltip = `${item.title}${item.basePrice ? ` (${item.basePrice.toLocaleString()} V-Bucks)` : ''}${st?.detail ? ` — ${st.detail}` : ''}`;

    if (viewMode === 'grid') {
      const tile = document.createElement('div');
      tile.className = `tile${item.isBundle ? ' is-bundle' : ''}${stateCls}`;
      tile.dataset.offerId = item.offerId;
      tile.title = tooltip;

      if (item.imageUrl) {
        const img = document.createElement('img');
        img.src = item.imageUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        tile.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'tile-fallback';
        fb.textContent = item.title;
        tile.appendChild(fb);
      }

      if (item.isBundle) {
        const rib = document.createElement('span');
        rib.className = 'tile-ribbon';
        rib.textContent = t().bundleTag;
        tile.appendChild(rib);
      } else if (item.isJamTrack) {
        const rib = document.createElement('span');
        rib.className = 'tile-ribbon is-jam';
        rib.textContent = t().jamTag;
        tile.appendChild(rib);
      }

      const badge = document.createElement('span');
      badge.className = 'tile-badge';
      badge.textContent = badgeSymbol(st?.status);
      tile.appendChild(badge);
      els.itemsContainer.appendChild(tile);
    } else {
      const row = document.createElement('div');
      row.className = `list-row${stateCls}`;
      row.dataset.offerId = item.offerId;
      row.title = tooltip;

      const left = document.createElement('div');
      left.className = 'list-left';
      if (item.imageUrl) {
        const img = document.createElement('img');
        img.className = 'list-thumb';
        img.src = item.imageUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        left.appendChild(img);
      }
      if (item.isBundle) {
        const tag = document.createElement('span');
        tag.className = 'tag-bundle';
        tag.textContent = t().bundleTagFull;
        left.appendChild(tag);
      } else if (item.isJamTrack) {
        const tag = document.createElement('span');
        tag.className = 'tag-jam';
        tag.textContent = t().jamTagFull;
        left.appendChild(tag);
      }
      const title = document.createElement('span');
      title.className = 'list-title';
      title.textContent = item.title;
      left.appendChild(title);

      const status = document.createElement('span');
      status.className = 'list-status';
      status.textContent = statusLabel(st);

      row.appendChild(left);
      row.appendChild(status);
      els.itemsContainer.appendChild(row);
    }
  }
}

function patchItemDom(offerId) {
  const st = itemStates.get(offerId);
  const el = els.itemsContainer.querySelector(`[data-offer-id="${CSS.escape(offerId)}"]`);
  if (!el || !st) return;

  el.classList.remove('s-working', 's-claimed', 's-viaBundle', 's-alreadyOwned', 's-failed');
  el.classList.add(`s-${st.status}`);

  if (viewMode === 'grid') {
    const badge = el.querySelector('.tile-badge');
    if (badge) badge.textContent = badgeSymbol(st.status);
  } else {
    const label = el.querySelector('.list-status');
    if (label) label.textContent = statusLabel(st);
  }
  if (st.detail) el.title = `${st.title || offerId} — ${st.detail}`;
}

function updateProgress() {
  const pct = totalTargets > 0 ? Math.min(100, (doneTargets / totalTargets) * 100) : 0;
  els.progressCount.textContent = `${doneTargets} / ${totalTargets}`;
  els.progressFill.style.width = `${pct}%`;
}

function launchConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = els.confetti;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = (canvas.width = innerWidth * dpr);
  const H = (canvas.height = innerHeight * dpr);
  const colors = ['#fef08a', '#f59e0b', '#fb923c', '#38bdf8', '#4ade80', '#c084fc'];
  const parts = Array.from({ length: 75 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const speed = (Math.random() * 9 + 4) * dpr;
    return {
      x: W * 0.5,
      y: H * 0.28,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 6 * dpr,
      r: (Math.random() * 4 + 2.5) * dpr,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.25,
      coin: i % 3 === 0,
      c: colors[i % colors.length],
    };
  });
  const t0 = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, W, H);
    const life = (now - t0) / 2100;
    for (const p of parts) {
      p.vy += 0.3 * dpr;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.globalAlpha = Math.max(0, 1 - life * life);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.coin) {
        ctx.scale(Math.abs(Math.cos(p.rot * 2)) * 0.8 + 0.2, 1);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 1.25, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
      }
      ctx.restore();
    }
    if (life < 1) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  })(t0);
}

function handleClaimEvent(ev) {
  if (!ev || !ev.type) return;
  switch (ev.type) {
    case 'status':
      els.statusText.textContent = ev.message;
      break;
    case 'notice':
      showNotice(
        ev.kind === 'signInRequired' ? t().noticeSignInTitle : t().noticeNoTokenTitle,
        ev.message,
        false
      );
      break;
    case 'planReady':
      totalTargets = ev.totalFree;
      doneTargets = 0;
      currentItems = ev.items || [];
      itemStates = new Map();
      els.statTotal.textContent = String(ev.totalFree);
      els.statBundles.textContent = String(ev.bundles);
      els.statSingles.textContent = String(ev.singles);
      els.statJamTracks.textContent = String(ev.jamTracks ?? 0);
      renderRoutes(ev.scannedRoutes);
      els.progressWrap.hidden = false;
      updateProgress();
      renderItems();
      if (ev.startBalance != null) {
        setGuard(t().guardStart(ev.startBalance.toLocaleString()), 'ok');
      }
      break;
    case 'itemUpdate':
      itemStates.set(ev.offerId, {
        title: ev.title,
        status: ev.status,
        detail: ev.detail,
        granted: ev.granted,
      });
      patchItemDom(ev.offerId);
      if (ev.status === 'claimed') {
        els.toastBar.hidden = false;
        els.toastBar.textContent = t().toastClaimed(ev.title);
      }
      if (ev.status !== 'working') {
        doneTargets += 1;
        updateProgress();
      }
      break;
    case 'balanceChecked':
      if (ev.start != null && ev.current != null) {
        if (ev.current < ev.start) {
          setGuard(t().guardAlert(ev.start, ev.current), 'bad');
        } else {
          setGuard(t().guardSafe(ev.current.toLocaleString()), 'ok');
        }
      }
      break;
    case 'finished':
      renderSummary(ev.report);
      if (!ev.report.dryRun && !ev.report.stopped && ev.report.claimed > 0) {
        launchConfetti();
      }
      break;
    case 'error':
      showNotice(t().runAborted, ev.message, true);
      break;
  }
}

function renderSummary(report) {
  els.summaryCard.hidden = false;
  els.summaryBody.innerHTML = '';
  els.toastBar.hidden = true;

  const chip = (text, tone) => {
    const s = document.createElement('span');
    s.className = `chip chip-${tone}`;
    s.textContent = text;
    els.summaryBody.appendChild(s);
  };

  if (report.dryRun) {
    chip(t().dryRunDone, 'ok');
  } else {
    chip(lang === 'zh' ? `成功领取 ${report.claimed} 笔` : `Claimed ${report.claimed}`, 'ok');
    if (report.grantedCosmetics > 0) {
      chip(
        lang === 'zh'
          ? `入库饰品 ${report.grantedCosmetics} 件`
          : `${report.grantedCosmetics} cosmetics granted`,
        'ok'
      );
    }
    if (report.viaBundle > 0) {
      chip(
        lang === 'zh' ? `随捆绑包跳过 ${report.viaBundle} 件` : `${report.viaBundle} via bundles`,
        'muted'
      );
    }
    if (report.alreadyOwned > 0) {
      chip(
        lang === 'zh' ? `已拥有 ${report.alreadyOwned} 件` : `${report.alreadyOwned} owned`,
        'muted'
      );
    }
    if (report.failed?.length) {
      chip(
        lang === 'zh' ? `跳过/失败 ${report.failed.length} 件` : `${report.failed.length} skipped`,
        'warn'
      );
    }
    if (report.stopped) chip(lang === 'zh' ? '已手动停止' : 'Stopped', 'warn');
    if (report.safetyAborted) chip(lang === 'zh' ? '余额熔断' : 'Safety Aborted', 'bad');
  }

  if (report.startBalance != null && report.endBalance != null) {
    if (report.endBalance < report.startBalance) {
      chip(`V-Bucks ${report.startBalance} → ${report.endBalance}`, 'bad');
    } else {
      chip(
        lang === 'zh'
          ? `V 币零消耗 (${report.endBalance.toLocaleString()})`
          : `0 V-Bucks spent (${report.endBalance.toLocaleString()})`,
        'ok'
      );
    }
  }

  if (report.failed?.length) {
    els.failedDetails.hidden = false;
    els.failedSummary.textContent = t().failedSummary(report.failed.length);
    els.failedList.innerHTML = '';
    for (const f of report.failed) {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.textContent = f.title;
      const b = document.createElement('span');
      b.className = 'muted';
      b.textContent = f.reason;
      li.appendChild(a);
      li.appendChild(b);
      els.failedList.appendChild(li);
    }
  } else {
    els.failedDetails.hidden = true;
  }

  renderNotCovered(report.notCovered);
}

function setRunningUI(running) {
  isRunning = running;
  els.btnClaim.disabled = running || activeTabId == null;
  els.btnDryRun.disabled = running || activeTabId == null;
  els.btnRefresh.disabled = running;
  els.btnStop.hidden = !running;
  els.btnStop.disabled = false;

  if (running) {
    runStartTime = performance.now();
    els.elapsedText.textContent = '0.0s';
    clearInterval(elapsedTimer);
    elapsedTimer = setInterval(() => {
      const sec = ((performance.now() - runStartTime) / 1000).toFixed(1);
      els.elapsedText.textContent = `${sec}s`;
    }, 200);
  } else {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

async function refreshState() {
  if (!wasmReady || isRunning) return;
  hideNotice();
  els.tabActions.hidden = true;
  els.btnReloadTab.hidden = true;
  setConn(t().connChecking, 'muted');
  setTokenPill(t().tokenChecking, 'muted');

  const tab = await findFortniteTab();
  if (!tab) {
    activeTabId = null;
    setConn(t().connNoTab, 'warn');
    setTokenPill(t().tokenNone, 'muted');
    els.tabActions.hidden = false;
    setGuard(t().guardOpenShop, 'warn');
    els.btnClaim.disabled = true;
    els.btnDryRun.disabled = true;
    return;
  }

  try {
    const pong = await chrome.tabs.sendMessage(tab.id, { type: 'fpc:ping' });
    if (!pong?.ok) throw new Error('no pong');
    activeTabId = tab.id;
    discoveredCategories = Array.isArray(pong.discoveredCategories) ? pong.discoveredCategories : [];
    setConn(t().connConnected, 'ok');
  } catch (_) {
    activeTabId = null;
    setConn(t().connNeedReload, 'warn');
    setTokenPill(t().tokenChecking, 'warn');
    els.tabActions.hidden = false;
    els.btnReloadTab.hidden = false;
    els.btnReloadTab.onclick = async () => {
      await chrome.tabs.reload(tab.id);
      setTimeout(refreshState, 1800);
    };
    setGuard(t().guardReload, 'warn');
    els.btnClaim.disabled = true;
    els.btnDryRun.disabled = true;
    return;
  }

  try {
    const info = await inspect_shop(discoveredCategories, makeTransportRequest, sleep);
    els.statTotal.textContent = String(info.totalFree);
    els.statBundles.textContent = String(info.freeBundles);
    els.statSingles.textContent = String(info.freeSingles);
    els.statJamTracks.textContent = String(info.freeJamTracks ?? 0);
    els.statOwned.textContent = String(info.alreadyOwned);
    renderRoutes(info.scannedRoutes);
    renderNotCovered(info.notCoveredItems);

    if (!info.loggedIn) {
      setTokenPill(t().tokenSignedOut, 'warn');
      showNotice(t().noticeSignInTitle, t().noticeSignInBody);
      setGuard(t().guardSignedOut, 'warn');
      els.btnClaim.disabled = true;
      els.btnDryRun.disabled = true;
      return;
    }

    if (!info.hasToken) {
      setTokenPill(t().tokenNone, 'warn');
      showNotice(t().noticeNoTokenTitle, t().noticeNoTokenBody);
      setGuard(t().guardNoToken, 'warn');
      els.btnClaim.disabled = true;
      els.btnDryRun.disabled = true;
      return;
    }

    setTokenPill(t().tokenActive, 'ok');
    const balStr =
      info.vbucksBalance != null ? `${info.vbucksBalance.toLocaleString()} V-Bucks` : '?';
    setGuard(t().guardReady(balStr), 'ok');

    currentItems = info.previewItems || [];
    itemStates = new Map();
    renderItems();

    els.btnClaim.disabled = info.totalFree === 0;
    els.btnDryRun.disabled = false;
    if (info.totalFree === 0) {
      showNotice(t().noticeAllDoneTitle, t().noticeAllDoneBody);
    }
  } catch (err) {
    setTokenPill('Error', 'bad');
    showNotice(t().runAborted, String(err?.message || err), true);
    setGuard(t().guardErr, 'bad');
    els.btnClaim.disabled = true;
    els.btnDryRun.disabled = true;
  }
}

async function startRun(dryRun) {
  if (!wasmReady || isRunning || activeTabId == null) return;
  hideNotice();
  els.summaryCard.hidden = true;
  els.toastBar.hidden = true;
  setRunningUI(true);
  els.progressWrap.hidden = false;
  els.statusText.textContent = dryRun ? t().dryRunRunning : t().engineStarting;

  const config = {
    concurrency,
    requestDelayMs: delayMs,
    maxRetries: 4,
    dryRun,
    extraCategories: discoveredCategories,
  };

  try {
    await run_claim(session, config, makeTransportRequest, sleep, handleClaimEvent);
    els.statusText.textContent = dryRun ? t().dryRunDone : t().runDone;
  } catch (err) {
    showNotice(t().runAborted, String(err?.message || err), true);
    els.statusText.textContent = t().runAborted;
  } finally {
    setRunningUI(false);
  }
}

// Event wiring
els.btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  applyLang();
  renderItems();
  if (!isRunning) refreshState();
});

els.btnTheme.addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  applyTheme();
});

els.btnRefresh.addEventListener('click', refreshState);

els.btnOpenShop.addEventListener('click', async () => {
  const tab = await chrome.tabs.create({ url: SHOP_URL });
  activeTabId = tab.id;
  setTimeout(refreshState, 2500);
});

els.segConcurrency.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn || isRunning) return;
  concurrency = Number(btn.dataset.val);
  localStorage.setItem('fpc_conc', String(concurrency));
  syncSegButtons(els.segConcurrency, concurrency);
});

els.segDelay.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn || isRunning) return;
  delayMs = Number(btn.dataset.val);
  localStorage.setItem('fpc_delay', String(delayMs));
  syncSegButtons(els.segDelay, delayMs);
});

els.viewGrid.addEventListener('click', () => {
  viewMode = 'grid';
  localStorage.setItem('fpc_view', viewMode);
  renderItems();
});

els.viewList.addEventListener('click', () => {
  viewMode = 'list';
  localStorage.setItem('fpc_view', viewMode);
  renderItems();
});

els.btnClaim.addEventListener('click', () => startRun(false));
els.btnDryRun.addEventListener('click', () => startRun(true));

els.btnStop.addEventListener('click', () => {
  session?.stop();
  els.statusText.textContent = t().stopping;
  els.btnStop.disabled = true;
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isRunning && !els.btnStop.disabled) {
    els.btnStop.click();
  }
});

els.btnReloadAfter.addEventListener('click', async () => {
  if (activeTabId != null) {
    await chrome.tabs.reload(activeTabId);
    setTimeout(refreshState, 1800);
  }
});

(async () => {
  applyTheme();
  applyLang();
  syncSegButtons(els.segConcurrency, concurrency);
  syncSegButtons(els.segDelay, delayMs);
  try {
    await init();
    session = new ClaimSession();
    wasmReady = true;
    renderEndpoints();
    await refreshState();
  } catch (err) {
    showNotice('WASM Init Error', String(err?.message || err), true);
  }
})();
