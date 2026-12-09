import init, {
  ClaimSession,
  inspect_shop,
  run_claim,
  whitelisted_endpoints,
} from './pkg/fortnite_pirate_wasm.js';
import {
  computeLedgerStats,
  loadLedger,
  recordClaimRun,
  upsertLedgerItems,
} from './ledger.js';

const SHOP_URL = 'https://www.fortnite.com/item-shop';
const $ = (id) => document.getElementById(id);

const urlParams = new URLSearchParams(location.search);
const isModalMode = urlParams.get('mode') === 'modal';
const channelToken = location.hash ? location.hash.slice(1) : '';
if (isModalMode) {
  document.body.classList.add('is-modal');
}

const CAT_LABELS = {
  zh: {
    bundles: '捆绑包',
    sidekicks: '伙伴',
    outfits: '皮肤',
    emotes: '表情',
    pickaxes: '镐子',
    backBlings: '背饰',
    gliders: '滑翔伞',
    wraps: '枪皮涂装',
    jamTracks: '唱片',
    instruments: '乐器',
    carCosmetics: '载具配件',
    kicks: '球鞋',
    other: '其他',
  },
  en: {
    bundles: 'Bundles',
    sidekicks: 'Sidekicks',
    outfits: 'Outfits',
    emotes: 'Emotes',
    pickaxes: 'Pickaxes',
    backBlings: 'Back Blings',
    gliders: 'Gliders',
    wraps: 'Wraps',
    jamTracks: 'Jam Tracks',
    instruments: 'Instruments',
    carCosmetics: 'Car cosmetics',
    kicks: 'Kicks',
    other: 'Other',
  },
};

