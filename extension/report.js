import {
  buildCsvContent,
  clearLedger,
  computeLedgerStats,
  importLedgerJson,
  loadLedger,
  removeLedgerItem,
} from './ledger.js';

const $ = (id) => document.getElementById(id);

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
    carCosmetics: 'Car Cosmetics',
    kicks: 'Kicks',
    other: 'Other',
  },
};

const I18N = {
  zh: {
    tbTitle: '海盗战利品账本 & PDF 报告',
    searchPlaceholder: '搜索饰品名称…',
    groupDate: '按日期',
    groupCat: '按分类',
    groupAll: '全部墙',
    themeLight: '浅色省墨',
    themeDark: '暗黑典藏',
    exportJson: '备份 JSON',
    importJson: '导入 JSON',
    clearLedger: '清空',
    exportPdf: '📄 导出 PDF 报告',
    reportTitle: '海盗代币战利品收藏报告',
    generatedAt: '生成时间',
    emptyTitle: '账本里还没有记录',
    emptyBody:
      '请先在 fortnite.com/item-shop 使用本扩展领取免费商品，领取记录将自动累计到此账本。',
    kpiItems: '累计领取件数',
    kpiVbucks: '累计节省 V 币',
    kpiCash: '折合参考价值',
    kpiDays: '累计打卡天数',
    dailyChartTitle: '每日战利品与节省 V 币',
    catChartTitle: '分类价值分布',
    priceDisclaimer:
      '* 按 Epic 折前原价累计（原本即免费的 0 V 币活动包记为 0 VB）；折合现金按 13,500 V-Bucks ≈ $89.99 USD 估算，仅供参考。',
    allCats: '全部分类',
    allGalleryTitle: '全部战利品封面画廊',
    periodRange: (a, b) => (a === b ? `统计日期：${a}` : `统计区间：${a} → ${b}`),
    runsSub: (n) => `共记录 ${n} 次批量领取`,
    catsSub: (n) => `覆盖 ${n} 个饰品分类`,
    cashSub: (cny) => `约合 ¥${cny.toLocaleString()} CNY`,
    groupMeta: (cnt, vb) => `${cnt} 件 · 省 ${vb.toLocaleString()} V 币`,
    dayBarMeta: (cnt, vb) => `${cnt} 件 · ${vb.toLocaleString()} VB`,
    preparingPdf: (done, total) => `正在加载封面图 (${done}/${total})…`,
    confirmClear: '确定要清空全部本地累计战利品账本吗？建议先点「备份 JSON」。',
    importOk: (n) => `成功导入并合并 ${n} 件新战利品！`,
    importErr: (e) => `导入失败：${e}`,
  },
  en: {
    tbTitle: 'Pirate Loot Ledger & PDF Report',
    searchPlaceholder: 'Search cosmetics…',
    groupDate: 'By Date',
    groupCat: 'By Category',
    groupAll: 'All Gallery',
    themeLight: 'Light Print',
    themeDark: 'Dark Collector',
    exportJson: 'Backup JSON',
    importJson: 'Import JSON',
    clearLedger: 'Clear',
    exportPdf: '📄 Export PDF Report',
    reportTitle: 'Pirate Token Loot Collection Report',
    generatedAt: 'Generated',
    emptyTitle: 'Your loot ledger is empty',
    emptyBody:
      'Claim free items on fortnite.com/item-shop using the extension and your loot history will be recorded here automatically.',
    kpiItems: 'Total Items Looted',
    kpiVbucks: 'Total V-Bucks Saved',
    kpiCash: 'Est. Value Saved',
    kpiDays: 'Active Days',
    dailyChartTitle: 'Daily Loot & V-Bucks Saved',
    catChartTitle: 'Value by Category',
    priceDisclaimer:
      '* Calculated from Epic original pre-discount prices (natively 0 V-Bucks promotional items count as 0 VB). Cash equivalent estimated at 13,500 V-Bucks ≈ $89.99 USD.',
    allCats: 'All Categories',
    allGalleryTitle: 'Complete Cover-Art Gallery',
    periodRange: (a, b) => (a === b ? `Date: ${a}` : `Period: ${a} → ${b}`),
    runsSub: (n) => `Across ${n} claim runs`,
    catsSub: (n) => `${n} cosmetic categories`,
    cashSub: (cny) => `≈ ¥${cny.toLocaleString()} CNY`,
    groupMeta: (cnt, vb) => `${cnt} items · ${vb.toLocaleString()} V-Bucks`,
    dayBarMeta: (cnt, vb) => `${cnt} · ${vb.toLocaleString()} VB`,
    preparingPdf: (done, total) => `Loading cover art (${done}/${total})…`,
    confirmClear: 'Clear your entire local loot ledger? Consider backing up JSON first.',
    importOk: (n) => `Imported & merged ${n} new items!`,
    importErr: (e) => `Import failed: ${e}`,
  },
};

