// Versioned persistence, plan export/import, backup reminder.
import { cleanTaxRates } from './harvest';
import { ACCOUNT_TYPES, LOOKBACK_OPTIONS } from './finance';
import { cleanHistory, isDay, NO_HISTORY } from './history';
import { cleanLots, SELL_FIRST } from './lots';
import { TICKER } from './priceSnapshot';

const PREFIX = 'rpcompass_';
export const STORAGE_KEY = `${PREFIX}state`;
const SCENARIOS_KEY = `${PREFIX}scenarios`;
// Pre-rename keys (product was "Shannon's Demon"); read once, never written.
const LEGACY_STATE_KEYS = ['shannonsdemon_v2', 'shannonsdemon_v1'];
const LEGACY_SCENARIOS_KEYS = ['shannonsdemon_scenarios_v2', 'shannonsdemon_scenarios_v1'];
// Kept apart from the plan, so that damage to one cannot affect the other.
const HISTORY_KEY = `${PREFIX}history`;
// The saved text as it was before a repair: { parts, state, scenarios, history, dismissed }.
const DAMAGED_KEY = `${PREFIX}damaged`;
const LEGACY_PRICECACHE_KEY = 'shannonsdemon_pricecache_v1';
const SCHEMA_VERSION = 2;
const APP_ID = 'risk-parity-compass';
const LEGACY_APP_ID = 'shannonsdemon';
const BACKUP_DAYS = 30;
const SIZE_WARN_BYTES = 4 * 1024 * 1024; // localStorage is ~5MB