const I18N = {
  zh: {
    connChecking: '检测商城连接…',
    connConnected: '已连接 www.fortnite.com',
    connNoTab: '未打开 fortnite.com 商城页',
    connNeedReload: '需刷新商城页以建立连接',
    concurrencyLabel: '并发数',
    delayLabel: '请求间隔',
    dryRunBtn: 'Dry Run 预览',
    auditSummary: '接口白名单与安全说明',
    openShop: '打开 fortnite.com 商城',
    reloadTab: '刷新商城页以连接',
    retry: '重新扫描',
    chooseWhat: '选择要领取的分类',
    selectAll: '全选',
    selectNone: '清空',
    safetyDesc: '绝不消耗 V 币。每笔请求固定以 0 V 币提交，若余额变动将立即熔断中止。',
    skipNextTime: '下次跳过选择页直接领取',
    cancel: '取消',
    stop: '停止',
    saveList: '保存 .txt',
    pdfReport: '战利品报告 / PDF',
    viewReport: '报告 / PDF',
    ledgerBanner: (items, vb, days) =>
      `累计已领 ${items.toLocaleString()} 件 · 共省 ${vb.toLocaleString()} V 币（${days} 天）`,
    tryAgain: '重试剩余',
    backPicker: '返回分类',
    done: '完成',
    freeHeadline: (n) => `${n} 件免费商品`,
    aboutValue: (v) => `约价值 ${v.toLocaleString()} V 币`,
    claimCount: (n) => `领取 ${n} 件商品`,
    balanceLabel: (b) => `余额: ${b != null ? b.toLocaleString() : '-'} V-Bucks`,
    scanningTitle: '正在扫描商城…',
    scanningSub: '并行读取主商城、完整唱片目录与分类子页…',
    signInTitle: '请先登录',
    signInSub: '请先在 fortnite.com 登录带有海盗代币的 Epic 账号，然后点击刷新。',
    noTokenTitle: '未检测到海盗代币',
    noTokenSub: '当前账号商城仍显示付费价格，为确保安全不会执行任何购买。',
    allOwnedTitle: '今日已全部拥有',
    allOwnedSub: '当前商城（含完整唱片目录）所有可免费领取的商品都已在你的仓库中！',
    theaterClaiming: 'CLAIM ALL',
    theaterVictory: 'ALL YOURS',
    theaterStopped: '已停止',
    theaterDryRun: 'DRY RUN 预览',
    stopping: '正在等待当前请求结束后停止…',
    victorySub: (cosmetics, dur) => `共 ${cosmetics.toLocaleString()} 件饰品已入库，耗时 ${dur}`,
    stoppedSub: (got) => `停止前已成功获取 ${got} 件商品。`,
    dryRunSub: (n) => `Dry Run 完成，共规划 ${n} 件免费商品（未发送任何购买请求）。`,
    chipBalanceOk: (b) => `✓ V 币零消耗: ${b.toLocaleString()}`,
    chipBalanceBad: (s, e) => `! V 币变动: ${s} → ${e}`,
    chipValue: (v) => `约价值 ${v.toLocaleString()} V 币`,
    chipClaims: (n) => `${n} 次领取`,
    chipBundles: (n) => `${n} 件随捆绑包入库`,
    chipFailed: (n) => `${n} 件跳过/失败`,
    notCoveredSummary: (n) => `${n} 件商品不在海盗代币覆盖范围内`,
    failedSummary: (n) => `查看 ${n} 件跳过/失败原因`,
    realMoney: '现金直购包',
  },
  en: {
    connChecking: 'Checking shop…',
    connConnected: 'Connected to www.fortnite.com',
    connNoTab: 'No fortnite.com Item Shop tab open',
    connNeedReload: 'Reload Item Shop tab to connect',
    concurrencyLabel: 'Concurrency',
    delayLabel: 'Request Delay',
    dryRunBtn: 'Dry Run Preview',
    auditSummary: 'Endpoint Whitelist & Safety',
    openShop: 'Open fortnite.com Shop',
    reloadTab: 'Reload Shop Tab',
    retry: 'Retry',
    chooseWhat: 'Choose what to claim',
    selectAll: 'All',
    selectNone: 'None',
    safetyDesc:
      'Never spends V-Bucks. Every claim is sent with a price of 0, and it stops straight away if your balance drops.',
    skipNextTime: 'Skip this screen next time',
    cancel: 'Cancel',
    stop: 'Stop',
    saveList: 'Save .txt',
    pdfReport: 'PDF Report',
    viewReport: 'Report / PDF',
    ledgerBanner: (items, vb, days) =>
      `Total looted: ${items.toLocaleString()} items · Saved ${vb.toLocaleString()} V-Bucks (${days}d)`,
    tryAgain: 'Try again',
    backPicker: 'Categories',
    done: 'Done',
    freeHeadline: (n) => `${n} FREE ITEMS`,
    aboutValue: (v) => `About ${v.toLocaleString()} V-Bucks of items`,
    claimCount: (n) => `Claim ${n} items`,
    balanceLabel: (b) => `Balance: ${b != null ? b.toLocaleString() : '-'} V-Bucks`,
    scanningTitle: 'SCANNING SHOP…',
    scanningSub: 'Reading main shop, full Jam Tracks catalog & categories…',
    signInTitle: 'SIGN IN FIRST',
    signInSub: 'Sign in on fortnite.com with your Pirate Shop token account, then refresh.',
    noTokenTitle: 'NO TOKEN ACTIVE',
    noTokenSub: 'This account does not have an active Pirate Shop token. Nothing was bought.',
    allOwnedTitle: 'ALL CLAIMED',
    allOwnedSub: 'You already own every free item in today’s shop (including Jam Tracks).',
    theaterClaiming: 'CLAIM ALL',
    theaterVictory: 'ALL YOURS',
    theaterStopped: 'STOPPED',
    theaterDryRun: 'DRY RUN',
    stopping: 'Stopping after current claims…',
    victorySub: (cosmetics, dur) => `${cosmetics.toLocaleString()} cosmetics added to your locker in ${dur}.`,
    stoppedSub: (got) => `Got ${got} items before stopping.`,
    dryRunSub: (n) => `Dry Run finished — ${n} free items planned (0 purchases sent).`,
    chipBalanceOk: (b) => `✓ V-Bucks untouched: ${b.toLocaleString()}`,
    chipBalanceBad: (s, e) => `! V-Bucks changed: ${s} → ${e}`,
    chipValue: (v) => `About ${v.toLocaleString()} V-Bucks of items`,
    chipClaims: (n) => `${n} claims`,
    chipBundles: (n) => `${n} came with bundles`,
    chipFailed: (n) => `${n} skipped`,
    notCoveredSummary: (n) => `${n} items the Pirate Shop doesn’t cover`,
    failedSummary: (n) => `Why ${n} items were skipped`,
    realMoney: 'Real-money pack',
  },
};