const els = {
  prepStatus: $('prep-status'),
  searchInput: $('search-input'),
  segGroupBy: $('seg-group-by'),
  btnTheme: $('btn-theme'),
  btnLang: $('btn-lang'),
  btnExportCsv: $('btn-export-csv'),
  btnExportJson: $('btn-export-json'),
  btnImportJson: $('btn-import-json'),
  fileImport: $('file-import'),
  btnClear: $('btn-clear'),
  btnExportPdf: $('btn-export-pdf'),
  reportPeriod: $('report-period'),
  generatedTime: $('generated-time'),
  emptyState: $('empty-state'),
  reportBody: $('report-body'),
  kpiItems: $('kpi-items'),
  kpiRuns: $('kpi-runs'),
  kpiVbucks: $('kpi-vbucks'),
  kpiCash: $('kpi-cash'),
  kpiCashSub: $('kpi-cash-sub'),
  kpiDays: $('kpi-days'),
  kpiCats: $('kpi-cats'),
  dailyBars: $('daily-bars'),
  catBars: $('cat-bars'),
  filterBar: $('filter-bar'),
  galleryRoot: $('gallery-root'),
};

let lang = localStorage.getItem('fpc_lang') === 'zh' ? 'zh' : 'en';
let theme = localStorage.getItem('fpc_report_theme') === 'light' ? 'light' : 'dark';
let groupBy = 'date';
let activeCategory = 'all';
let searchQuery = '';
let ledger = null;
let stats = null;

const t = () => I18N[lang];
const catName = (c) => CAT_LABELS[lang][c] || c;

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('fpc_report_theme', theme);
  els.btnTheme.textContent = theme === 'dark' ? t().themeLight : t().themeDark;
}

function applyLang() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  localStorage.setItem('fpc_lang', lang);
  els.btnLang.textContent = lang === 'zh' ? 'EN' : '中文';
  els.searchInput.placeholder = t().searchPlaceholder;
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.dataset.i18n;
    if (typeof t()[key] === 'string') node.textContent = t()[key];
  });
  applyTheme();
  if (stats) renderAll();
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function buildItemCard(item) {
  const card = document.createElement('article');
  card.className = 'item-card';

  const cover = document.createElement('div');
  cover.className = 'item-cover';
  cover.style.setProperty('--c1', item.color1 || (item.isJamTrack ? '#c084fc' : '#60a5fa'));
  cover.style.setProperty('--c2', item.color2 || (item.isJamTrack ? '#6366f1' : '#2563eb'));

  if (item.imageUrl) {
    const img = document.createElement('img');
    img.src = item.imageUrl;
    img.alt = item.title;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      img.remove();
      const fb = document.createElement('span');
      fb.className = 'item-cover-fallback';
      fb.textContent = item.title;
      cover.appendChild(fb);
    };
    cover.appendChild(img);
  } else {
    const fb = document.createElement('span');
    fb.className = 'item-cover-fallback';
    fb.textContent = item.title;
    cover.appendChild(fb);
  }

  const pill = document.createElement('span');
  pill.className = 'item-cat-pill';
  pill.textContent = catName(item.category);
  cover.appendChild(pill);

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'item-del-btn no-print';
  delBtn.textContent = '×';
  delBtn.title = lang === 'zh' ? '从账本移除此条' : 'Remove from ledger';
  delBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await removeLedgerItem(item.offerId);
    await reloadData();
  });
  cover.appendChild(delBtn);

  const info = document.createElement('div');
  info.className = 'item-info';

  const name = document.createElement('div');
  name.className = 'item-name';
  name.textContent = item.title;
  name.title = item.title;

  const foot = document.createElement('div');
  foot.className = 'item-foot';

  const price = document.createElement('span');
  price.className = 'item-price';
  price.textContent = item.basePrice ? `${item.basePrice.toLocaleString()} VB` : 'FREE';

  const date = document.createElement('span');
  date.className = 'item-date';
  date.textContent = item.dateKey || '';

  foot.appendChild(price);
  foot.appendChild(date);
  info.appendChild(name);
  info.appendChild(foot);
  card.appendChild(cover);
  card.appendChild(info);
  return card;
}

