// The target: the weights I chose, which stay until I change them. Pure functions.
//
// A target is { weights, source, templateId, setOn, lookback, asked }. `weights` are fractions
// keyed by ticker or CASH, and `null` is a box not filled in yet. `funds` is the ticker list.
// Sums are made in whole hundredths of a percent, so that three equal thirds add up exactly.
import { CASH } from './finance';

const WHOLE = 10000; // 100%, in hundredths of a percent
const units = weight => Math.round((weight ?? 0) * WHOLE);
const fundsOnce = funds => [...new Set(funds)].filter(t => t !== CASH);
const filled = weight => weight !== null && weight !== undefined;

/** Whether any weight is filled in. */
export const isSet = target => Object.values(target?.weights ?? {}).some(filled);

/**
 * Whether the weights can be used: every fund has one, and with cash they total 100%.
 * `over` is in hundredths of a percent, negative when short. Cash with no weight is 0.
 */
export function totalOf(target, funds) {
  const weights = target?.weights ?? {};
  const list = fundsOnce(funds);
  const missing = list.filter(t => !filled(weights[t]));
  const over = [...list, CASH].reduce((sum, t) => sum + units(weights[t]), 0) - WHOLE;
  const gap = `${(Math.abs(over) / 100).toFixed(2)}%`;
  const text = over === 0 ? '100.00% ✓' : over < 0 ? `${gap} left to assign` : `${gap} too much`;
  return { complete: missing.length === 0 && over === 0, missing, over, text };
}

// What a box holds, as a weight: `null` when empty, `undefined` when it can't be used.
function weightOf(percent) {
  if (String(percent).trim() === '') return null;
  const n = Number(percent);
  const hundredths = Math.round(n * 100);
  const usable = n >= 0 && n <= 100 && Math.abs(n * 100 - hundredths) < 1e-6;
  return usable ? hundredths / WHOLE : undefined;
}

/**
 * The target with one weight typed as a percent, which makes the weights my own. The same target
 * when nothing changes, or when the value is not a percent with at most two decimals.
 */
export function setWeight(target, ticker, percent) {
  const weight = weightOf(percent);
  if (weight === undefined || weight === (target?.weights?.[ticker] ?? null)) return target;
  return {
    asked: false,
    ...target,
    weights: { ...target?.weights, [ticker]: weight },
    source: 'own',
    templateId: null,
    setOn: null,
    lookback: null,
  };
}

/**
 * The target after the ticker list changes: a removed fund loses its weight and a new one has
 * none yet. A target with nothing filled in is left as it is.
 */
export function withFunds(target, funds) {
  if (!isSet(target)) return target;
  const { [CASH]: cash, ...held } = target.weights;
  const list = fundsOnce(funds);
  const same = list.length === Object.keys(held).length && list.every(t => Object.hasOwn(held, t));
  if (same) return target;
  const weights = Object.fromEntries(list.map(t => [t, held[t] ?? null]));
  if (cash !== undefined) weights[CASH] = cash;
  return { ...target, weights, source: 'own', templateId: null, setOn: null, lookback: null };
}

/** A target with a template's weights, taken on `day` (YYYY-MM-DD). */
export const fromTemplate = (template, day) => ({
  weights: { ...template.allocations },
  source: 'template',
  templateId: template.id,
  setOn: day,
  lookback: null,
  asked: false,
});

/** Only the entries above 0: a fund at 0% plays no part in a projection. */
export const weighted = weights =>
  Object.fromEntries(Object.entries(weights).filter(([, weight]) => weight > 0));