const els = {
  confetti: $('confetti-canvas'),
  heroEmblem: $('hero-emblem'),
  connDot: $('conn-dot'),
  connLabel: $('conn-label'),
  btnOpenReport: $('btn-open-report'),
  btnSettings: $('btn-settings'),
  btnLang: $('btn-lang'),
  btnRefresh: $('btn-refresh'),
  btnCloseModal: $('btn-close-modal'),
  ledgerStrip: $('ledger-strip'),
  ledgerSummaryText: $('ledger-summary-text'),
  btnStripReport: $('btn-strip-report'),
  settingsDrawer: $('settings-drawer'),
  segConcurrency: $('seg-concurrency'),
  segDelay: $('seg-delay'),
  btnDryRun: $('btn-dryrun'),
  routesStrip: $('routes-strip'),
  endpointsList: $('endpoints-list'),
  stageNotice: $('stage-notice'),
  noticeHeadline: $('notice-headline'),
  noticeSub: $('notice-sub'),
  noticeActions: $('notice-actions'),
  btnOpenShop: $('btn-open-shop'),
  btnReloadTab: $('btn-reload-tab'),
  btnRetryScan: $('btn-retry-scan'),
  stagePick: $('stage-pick'),
  pickHeadline: $('pick-headline'),
  pickValue: $('pick-value'),
  btnSelectAll: $('btn-select-all'),
  btnSelectNone: $('btn-select-none'),
  categoryGrid: $('category-grid'),
  pickBalance: $('pick-balance'),
  chkSkipPicker: $('chk-skip-picker'),
  btnCancelPick: $('btn-cancel-pick'),
  btnStartClaim: $('btn-start-claim'),
  btnStartLabel: $('btn-start-label'),
  stageTheater: $('stage-theater'),
  liveDone: $('live-done'),
  liveTotal: $('live-total'),
  theaterTitle: $('theater-title'),
  theaterStatus: $('theater-status'),
  theaterProgress: $('theater-progress'),
  pbarFill: $('pbar-fill'),
  liveToastWrap: $('live-toast-wrap'),
  victorySummary: $('victory-summary'),
  summaryChips: $('summary-chips'),
  failedDrawer: $('failed-drawer'),
  failedDrawerSummary: $('failed-drawer-summary'),
  failedDrawerList: $('failed-drawer-list'),
  notCoveredDrawer: $('notcovered-drawer'),
  notCoveredDrawerSummary: $('notcovered-drawer-summary'),
  notCoveredDrawerList: $('notcovered-drawer-list'),
  tileWall: $('tile-wall'),
  btnStop: $('btn-stop'),
  btnPdfReport: $('btn-pdf-report'),
  btnSaveList: $('btn-save-list'),
  btnTryAgain: $('btn-try-again'),
  btnBackPicker: $('btn-back-picker'),
  btnDone: $('btn-done'),
};

if (isModalMode) {
  els.btnCloseModal.hidden = false;
}

let lang = localStorage.getItem('fpc_lang') === 'zh' ? 'zh' : 'en';
let concurrency = Number(localStorage.getItem('fpc_conc')) || 2;
let delayMs = localStorage.getItem('fpc_delay') != null ? Number(localStorage.getItem('fpc_delay')) : 250;
let skipPicker = localStorage.getItem('fpc_skip_picker') === '1';

let wasmReady = false;
let session = null;
let activeTabId = null;
let discoveredCategories = [];
let isRunning = false;

let lastInspection = null;
let selectedCats = new Set();
let tileMap = new Map();
let itemLookup = new Map();
let claimedLog = [];
let totalTargets = 0;
let doneTargets = 0;
let displayedCount = 0;
let runStartTs = 0;
let currentRunDryRun = false;
let runPendingFlush = [];
let runFlushTimer = null;
let runAddedCount = 0;
let runAddedVbucks = 0;
let runRecorded = false;

async function flushPendingLedger() {
  if (runFlushTimer) {
    clearTimeout(runFlushTimer);
    runFlushTimer = null;
  }
  if (currentRunDryRun || runPendingFlush.length === 0) return;
  const batch = runPendingFlush.splice(0, runPendingFlush.length);
  try {
    const res = await upsertLedgerItems(batch);
    runAddedCount += res.newlyAddedCount;
    runAddedVbucks += res.newlyAddedVbucks;
    await refreshLedgerStrip();
  } catch (_) {
    // non-fatal
  }
}

function scheduleLedgerFlush() {
  if (currentRunDryRun || runFlushTimer) return;
  runFlushTimer = setTimeout(() => {
    runFlushTimer = null;
    flushPendingLedger();
  }, 250);
}

async function finalizeRunLedger(meta = null) {
  if (currentRunDryRun || runRecorded || claimedLog.length === 0) return;
  runRecorded = true;
  await flushPendingLedger();
  const claimedCount =
    meta?.claimedCount ?? claimedLog.filter((x) => x.status === 'claimed').length;
  const viaBundleCount =
    meta?.viaBundleCount ?? claimedLog.filter((x) => x.status === 'viaBundle').length;
  const durationSec =
    meta?.durationSec ?? (runStartTs ? (performance.now() - runStartTs) / 1000 : 0);
  try {
    await recordClaimRun(claimedLog, {
      claimedCount,
      viaBundleCount,
      newlyAddedCount: runAddedCount,
      vbucksSaved: runAddedVbucks,
      durationSec,
    });
    await refreshLedgerStrip();
  } catch (_) {
    // non-fatal
  }
}

const t = () => I18N[lang];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ============ Modal parent postMessage bridge ============
const pendingModalReqs = new Map();
let modalReqSeq = 1;

if (isModalMode) {
  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.__fpc !== 'parent' || msg.token !== channelToken) return;
    const p = pendingModalReqs.get(msg.id);
    if (!p) return;
    pendingModalReqs.delete(msg.id);
    if (msg.ok) p.resolve(msg.data);
    else p.reject(new Error(msg.error || 'Bridge error'));
  });
}