function renderBars(container, rows, isCat = false) {
  container.innerHTML = '';
  const maxVal = Math.max(1, ...rows.map((r) => r.vbucks || r.count));
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'bar-row';

    const name = document.createElement('span');
    name.className = 'bar-name';
    name.textContent = r.label;
    name.title = r.label;

    const track = document.createElement('div');
    track.className = 'bar-track';
    const fill = document.createElement('div');
    fill.className = `bar-fill${isCat ? ' is-cat' : ''}`;
    const pct = Math.max(4, Math.round(((r.vbucks || r.count) / maxVal) * 100));
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const meta = document.createElement('span');
    meta.className = 'bar-meta';
    meta.textContent = t().dayBarMeta(r.count, r.vbucks);

    row.appendChild(name);
    row.appendChild(track);
    row.appendChild(meta);
    container.appendChild(row);
  }
}

function renderFilterBar() {
  els.filterBar.innerHTML = '';
  const addPill = (val, label) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `fpill${activeCategory === val ? ' is-active' : ''}`;
    btn.textContent = label;
    btn.addEventListener('click', () => {
      activeCategory = val;
      renderFilterBar();
      renderGallery();
    });
    els.filterBar.appendChild(btn);
  };

  addPill('all', `${t().allCats} (${stats.totalItems})`);
  for (const c of stats.byCategory) {
    addPill(c.category, `${catName(c.category)} (${c.count})`);
  }
}

