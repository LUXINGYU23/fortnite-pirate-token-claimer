// Persistent multi-day Pirate Token Loot Ledger stored locally in chrome.storage.local.
// Deduplicates by offerId so multi-day claiming or syncing never double-counts V-Bucks saved.

const STORAGE_KEY = 'fpc_loot_ledger_v1';

// Standard Fortnite 13,500 V-Bucks pack reference ($89.99 USD) for approximate savings estimate.
const USD_PER_VBUCK = 89.99 / 13500;
const CNY_PER_USD = 7.2;

export function localDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyLedger() {
  return { version: 1, runs: [], items: {} };
}

export async function loadLedger() {
  try {
    if (chrome?.storage?.local) {
      const res = await chrome.storage.local.get(STORAGE_KEY);
      const data = res?.[STORAGE_KEY];
      if (data && typeof data === 'object' && data.items) {
        return {
          version: 1,
          runs: Array.isArray(data.runs) ? data.runs : [],
          items: data.items || {},
        };
      }
      return emptyLedger();
    }
  } catch (_) {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.items) return parsed;
    }
  } catch (_) {
    // ignore
  }
  return emptyLedger();
}

export async function saveLedger(ledger) {
  try {
    if (chrome?.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: ledger });
      return;
    }
  } catch (_) {
    // fallback below
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
  } catch (_) {
    // ignore
  }
}

export async function clearLedger() {
  const fresh = emptyLedger();
  await saveLedger(fresh);
  return fresh;
}

/**
 * Records claimed/viaBundle items from a run into the persistent ledger.
 * Returns { ledger, newlyAddedCount, newlyAddedVbucks }.
 */
export async function recordClaimRun(entries, runMeta = null) {
  const ledger = await loadLedger();
  const now = new Date();
  const iso = now.toISOString();
  const dateKey = localDateKey(now);

  let newlyAddedCount = 0;
  let newlyAddedVbucks = 0;

  for (const item of entries || []) {
    if (!item?.offerId) continue;
    const prev = ledger.items[item.offerId];
    if (!prev) {
      newlyAddedCount += 1;
      newlyAddedVbucks += Math.max(0, Number(item.basePrice) || 0);
      ledger.items[item.offerId] = {
        offerId: item.offerId,
        title: item.title || item.offerId,
        category: item.category || 'other',
        isBundle: Boolean(item.isBundle),
        isJamTrack: Boolean(item.isJamTrack),
        basePrice: Math.max(0, Number(item.basePrice) || 0),
        imageUrl: item.imageUrl || null,
        color1: item.color1 || null,
        color2: item.color2 || null,
        status: item.status || 'claimed',
        claimedAt: item.claimedAt || iso,
        dateKey: item.dateKey || dateKey,
      };
    } else {
      // Enrich cover art / price / colors if previously missing, keep original date.
      if (!prev.imageUrl && item.imageUrl) prev.imageUrl = item.imageUrl;
      if (!prev.basePrice && item.basePrice) prev.basePrice = Math.max(0, Number(item.basePrice) || 0);
      if (!prev.color1 && item.color1) prev.color1 = item.color1;
      if (!prev.color2 && item.color2) prev.color2 = item.color2;
      if (prev.status === 'synced' && item.status && item.status !== 'synced') {
        prev.status = item.status;
      }
    }
  }

  if (runMeta && (newlyAddedCount > 0 || (runMeta.claimedCount || 0) > 0)) {
    ledger.runs.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: iso,
      dateKey,
      claimedCount: runMeta.claimedCount || 0,
      viaBundleCount: runMeta.viaBundleCount || 0,
      newlyAddedCount,
      vbucksSaved: newlyAddedVbucks,
      durationSec: Math.round((runMeta.durationSec || 0) * 10) / 10,
    });
  }

  await saveLedger(ledger);
  return { ledger, newlyAddedCount, newlyAddedVbucks };
}

/**
 * Backfills already-owned 0 V-Bucks items from today's live shop snapshot
 * (useful for items claimed before v0.4.0 or manually in-game).
 */
export async function syncOwnedFreeItems(ownedFreeItems) {
  const mapped = (ownedFreeItems || []).map((o) => ({
    ...o,
    status: 'synced',
  }));
  return recordClaimRun(mapped, null);
}

/**
 * Merges an imported JSON ledger backup without losing existing items.
 */
export async function importLedgerJson(rawText) {
  const parsed = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object' || typeof parsed.items !== 'object') {
    throw new Error('Invalid ledger JSON format');
  }
  const entries = Object.values(parsed.items);
  const res = await recordClaimRun(entries, null);
  if (Array.isArray(parsed.runs)) {
    const existingIds = new Set(res.ledger.runs.map((r) => r.id));
    for (const r of parsed.runs) {
      if (r?.id && !existingIds.has(r.id)) res.ledger.runs.push(r);
    }
    res.ledger.runs.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
    await saveLedger(res.ledger);
  }
  return res;
}

export function computeLedgerStats(ledger) {
  const items = Object.values(ledger?.items || {});
  items.sort((a, b) => {
    const d = String(b.dateKey || '').localeCompare(String(a.dateKey || ''));
    if (d !== 0) return d;
    return (b.basePrice || 0) - (a.basePrice || 0);
  });

  let totalVbucks = 0;
  const dayMap = new Map();
  const catMap = new Map();

  for (const it of items) {
    const price = Math.max(0, Number(it.basePrice) || 0);
    totalVbucks += price;

    const dk = it.dateKey || 'Unknown';
    if (!dayMap.has(dk)) dayMap.set(dk, { dateKey: dk, count: 0, vbucks: 0, items: [] });
    const dEntry = dayMap.get(dk);
    dEntry.count += 1;
    dEntry.vbucks += price;
    dEntry.items.push(it);

    const cat = it.category || 'other';
    if (!catMap.has(cat)) catMap.set(cat, { category: cat, count: 0, vbucks: 0, items: [] });
    const cEntry = catMap.get(cat);
    cEntry.count += 1;
    cEntry.vbucks += price;
    cEntry.items.push(it);
  }

  const byDay = [...dayMap.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const byCategory = [...catMap.values()].sort((a, b) => b.vbucks - a.vbucks || b.count - a.count);

  const estUsd = Math.round(totalVbucks * USD_PER_VBUCK);
  const estCny = Math.round(estUsd * CNY_PER_USD);

  return {
    totalItems: items.length,
    totalVbucks,
    estUsd,
    estCny,
    daysCount: byDay.length,
    runsCount: (ledger?.runs || []).length,
    firstDate: byDay[0]?.dateKey || null,
    lastDate: byDay[byDay.length - 1]?.dateKey || null,
    byDay,
    byCategory,
    items,
  };
}

export function buildCsvContent(ledger) {
  const stats = computeLedgerStats(ledger);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Date', 'Category', 'Title', 'Original V-Bucks', 'Status', 'Offer ID', 'Cover Image URL'];
  const rows = stats.items.map((it) =>
    [it.dateKey, it.category, it.title, it.basePrice || 0, it.status, it.offerId, it.imageUrl || '']
      .map(esc)
      .join(',')
  );
  // UTF-8 BOM for Excel CJK compatibility
  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}