function sendParentMessage(action, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = modalReqSeq++;
    const timer = setTimeout(() => {
      pendingModalReqs.delete(id);
      reject(new Error('Parent bridge timeout'));
    }, 30000);
    pendingModalReqs.set(id, {
      resolve: (data) => { clearTimeout(timer); resolve(data); },
      reject: (err) => { clearTimeout(timer); reject(err); },
    });
    window.parent.postMessage(
      { __fpc: 'modal', token: channelToken, id, action, ...payload },
      'https://www.fortnite.com'
    );
  });
}

function closeModalOrNothing(reloadParent = false) {
  if (isModalMode) {
    window.parent.postMessage(
      { __fpc: 'modal', token: channelToken, action: 'close', reload: reloadParent },
      'https://www.fortnite.com'
    );
  } else if (reloadParent && activeTabId != null) {
    chrome.tabs.reload(activeTabId).then(() => setTimeout(refreshState, 1800));
  }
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
  if (isModalMode) {
    return sendParentMessage('request', { method, path, body });
  }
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

// ============ UI Helpers ============
function openReportTab() {
  if (chrome?.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: 'fpc:openReport' }).catch(() => {
      window.open(chrome.runtime.getURL('report.html'), '_blank');
    });
  } else {
    window.open('report.html', '_blank');
  }
}

async function refreshLedgerStrip() {
  const ledger = await loadLedger();
  const stats = computeLedgerStats(ledger);

  if (stats.totalItems > 0) {
    els.ledgerStrip.hidden = false;
    els.ledgerSummaryText.textContent = t().ledgerBanner(
      stats.totalItems,
      stats.totalVbucks,
      Math.max(1, stats.daysCount)
    );
  } else {
    els.ledgerStrip.hidden = true;
  }
}

function applyLang() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  els.btnLang.textContent = lang === 'zh' ? 'EN' : '中文';
  localStorage.setItem('fpc_lang', lang);
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    if (typeof t()[key] === 'string') node.textContent = t()[key];
  });
  if (isModalMode || activeTabId != null) setConn(t().connConnected, 'ok');
  if (lastInspection && !els.stagePick.hidden) renderPicker();
  refreshLedgerStrip();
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

function showStage(name) {
  els.stageNotice.hidden = name !== 'notice';
  els.stagePick.hidden = name !== 'pick';
  els.stageTheater.hidden = name !== 'theater';
}

function showNoticeStage(title, sub, opts = {}) {
  showStage('notice');
  els.noticeHeadline.textContent = title;
  els.noticeSub.textContent = sub;
  const anyBtn = opts.openShop || opts.reloadTab || opts.retry;
  els.noticeActions.hidden = !anyBtn;
  els.btnOpenShop.hidden = !opts.openShop;
  els.btnReloadTab.hidden = !opts.reloadTab;
  els.btnRetryScan.hidden = !opts.retry;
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
  for (const r of routes) {
    const chip = document.createElement('span');
    chip.className = 'route-chip';
    chip.textContent = r;
    els.routesStrip.appendChild(chip);
  }
}

function formatDuration(sec) {
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return lang === 'zh' ? `${m} 分 ${s} 秒` : `${m} min ${s} s`;
}

