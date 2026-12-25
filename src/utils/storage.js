// Versioned persistence, plan export/import, backup reminder.
import { LOOKBACK_OPTIONS } from './finance';
import { TICKER } from './priceSnapshot';

const PREFIX = 'rpcompass_';
export const STORAGE_KEY = `${PREFIX}state`;
const SCENARIOS_KEY = `${PREFIX}scenarios`;
// Pre-rename keys (product was "Shannon's Demon"); read once, never written.
const LEGACY_STATE_KEYS = ['shannonsdemon_v2', 'shannonsdemon_v1'];
const LEGACY_SCENARIOS_KEYS = ['shannonsdemon_scenarios_v2', 'shannonsdemon_scenarios_v1'];
const LEGACY_PRICECACHE_KEY = 'shannonsdemon_pricecache_v1';
const SCHEMA_VERSION = 2;
const APP_ID = 'risk-parity-compass';
const LEGACY_APP_ID = 'shannonsdemon';
const BACKUP_DAYS = 30;
const SIZE_WARN_BYTES = 4 * 1024 * 1024; // localStorage is ~5MB

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // quota or private mode
  }
}

export function loadState() {
  const current = read(STORAGE_KEY);
  if (current) return current;
  const legacy = LEGACY_STATE_KEYS.map(read).find(v => v && typeof v === 'object');
  if (!legacy) return null;
  const migrated = { ...legacy, schemaVersion: SCHEMA_VERSION };
  write(STORAGE_KEY, migrated); // legacy key left in place as a backup
  return migrated;
}

export function saveState(state) {
  return write(STORAGE_KEY, { ...state, schemaVersion: SCHEMA_VERSION });
}

export function loadScenarios() {
  const s = [SCENARIOS_KEY, ...LEGACY_SCENARIOS_KEYS].map(read).find(Array.isArray);
  return Array.isArray(s) ? s : [];
}

export function saveScenarios(scenarios) {
  return write(SCENARIOS_KEY, scenarios);
}

export function exportPlan(state, scenarios = []) {
  return JSON.stringify(
    {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      state: { ...state, schemaVersion: SCHEMA_VERSION },
      scenarios,
    },
    null,
    2
  );
}

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = v => typeof v === 'string';
const amounts = v => isObject(v) && Object.values(v).every(Number.isFinite);
const RETIREMENT_TEXT = ['guardrail', 'driftMode', 'sequenceStrategy'];

// What each saved field must look like. A field may be missing: older plans have fewer.
const PLAN_FIELDS = {
  tickers: v => Array.isArray(v) && v.every(isText),
  lookback: v => LOOKBACK_OPTIONS.includes(v),
  threshold: v => Number.isFinite(v) && v > 0 && v <= 1,
  accounts: amounts,
  currentHoldings: v => isObject(v) && Object.values(v).every(amounts),
  retirement: v =>
    isObject(v) &&
    Object.entries(v).every(([key, x]) =>
      RETIREMENT_TEXT.includes(key)
        ? isText(x)
        : Number.isFinite(x) || (key === 'expectedReturn' && x === null)
    ),
  prefs: v => isObject(v) && (v.fontScale === undefined || Number.isFinite(v.fontScale)),
  learning: v => isObject(v) && (v.modules == null || isObject(v.modules)),
  selectedTemplateId: v => v === null || isText(v),
  extraTemplateIds: v => Array.isArray(v) && v.every(isText),
  comparisonMode: v => typeof v === 'boolean',
};
const invalidField = saved =>
  Object.keys(PLAN_FIELDS).find(k => saved[k] !== undefined && !PLAN_FIELDS[k](saved[k]));

const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

// Prices typed by hand: { [ticker]: { price, enteredAt } }. Entries that cannot be used are dropped.
export function cleanManualPrices(value) {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([t, v]) => TICKER.test(t) && isObject(v) && Number.isFinite(v.price) && v.price > 0)
      .map(([t, { price, enteredAt }]) => [
        t,
        { price, enteredAt: isDay(enteredAt) ? enteredAt : null },
      ])
  );
}

export function importPlan(json) {
  let doc;
  try {
    doc = JSON.parse(json);
  } catch {
    throw new Error('File is not valid JSON.');
  }
  if (doc?.app !== APP_ID && doc?.app !== LEGACY_APP_ID) {
    throw new Error('Not a Risk Parity Compass plan file.');
  }
  if (doc.schemaVersion > SCHEMA_VERSION) {
    throw new Error(`Plan was saved by a newer version (schema ${doc.schemaVersion}).`);
  }
  const s = doc.state;
  if (!isObject(s)) throw new Error('Plan has no state.');
  const bad = invalidField(s);
  if (bad) throw new Error(`Plan ${bad} is not valid.`);
  const scenarios = doc.scenarios ?? [];
  if (
    !Array.isArray(scenarios) ||
    scenarios.some(x => !isObject(x) || !x.tickers || invalidField(x))
  ) {
    throw new Error('Plan scenarios are not valid.');
  }
  const state = { ...s, schemaVersion: SCHEMA_VERSION };
  if (s.manualPrices !== undefined) state.manualPrices = cleanManualPrices(s.manualPrices);
  return { state, scenarios };
}

export function storageBytes() {
  try {
    let n = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(PREFIX) || k.startsWith('shannonsdemon_'))
        n += k.length + localStorage.getItem(k).length;
    }
    return n * 2; // UTF-16
  } catch {
    return 0;
  }
}

export function backupDue(lastBackupMs, now = Date.now()) {
  if (storageBytes() > SIZE_WARN_BYTES) return true;
  return lastBackupMs != null && now - lastBackupMs > BACKUP_DAYS * 864e5;
}

// Last good quote per ticker+lookback, so a Yahoo outage degrades to stale data, not failure.
const PRICE_CACHE_KEY = `${PREFIX}pricecache`;

export function getCachedQuote(ticker, lookback) {
  return (read(PRICE_CACHE_KEY) ?? read(LEGACY_PRICECACHE_KEY))?.[`${ticker}|${lookback}`] ?? null;
}

export function cacheQuote(quote, lookback, at = Date.now()) {
  const cache = read(PRICE_CACHE_KEY) ?? read(LEGACY_PRICECACHE_KEY) ?? {};
  cache[`${quote.ticker}|${lookback}`] = { ...quote, at };
  write(PRICE_CACHE_KEY, cache);
}