function readText(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parse(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

const read = key => parse(readText(key));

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
  if (isObject(current)) return current;
  const legacy = LEGACY_STATE_KEYS.map(read).find(isObject);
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

export function saveHistory(history) {
  return write(HISTORY_KEY, history);
}

const readHistory = text => cleanHistory(text ? parse(text) : undefined);

// Calls back with the history when another tab saves it. Returns a function that stops.
export function onHistorySaved(callback) {
  const listen = e => {
    if (e.key === HISTORY_KEY && e.newValue) callback(readHistory(e.newValue).history);
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}

// The history goes without its pause and deleted date, which are about this browser.
export function exportPlan(state, scenarios = [], { values } = NO_HISTORY) {
  return JSON.stringify(
    {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      state: { ...state, schemaVersion: SCHEMA_VERSION },
      scenarios,
      history: { values },
    },
    null,
    2
  );
}

const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = v => typeof v === 'string';
const amounts = v => isObject(v) && Object.values(v).every(Number.isFinite);
const RETIREMENT_TEXT = ['guardrail', 'driftMode', 'sequenceStrategy'];
const isRetirementInput = (x, key) =>
  RETIREMENT_TEXT.includes(key)
    ? isText(x)
    : Number.isFinite(x) || (key === 'expectedReturn' && x === null);

// What each saved field must look like. A field may be missing: older plans have fewer.
const PLAN_FIELDS = {
  tickers: v => Array.isArray(v) && v.every(isText),
  lookback: v => LOOKBACK_OPTIONS.includes(v),
  threshold: v => Number.isFinite(v) && v > 0 && v <= 1,
  accounts: amounts,
  examplesToCheck: v => Array.isArray(v) && v.every(a => ACCOUNT_TYPES.includes(a)),
  currentHoldings: v => isObject(v) && Object.values(v).every(amounts),
  retirement: v => isObject(v) && Object.entries(v).every(([key, x]) => isRetirementInput(x, key)),
  prefs: v => isObject(v) && (v.fontScale === undefined || Number.isFinite(v.fontScale)),
  learning: v =>
    isObject(v) &&
    (v.modules == null || (isObject(v.modules) && Object.values(v.modules).every(isObject))),
  selectedTemplateId: v => v === null || isText(v),
  extraTemplateIds: v => Array.isArray(v) && v.every(isText),
  comparisonMode: v => typeof v === 'boolean',
  lastBackupAt: v => v === null || Number.isFinite(v),
};
const invalidField = saved =>
  Object.keys(PLAN_FIELDS).find(k => saved[k] !== undefined && !PLAN_FIELDS[k](saved[k]));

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

// Purchase lots and the choices saved with them. What can't be read is left out.
function cleanLotFields(saved) {
  const fields = { ...saved };
  const { lots, dropped } = cleanLots(saved.lots);
  if (saved.lots !== undefined) fields.lots = lots;
  if (!SELL_FIRST.includes(saved.sellFirst)) delete fields.sellFirst;
  if (saved.lotsToCheck !== true) delete fields.lotsToCheck;
  const taxRates = cleanTaxRates(saved.taxRates);
  if (taxRates) fields.taxRates = taxRates;
  else delete fields.taxRates;
  return { fields, dropped };
}

const TARGET_SOURCES = ['template', 'own', 'equal-risk', 'earlier', 'example'];

// The chosen target (see target.js), checked. Null when its weights or their source can't be read.
function cleanTarget(value) {
  const { weights, source } = isObject(value) ? value : {};
  if (!isObject(weights) || !TARGET_SOURCES.includes(source)) return null;
  const usable = Object.entries(weights).every(
    ([t, w]) => TICKER.test(t) && (w === null || (Number.isFinite(w) && w >= 0 && w <= 1))
  );
  if (!usable) return null;
  const { templateId, setOn, lookback, asked } = value;
  return {
    weights,
    source,
    templateId: isText(templateId) ? templateId : null,
    setOn: isDay(setOn) ? setOn : null,
    lookback: LOOKBACK_OPTIONS.includes(lookback) ? lookback : null,
    asked: asked === true,
  };
}

// A target that can't be read is left out, so its plan is treated as an older one. Like purchase
// lots it is not one of PLAN_FIELDS: it never blocks an import or drops a scenario.
function cleanTargetField(saved) {
  if (!isObject(saved) || saved.target == null) return { fields: saved, damaged: false };
  const { target, ...fields } = saved;
  const checked = cleanTarget(target);
  if (checked) fields.target = checked;
  return { fields, damaged: !checked };
}

const isScenario = x =>
  isObject(x) && x.tickers && (x.name === undefined || isText(x.name)) && !invalidField(x);

// What can be kept of a field that fails its check; any other field falls back to its default.
const only = (v, ok) =>
  isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => ok(x, k))) : undefined;
const finite = v => only(v, x => Number.isFinite(x));
const SALVAGE = {
  tickers: v => (Array.isArray(v) && v.some(isText) ? v.filter(isText) : undefined),
  accounts: finite,
  currentHoldings: v =>
    isObject(v)
      ? Object.fromEntries(Object.entries(only(v, isObject)).map(([a, held]) => [a, finite(held)]))
      : undefined,
  retirement: v => only(v, isRetirementInput),
  prefs: v => only(v, (x, key) => key !== 'fontScale' || Number.isFinite(x)),
  learning: v => (isObject(v) ? { ...v, modules: only(v.modules, isObject) ?? {} } : undefined),
};
const PART_NAMES = {
  tickers: 'ticker list',
  lookback: 'look-back period',
  threshold: 'rebalance threshold',
  accounts: 'typed balances',
  examplesToCheck: 'typed balances',
  currentHoldings: 'holdings',
  manualPrices: 'typed prices',
  retirement: 'retirement inputs',
  prefs: 'display settings',
  learning: 'learning progress',
  selectedTemplateId: 'portfolio choices',
  extraTemplateIds: 'portfolio choices',
  comparisonMode: 'portfolio choices',
  lastBackupAt: 'last backup date',
};

// Repairs the fields that fail their check. `bad` names them.
function repair(saved) {
  const fields = { ...saved };
  const bad = Object.keys(PLAN_FIELDS).filter(
    k => fields[k] !== undefined && !PLAN_FIELDS[k](fields[k])
  );
  for (const k of bad) {
    const kept = SALVAGE[k]?.(fields[k]);
    if (kept === undefined) delete fields[k];
    else fields[k] = kept;
  }
  if (fields.manualPrices !== undefined) {
    const prices = cleanManualPrices(fields.manualPrices);
    const count = Object.keys(fields.manualPrices ?? {}).length;
    if (!isObject(fields.manualPrices) || Object.keys(prices).length < count) {
      bad.push('manualPrices');
    }
    fields.manualPrices = prices;
  }
  return { fields, bad };
}

const firstText = keys => keys.map(readText).find(Boolean) ?? null;

// Everything saved in this browser, checked, for the app to start from. Damaged parts are repaired
// or left out, and the original text is kept under DAMAGED_KEY before the app can save over it.
// `damage` is reported until dismissed.
export function loadSaved() {
  const stateText = firstText([STORAGE_KEY, ...LEGACY_STATE_KEYS]);
  const scenariosText = firstText([SCENARIOS_KEY, ...LEGACY_SCENARIOS_KEYS]);
  const parts = [];

  if (stateText && !isObject(parse(stateText))) parts.push('saved plan');
  const { fields, bad } = repair(loadState());
  parts.push(...bad.map(k => PART_NAMES[k]));
  const { fields: lotted, dropped } = cleanLotFields(fields);
  if (dropped > 0) parts.push('purchase lots');
  const { fields: state, damaged: badTarget } = cleanTargetField(lotted);

  const found = loadScenarios();
  const checked = found.map(x => cleanTargetField(isObject(x) ? repair(x).fields : x));
  const scenarios = checked.map(c => c.fields).filter(isScenario);
  if (badTarget || checked.some(c => c.damaged)) parts.push('target weights');
  if (
    (scenariosText && !Array.isArray(parse(scenariosText))) ||
    !found.every(x => isScenario(x) && repair(x).bad.length === 0)
  ) {
    parts.push('saved scenarios');
  }

  const historyText = readText(HISTORY_KEY);
  const { history, damaged } = readHistory(historyText);
  if (damaged) parts.push('value history');

  if (parts.length === 0) {
    const kept = read(DAMAGED_KEY);
    const pending = isObject(kept) && !kept.dismissed && Array.isArray(kept.parts);
    return { state, scenarios, history, damage: pending ? kept : null };
  }
  const damage = {
    parts: [...new Set(parts)],
    state: stateText,
    scenarios: scenariosText,
    history: historyText,
  };
  write(DAMAGED_KEY, damage);
  return { state, scenarios, history, damage };
}

export function dismissDamage() {
  const kept = read(DAMAGED_KEY);
  if (isObject(kept)) write(DAMAGED_KEY, { ...kept, dismissed: true });
}

// The original data as a plan file, which can be imported once the damaged values are mended.
export const damagedFile = ({ state, scenarios, history }) =>
  JSON.stringify(
    {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      state: parse(state) ?? state,
      scenarios: parse(scenarios) ?? scenarios ?? [],
      ...(history ? { history: parse(history) ?? history } : {}),
    },
    null,
    2
  );

// `lots` is null when the file has none that can be read. Damaged lots never block the import, and
// nor does a damaged target: `targetDropped` says that one was left out.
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
  if (!Array.isArray(scenarios) || !scenarios.every(isScenario)) {
    throw new Error('Plan scenarios are not valid.');
  }
  const { fields, dropped } = cleanLotFields(s);
  const { lots = {}, ...rest } = fields;
  const plan = cleanTargetField(rest);
  const checked = scenarios.map(cleanTargetField);
  const state = { ...plan.fields, schemaVersion: SCHEMA_VERSION };
  if (s.manualPrices !== undefined) state.manualPrices = cleanManualPrices(s.manualPrices);
  const { values } = cleanHistory(doc.history).history;
  return {
    state,
    scenarios: checked.map(c => c.fields),
    history: values.length > 0 ? { ...NO_HISTORY, values } : null,
    lots: Object.keys(lots).length > 0 ? lots : null,
    lotsDropped: dropped,
    targetDropped: plan.damaged || checked.some(c => c.damaged),
  };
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