// ============ STAGE 1: CATEGORY PICKER ============
function renderPicker() {
  if (!lastInspection) return;
  showStage('pick');
  els.btnDryRun.disabled = false;
  els.chkSkipPicker.checked = skipPicker;
  els.pickBalance.textContent = t().balanceLabel(lastInspection.vbucksBalance);

  const cats = lastInspection.categories || [];
  els.categoryGrid.innerHTML = '';

  for (const bucket of cats) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-pill${selectedCats.has(bucket.category) ? ' is-selected' : ''}`;
    btn.dataset.cat = bucket.category;

    const left = document.createElement('div');
    left.className = 'cat-left';

    const thumbs = document.createElement('div');
    thumbs.className = 'cat-thumbs';
    if (bucket.previewImages?.length) {
      for (const src of bucket.previewImages.slice(0, 3)) {
        const img = document.createElement('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        thumbs.appendChild(img);
      }
    } else {
      const fb = document.createElement('span');
      fb.className = 'cat-thumbs-fallback';
      fb.textContent = '✦';
      thumbs.appendChild(fb);
    }

    const name = document.createElement('span');
    name.className = 'cat-name';
    name.textContent = CAT_LABELS[lang][bucket.category] || bucket.category;

    left.appendChild(thumbs);
    left.appendChild(name);

    const count = document.createElement('span');
    count.className = 'cat-count';
    count.textContent = String(bucket.count);

    btn.appendChild(left);
    btn.appendChild(count);
    btn.addEventListener('click', () => {
      if (selectedCats.has(bucket.category)) selectedCats.delete(bucket.category);
      else selectedCats.add(bucket.category);
      btn.classList.toggle('is-selected', selectedCats.has(bucket.category));
      updatePickerTotals();
    });
    els.categoryGrid.appendChild(btn);
  }

  updatePickerTotals();
}

function updatePickerTotals() {
  const cats = lastInspection?.categories || [];
  let count = 0;
  let value = 0;
  for (const b of cats) {
    if (selectedCats.has(b.category)) {
      count += b.count;
      value += b.totalVbucksValue || 0;
    }
  }
  els.pickHeadline.textContent = t().freeHeadline(count);
  els.pickValue.textContent = t().aboutValue(value);
  els.btnStartLabel.textContent = t().claimCount(count);
  els.btnStartClaim.disabled = count === 0;
}

// ============ STAGE 2 & 3: TILE WALL & EFFECTS ============
function animateCountTo(target) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || target === displayedCount) {
    displayedCount = target;
    els.liveDone.textContent = String(target);
    return;
  }
  const from = displayedCount;
  const t0 = performance.now();
  const dur = 260;
  (function step(now) {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    displayedCount = Math.round(from + (target - from) * e);
    els.liveDone.textContent = String(displayedCount);
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}

function buildTileWall(items) {
  tileMap = new Map();
  itemLookup = new Map();
  els.tileWall.innerHTML = '';

  for (const item of items) {
    itemLookup.set(item.offerId, item);
    const tile = document.createElement('div');
    tile.className = 'tile';
    tile.style.setProperty('--c1', item.color1 || (item.isJamTrack ? '#c084fc' : '#60a5fa'));
    tile.style.setProperty('--c2', item.color2 || (item.isJamTrack ? '#6366f1' : '#2563eb'));
    tile.title = `${item.title}${item.basePrice ? ` (${item.basePrice.toLocaleString()} V-Bucks)` : ''}`;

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
      const tag = document.createElement('span');
      tag.className = 'tile-tag';
      tag.textContent = 'BUNDLE';
      tile.appendChild(tag);
    } else if (item.isJamTrack) {
      const tag = document.createElement('span');
      tag.className = 'tile-tag is-jam';
      tag.textContent = 'JAM';
      tile.appendChild(tag);
    }

    const badge = document.createElement('span');
    badge.className = 'tile-badge';
    tile.appendChild(badge);

    els.tileWall.appendChild(tile);
    tileMap.set(item.offerId, tile);
  }
}

function sparkleTile(tile) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#fde047', '#f472b6', '#38bdf8', '#4ade80'];
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('i');
    s.className = 'tile-spark';
    const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 22 + Math.random() * 14;
    s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(ang) * dist}px`);
    s.style.background = colors[i % colors.length];
    tile.appendChild(s);
    setTimeout(() => s.remove(), 600);
  }
}

function showLiveToast(item) {
  els.liveToastWrap.innerHTML = '';
  const toast = document.createElement('div');
  toast.className = 'live-toast';

  const ava = document.createElement('span');
  ava.className = 'live-toast-ava';
  ava.style.setProperty('--c1', item?.color1 || '#38bdf8');
  ava.style.setProperty('--c2', item?.color2 || '#6366f1');
  if (item?.imageUrl) {
    const img = document.createElement('img');
    img.src = item.imageUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    ava.appendChild(img);
  }

  const title = document.createElement('span');
  title.className = 'live-toast-title';
  title.textContent = item?.title || '';

  const ok = document.createElement('span');
  ok.className = 'live-toast-ok';
  ok.textContent = '✓';

  toast.appendChild(ava);
  toast.appendChild(title);
  toast.appendChild(ok);
  els.liveToastWrap.appendChild(toast);
}

function launchConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = els.confetti;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = (canvas.width = innerWidth * dpr);
  const H = (canvas.height = innerHeight * dpr);
  const rc = els.heroEmblem.getBoundingClientRect();
  const ox = (rc.left + rc.width / 2) * dpr;
  const oy = (rc.top + rc.height / 2) * dpr;
  const colors = ['#fde047', '#f59e0b', '#f43f8e', '#38bdf8', '#4ade80', '#c084fc'];
  const parts = Array.from({ length: 120 }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    const sp = (Math.random() * 11 + 4) * dpr;
    return {
      x: ox, y: oy,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 6.5 * dpr,
      r: (Math.random() * 4.5 + 2.8) * dpr,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.28,
      kind: i % 4 === 0 ? 'coin' : i % 3 === 0 ? 'ring' : 'dot',
      c: colors[i % colors.length],
    };
  });
  const t0 = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, W, H);
    const life = (now - t0) / 2500;
    for (const p of parts) {
      p.vy += 0.32 * dpr;
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.globalAlpha = Math.max(0, 1 - life * life);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'coin') {
        ctx.scale(Math.abs(Math.cos(p.rot * 2)) * 0.8 + 0.2, 1);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(0, 0, p.r * 1.25, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath(); ctx.arc(0, 0, p.r * 0.65, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.c;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    if (life < 1) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  })(t0);
}