function renderGallery() {
  els.galleryRoot.innerHTML = '';
  const q = searchQuery.trim().toLowerCase();
  const filtered = stats.items.filter((it) => {
    if (activeCategory !== 'all' && it.category !== activeCategory) return false;
    if (q && !String(it.title || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (!filtered.length) return;

  const groups = [];
  if (groupBy === 'all') {
    const vb = filtered.reduce((acc, x) => acc + (x.basePrice || 0), 0);
    groups.push({ title: t().allGalleryTitle, items: filtered, vbucks: vb });
  } else if (groupBy === 'date') {
    const map = new Map();
    for (const it of filtered) {
      const k = it.dateKey || 'Unknown';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    for (const [k, items] of [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
      const vb = items.reduce((acc, x) => acc + (x.basePrice || 0), 0);
      groups.push({ title: k, items, vbucks: vb });
    }
  } else {
    const map = new Map();
    for (const it of filtered) {
      const k = it.category || 'other';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    const sorted = [...map.entries()].sort(
      (a, b) =>
        b[1].reduce((s, x) => s + (x.basePrice || 0), 0) -
        a[1].reduce((s, x) => s + (x.basePrice || 0), 0)
    );
    for (const [k, items] of sorted) {
      const vb = items.reduce((acc, x) => acc + (x.basePrice || 0), 0);
      groups.push({ title: catName(k), items, vbucks: vb });
    }
  }

  for (const g of groups) {
    const sec = document.createElement('section');
    sec.className = 'group-section';

    const hdr = document.createElement('div');
    hdr.className = 'group-header';
    const h = document.createElement('h3');
    h.className = 'group-title';
    h.textContent = g.title;
    const m = document.createElement('span');
    m.className = 'group-meta';
    m.textContent = t().groupMeta(g.items.length, g.vbucks);
    hdr.appendChild(h);
    hdr.appendChild(m);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const it of g.items) {
      grid.appendChild(buildItemCard(it));
    }

    sec.appendChild(hdr);
    sec.appendChild(grid);
    els.galleryRoot.appendChild(sec);
  }
}

function renderAll() {
  els.generatedTime.textContent = new Date().toLocaleString();
  if (!stats || stats.totalItems === 0) {
    els.emptyState.hidden = false;
    els.reportBody.hidden = true;
    els.reportPeriod.textContent = '-';
    els.btnExportPdf.disabled = true;
    return;
  }

  els.emptyState.hidden = true;
  els.reportBody.hidden = false;
  els.btnExportPdf.disabled = false;

  els.reportPeriod.textContent = t().periodRange(stats.firstDate, stats.lastDate);
  els.kpiItems.textContent = stats.totalItems.toLocaleString();
  els.kpiRuns.textContent = t().runsSub(Math.max(1, stats.runsCount));
  els.kpiVbucks.textContent = stats.totalVbucks.toLocaleString();
  els.kpiCash.textContent = `~$${stats.estUsd.toLocaleString()}`;
  els.kpiCashSub.textContent = t().cashSub(stats.estCny);
  els.kpiDays.textContent = String(stats.daysCount);
  els.kpiCats.textContent = t().catsSub(stats.byCategory.length);

  renderBars(
    els.dailyBars,
    stats.byDay.map((d) => ({ label: d.dateKey, count: d.count, vbucks: d.vbucks })),
    false
  );
  renderBars(
    els.catBars,
    stats.byCategory.map((c) => ({ label: catName(c.category), count: c.count, vbucks: c.vbucks })),
    true
  );

  renderFilterBar();
  renderGallery();
}

/**
 * Ensures all cover art images are eagerly loaded before invoking native Chrome PDF export
 * so no blank placeholders appear in the exported PDF.
 */
async function prepareAndExportPdf() {
  const imgs = [...document.querySelectorAll('#gallery-root img')];
  if (!imgs.length) {
    window.print();
    return;
  }

  els.btnExportPdf.disabled = true;
  els.prepStatus.hidden = false;
  let loaded = 0;
  const total = imgs.length;
  const updateStatus = () => {
    els.prepStatus.textContent = t().preparingPdf(loaded, total);
  };
  updateStatus();

  const waitOne = (img) =>
    new Promise((resolve) => {
      img.loading = 'eager';
      if (img.complete) {
        loaded += 1;
        updateStatus();
        resolve();
        return;
      }
      const done = () => {
        loaded += 1;
        updateStatus();
        resolve();
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 5000);
    });

  await Promise.all(imgs.map(waitOne));
  els.prepStatus.hidden = true;
  els.btnExportPdf.disabled = false;
  window.print();
}

async function reloadData() {
  ledger = await loadLedger();
  stats = computeLedgerStats(ledger);
  renderAll();
}

// Event Wiring
els.btnTheme.addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  applyTheme();
});

els.btnLang.addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  applyLang();
});

els.segGroupBy.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg');
  if (!btn) return;
  groupBy = btn.dataset.group;
  els.segGroupBy.querySelectorAll('.seg').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderGallery();
});

els.searchInput.addEventListener('input', () => {
  searchQuery = els.searchInput.value;
  renderGallery();
});

els.btnExportPdf.addEventListener('click', prepareAndExportPdf);

els.btnExportJson.addEventListener('click', () => {
  if (!ledger) return;
  downloadFile(
    `fortnite-pirate-ledger-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(ledger, null, 2),
    'application/json;charset=utf-8'
  );
});

els.btnExportCsv.addEventListener('click', () => {
  if (!ledger) return;
  downloadFile(
    `fortnite-pirate-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
    buildCsvContent(ledger),
    'text/csv;charset=utf-8'
  );
});

els.btnImportJson.addEventListener('click', () => els.fileImport.click());
els.fileImport.addEventListener('change', async () => {
  const file = els.fileImport.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const res = await importLedgerJson(text);
    alert(t().importOk(res.newlyAddedCount));
    await reloadData();
  } catch (err) {
    alert(t().importErr(err?.message || err));
  } finally {
    els.fileImport.value = '';
  }
});

els.btnClear.addEventListener('click', async () => {
  if (!confirm(t().confirmClear)) return;
  await clearLedger();
  await reloadData();
});

// Live auto-refresh if the user claims more items while report tab is open
if (chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.fpc_loot_ledger_v1) {
      reloadData();
    }
  });
}

(async () => {
  applyLang();
  await reloadData();
})();