function updateProgressBar() {
  animateCountTo(doneTargets);
  const pct = totalTargets > 0 ? Math.min(100, (doneTargets / totalTargets) * 100) : 0;
  els.pbarFill.style.width = `${pct}%`;
}

function handleClaimEvent(ev) {
  if (!ev || !ev.type) return;
  switch (ev.type) {
    case 'status':
      els.theaterStatus.textContent = ev.message;
      break;
    case 'planReady':
      totalTargets = ev.totalFree;
      doneTargets = 0;
      displayedCount = 0;
      els.liveDone.textContent = '0';
      els.liveTotal.textContent = `/ ${totalTargets}`;
      els.pbarFill.style.width = '0%';
      renderRoutes(ev.scannedRoutes);
      buildTileWall(ev.items || []);
      break;
    case 'itemUpdate': {
      const tile = tileMap.get(ev.offerId);
      const meta = itemLookup.get(ev.offerId);
      if (tile) {
        tile.classList.remove('s-working', 's-claimed', 's-viaBundle', 's-alreadyOwned', 's-failed');
        tile.classList.add(`s-${ev.status}`);
        const badge = tile.querySelector('.tile-badge');
        if (ev.status === 'claimed' || ev.status === 'viaBundle' || ev.status === 'alreadyOwned') {
          badge.textContent = '✓';
        } else if (ev.status === 'failed') {
          badge.textContent = '!';
        }
        if (ev.detail) tile.title += ` — ${ev.detail}`;
        if (ev.status === 'working') {
          tile.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
        } else if (ev.status === 'claimed') {
          tile.animate(
            [{ transform: 'scale(.84)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
            { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' }
          );
          sparkleTile(tile);
          showLiveToast(meta || { title: ev.title });
        }
      }
      if (ev.status !== 'working') {
        doneTargets += 1;
        updateProgressBar();
        // Only record genuinely newly acquired items (`claimed` and `viaBundle`), never pre-owned `alreadyOwned`.
        if (ev.status === 'claimed' || ev.status === 'viaBundle') {
          const entry = {
            title: ev.title,
            offerId: ev.offerId,
            status: ev.status,
            basePrice: meta?.basePrice || 0,
            category: meta?.category || 'other',
            isBundle: Boolean(meta?.isBundle),
            isJamTrack: Boolean(meta?.isJamTrack),
            imageUrl: meta?.imageUrl || null,
            color1: meta?.color1 || null,
            color2: meta?.color2 || null,
          };
          claimedLog.push(entry);
          if (!currentRunDryRun) {
            runPendingFlush.push(entry);
            scheduleLedgerFlush();
          }
        }
      }
      break;
    }
    case 'finished':
      renderVictory(ev.report);
      break;
    case 'error':
      els.theaterStatus.textContent = ev.message;
      break;
  }
}

function renderVictory(report) {
  const sec = (performance.now() - runStartTs) / 1000;
  const durStr = formatDuration(sec);
  const got = report.claimed + report.viaBundle + report.alreadyOwned;

  els.theaterProgress.hidden = true;
  els.victorySummary.hidden = false;
  els.btnStop.hidden = true;
  els.btnDone.hidden = false;
  els.btnBackPicker.hidden = false;
  els.btnPdfReport.hidden = false;
  els.btnSaveList.hidden = claimedLog.length === 0;
  els.btnTryAgain.hidden = !(report.stopped || report.failed?.length);

  if (!report.dryRun && claimedLog.length > 0) {
    finalizeRunLedger({
      claimedCount: report.claimed,
      viaBundleCount: report.viaBundle,
      durationSec: sec,
    });
  }

  if (report.dryRun) {
    els.theaterTitle.textContent = t().theaterDryRun;
    els.theaterStatus.textContent = t().dryRunSub(totalTargets);
    // Light up all preview tiles softly in dry run
    for (const tile of tileMap.values()) tile.classList.add('s-viaBundle');
  } else if (report.stopped) {
    els.theaterTitle.textContent = t().theaterStopped;
    els.theaterStatus.textContent = t().stoppedSub(got);
  } else {
    els.theaterTitle.textContent = t().theaterVictory;
    const totalCosmetics = report.grantedCosmetics + report.viaBundle;
    els.theaterStatus.textContent = t().victorySub(totalCosmetics || got, durStr);
    if (got > 0) launchConfetti();
  }

  animateCountTo(report.dryRun ? totalTargets : got);

  // Summary Chips
  els.summaryChips.innerHTML = '';
  const addChip = (text, cls) => {
    const s = document.createElement('span');
    s.className = `vchip ${cls}`;
    s.textContent = text;
    els.summaryChips.appendChild(s);
  };

  if (report.startBalance != null && report.endBalance != null) {
    if (report.endBalance < report.startBalance) {
      addChip(t().chipBalanceBad(report.startBalance, report.endBalance), 'vchip-bad');
    } else {
      addChip(t().chipBalanceOk(report.endBalance), 'vchip-ok');
    }
  }

  const totalValue = claimedLog.reduce((acc, x) => acc + (x.basePrice || 0), 0);
  if (totalValue > 0) addChip(t().chipValue(totalValue), 'vchip-gold');
  if (report.claimed > 0) addChip(t().chipClaims(report.claimed), 'vchip-pink');
  if (report.viaBundle + report.alreadyOwned > 0) {
    addChip(t().chipBundles(report.viaBundle + report.alreadyOwned), 'vchip-purple');
  }
  if (report.failed?.length) addChip(t().chipFailed(report.failed.length), 'vchip-bad');

  // Failed Drawer
  if (report.failed?.length) {
    els.failedDrawer.hidden = false;
    els.failedDrawerSummary.textContent = t().failedSummary(report.failed.length);
    els.failedDrawerList.innerHTML = '';
    for (const f of report.failed) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = f.title;
      const b = document.createElement('span'); b.textContent = f.reason;
      li.appendChild(a); li.appendChild(b);
      els.failedDrawerList.appendChild(li);
    }
  } else {
    els.failedDrawer.hidden = true;
  }

  // Not Covered Drawer
  if (report.notCovered?.length) {
    els.notCoveredDrawer.hidden = false;
    els.notCoveredDrawerSummary.textContent = t().notCoveredSummary(report.notCovered.length);
    els.notCoveredDrawerList.innerHTML = '';
    for (const o of report.notCovered) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = o.title;
      const b = document.createElement('span');
      b.textContent =
        o.currencyType === 'RealMoney'
          ? t().realMoney
          : `${(o.finalPrice ?? 0).toLocaleString()} V-Bucks`;
      li.appendChild(a); li.appendChild(b);
      els.notCoveredDrawerList.appendChild(li);
    }
  } else {
    els.notCoveredDrawer.hidden = true;
  }
}

function downloadClaimedList() {
  const totalVal = claimedLog.reduce((acc, x) => acc + (x.basePrice || 0), 0);
  const lines = [
    `Fortnite Pirate Claimer — Claimed Items (${new Date().toISOString()})`,
    `Total items: ${claimedLog.length} | Approx value: ${totalVal.toLocaleString()} V-Bucks`,
    '------------------------------------------------------------',
    ...claimedLog.map(
      (x, i) =>
        `${String(i + 1).padStart(3, ' ')}. [${x.category}] ${x.title} (${x.basePrice.toLocaleString()} V-Bucks) — ${x.status}`
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fortnite-pirate-claimed-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ============ MAIN FLOW ============
async function refreshState(forcePicker = false) {
  if (!wasmReady || isRunning) return;
  els.settingsDrawer.hidden = true;
  setConn(t().connChecking, 'muted');
  showNoticeStage(t().scanningTitle, t().scanningSub);

  if (isModalMode) {
    try {
      const ping = await sendParentMessage('ping');
      discoveredCategories = Array.isArray(ping?.discoveredCategories) ? ping.discoveredCategories : [];
      setConn(t().connConnected, 'ok');
    } catch (err) {
      setConn(t().connNeedReload, 'bad');
      showNoticeStage('CONNECTION ERROR', String(err?.message || err), { retry: true });
      return;
    }
  } else {
    const tab = await findFortniteTab();
    if (!tab) {
      activeTabId = null;
      setConn(t().connNoTab, 'warn');
      showNoticeStage(t().connNoTab, t().signInSub, { openShop: true });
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
      showNoticeStage(t().connNeedReload, t().scanningSub, { reloadTab: true });
      els.btnReloadTab.onclick = async () => {
        await chrome.tabs.reload(tab.id);
        setTimeout(refreshState, 1800);
      };
      return;
    }
  }

  try {
    const info = await inspect_shop(discoveredCategories, makeTransportRequest, sleep);
    lastInspection = info;
    renderRoutes(info.scannedRoutes);
    await refreshLedgerStrip();

    if (!info.loggedIn) {
      showNoticeStage(t().signInTitle, t().signInSub, { retry: true });
      return;
    }
    if (!info.hasToken) {
      showNoticeStage(t().noTokenTitle, t().noTokenSub, { retry: true });
      return;
    }
    if (info.totalFree === 0) {
      showNoticeStage(t().allOwnedTitle, t().allOwnedSub, { retry: true });
      return;
    }

    selectedCats = new Set((info.categories || []).map((c) => c.category));

    if (skipPicker && isModalMode && !forcePicker) {
      startClaim(false);
    } else {
      renderPicker();
    }
  } catch (err) {
    showNoticeStage('ERROR', String(err?.message || err), { retry: true });
  }
}

async function startClaim(dryRun) {
  if (!wasmReady || isRunning) return;
  isRunning = true;
  claimedLog = [];
  currentRunDryRun = Boolean(dryRun);
  runPendingFlush = [];
  if (runFlushTimer) {
    clearTimeout(runFlushTimer);
    runFlushTimer = null;
  }
  runAddedCount = 0;
  runAddedVbucks = 0;
  runRecorded = false;
  runStartTs = performance.now();
  els.settingsDrawer.hidden = true;
  els.btnRefresh.disabled = true;

  showStage('theater');
  els.theaterTitle.textContent = dryRun ? t().theaterDryRun : t().theaterClaiming;
  els.theaterStatus.textContent = t().scanningSub;
  els.theaterProgress.hidden = false;
  els.victorySummary.hidden = true;
  els.liveToastWrap.innerHTML = '';

  els.btnStop.hidden = false;
  els.btnStop.disabled = false;
  els.btnPdfReport.hidden = true;
  els.btnSaveList.hidden = true;
  els.btnTryAgain.hidden = true;
  els.btnBackPicker.hidden = true;
  els.btnDone.hidden = true;

  const allCatsCount = lastInspection?.categories?.length || 0;
  const selectedArray =
    selectedCats.size > 0 && selectedCats.size < allCatsCount ? [...selectedCats] : null;

  const config = {
    concurrency,
    requestDelayMs: delayMs,
    maxRetries: 4,
    dryRun,
    extraCategories: discoveredCategories,
    selectedCategories: selectedArray,
  };

  try {
    await run_claim(session, config, makeTransportRequest, sleep, handleClaimEvent);
  } catch (err) {
    await finalizeRunLedger();
    els.theaterStatus.textContent = String(err?.message || err);
    els.btnStop.hidden = true;
    els.btnTryAgain.hidden = false;
    els.btnBackPicker.hidden = false;
    els.btnDone.hidden = false;
  } finally {
    await flushPendingLedger();
    isRunning = false;
    els.btnRefresh.disabled = false;
  }
}

// ============ Event Wiring ============
els.btnOpenReport.addEventListener('click', openReportTab);
els.btnStripReport.addEventListener('click', openReportTab);
els.btnPdfReport.addEventListener('click', openReportTab);

els.btnSettings.addEventListener('click', () => {
  els.settingsDrawer.hidden = !els.settingsDrawer.hidden;
});

els.btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  applyLang();
});

els.btnRefresh.addEventListener('click', () => refreshState(true));
els.btnRetryScan.addEventListener('click', () => refreshState(true));
els.btnCloseModal.addEventListener('click', async () => {
  if (isRunning) {
    session?.stop();
    await finalizeRunLedger();
  }
  closeModalOrNothing(false);
});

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

els.btnSelectAll.addEventListener('click', () => {
  selectedCats = new Set((lastInspection?.categories || []).map((c) => c.category));
  els.categoryGrid.querySelectorAll('.cat-pill').forEach((el) => el.classList.add('is-selected'));
  updatePickerTotals();
});

els.btnSelectNone.addEventListener('click', () => {
  selectedCats.clear();
  els.categoryGrid.querySelectorAll('.cat-pill').forEach((el) => el.classList.remove('is-selected'));
  updatePickerTotals();
});

els.chkSkipPicker.addEventListener('change', () => {
  skipPicker = els.chkSkipPicker.checked;
  localStorage.setItem('fpc_skip_picker', skipPicker ? '1' : '0');
});

els.btnCancelPick.addEventListener('click', () => {
  if (isModalMode) closeModalOrNothing(false);
  else refreshState();
});

els.btnStartClaim.addEventListener('click', () => startClaim(false));
els.btnDryRun.addEventListener('click', () => startClaim(true));
els.btnTryAgain.addEventListener('click', () => startClaim(false));
els.btnBackPicker.addEventListener('click', () => refreshState(true));
els.btnSaveList.addEventListener('click', downloadClaimedList);
els.btnDone.addEventListener('click', () => closeModalOrNothing(true));

els.btnStop.addEventListener('click', () => {
  session?.stop();
  flushPendingLedger();
  els.theaterStatus.textContent = t().stopping;
  els.btnStop.disabled = true;
});

window.addEventListener('pagehide', () => {
  if (claimedLog.length > 0 && !currentRunDryRun) {
    finalizeRunLedger();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && runPendingFlush.length > 0 && !currentRunDryRun) {
    flushPendingLedger();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (isRunning && !els.btnStop.disabled) {
    els.btnStop.click();
  } else if (isModalMode) {
    closeModalOrNothing(false);
  }
});

(async () => {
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
    showNoticeStage('WASM ERROR', String(err?.message || err));
  }
})();
