import ErrorBoundary from './components/ErrorBoundary';
import { proxyReturns, rollingForPlan } from './utils/longRun';
import Tooltip from './components/Tooltip';
import AccountBalances, { ExcludesNote } from './components/AccountBalances';
import DamageNotice from './components/DamageNotice';
import ExampleNotice, { keepButtonId } from './components/ExampleNotice';
import JumpWarning from './components/JumpWarning';
import PriceDate from './components/PriceDate';
import ValueHistory from './components/ValueHistory';
import PurchaseLots from './components/PurchaseLots';

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = e => setMatches(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
import { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  ACCOUNT_TYPES,
  EXAMPLE_BALANCES,
  accountBalances,
  isExample,
  leftoverExamples,
  valueJump,
  CASH,
  LOOKBACK_OPTIONS,
  fetchQuote,
  fetchMonthlyHistory,
  computeOverlap,
  annualizedVol,
  ercWeights,
  taxLocationWaterfall,
  generateTrades,
  accountChanges,
  holdingsValue,
  valueByTicker,
  heldTickers,
  unpricedHoldings,
  alignCloses,
  correlationMatrix,
  riskContribution,
  simulatePerformance,
  fmt,
} from './utils/finance';
import {
  drawdownPath,
  monteCarloWithWithdrawals,
  requiredMinimumDistribution,
  spendPlan,
} from './utils/withdrawal';
import { buildPortfolioPath, flatCash } from './utils/portfolioPath';
import { parseHoldings } from './utils/pasteHoldings';
import { getTemplate } from './utils/portfolios';
import PortfoliosTab from './PortfoliosTab';
import LearnTab from './LearnTab';
import { dueModules } from './utils/learning';
import { NO_RATES } from './utils/harvest';
import PlanTools from './components/PlanTools';
import { whyIncomplete } from './components/TargetEditor';
import {
  fromSuggestion,
  fromTemplate,
  isSet,
  roundSuggestion,
  setWeight,
  weighted,
  withFunds,
} from './utils/target';
import RetirementTab from './tabs/RetirementTab';
import TradesTab from './tabs/TradesTab';
import AnalysisTab from './tabs/AnalysisTab';
import HoldingsTab from './tabs/HoldingsTab';
import {
  loadSaved,
  dismissDamage,
  damagedFile,
  saveState,
  saveScenarios,
  saveHistory,
  onHistorySaved,
  exportPlan,
  importPlan,
  backupDue,
  getCachedQuote,
  cacheQuote,
} from './utils/storage';
import { addValue, clearValues, priceDate, removeValue, valueOn } from './utils/history';
import { C } from './tokens';

const DEFAULT_TICKERS = ['SPY', 'TLT', 'GLD', 'VNQ', 'EEM'];

const DEFAULT_RETIREMENT = {
  monthlySpend: 4000,
  inflationRate: 0.03,
  horizonYears: 30,
  socialSecurityMonthly: 0,
  pensionMonthly: 0,
  cashBufferMonths: 12,
  guardrail: 'none',
  driftMode: 'historical',
  sequenceStrategy: 'taxable-first',
  rothConversionAnnual: 0,
  expectedReturn: null,
  birthYear: 1960,
  socialSecurityStartAge: 67,
  pensionStartAge: 65,
};

// A target with nothing filled in is no target: equal risk is then worked out on each run.
const orNone = target => (isSet(target) ? target : undefined);
// The weights to use for `list`, or null when none is filled in.
const chosenFor = (target, list) =>
  isSet(target)
    ? Object.fromEntries(
        [...list, ...(target.weights[CASH] > 0 ? [CASH] : [])].map(t => [t, target.weights[t] ?? 0])
      )
    : null;

const saveFile = (name, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

const amounts = balances =>
  Object.fromEntries(Object.entries(balances).map(([a, b]) => [a, b.balance]));
// Shares and cash above 0 only, so an emptied box is the same as one never filled.
const entered = holdings =>
  Object.entries(holdings).flatMap(([a, held]) =>
    Object.entries(held ?? {})
      .filter(([, n]) => n > 0)
      .map(([t, n]) => [a, t, n])
      .sort()
  );
// What a plan says is owned, to tell whether two plans say the same.
const ownedIn = plan => {
  const values = accountBalances(plan.currentHoldings, plan.accounts);
  const typed = ACCOUNT_TYPES.map(a => (values[a].source === 'shares' ? null : values[a].balance));
  return JSON.stringify([entered(plan.currentHoldings).sort(), typed]);
};
// A saved plan needs the one-time notice about balances only if it already holds shares or cash.
const noticePrefs = plan => ({
  sharesNoticeSeen: entered(plan?.currentHoldings ?? {}).length === 0,
  ...plan?.prefs,
});
// Balances to ask about: the saved list, or worked out if the plan or scenario was never checked.
const questionsIn = plan => plan.examplesToCheck ?? leftoverExamples(plan.accounts);
const sum = byAccount => Object.values(byAccount).reduce((a, b) => a + b, 0);

// The holdings with each cell ({ account, ticker, was, now }) set to its `was` or `now`.
const withCells = (holdings, cells, key) =>
  cells.reduce(
    (h, c) => ({ ...h, [c.account]: { ...h[c.account], [c.ticker]: c[key] } }),
    holdings
  );
const localDay = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

// Typed prices above 0, for tickers whose own quote is stale.
const activeOverrides = (typed, stale) =>
  Object.fromEntries(Object.entries(typed).filter(([t, price]) => price > 0 && stale[t]));

// ─── FORMATTING HELPERS ───────────────────────────────────────────────────────

// ─── MINI BAR CHART ───────────────────────────────────────────────────────────

export default function App() {
  // ── Saved data, read before the first render: the app saves its state as soon as it opens, so
  // starting from defaults and loading afterwards would save the defaults over it.
  const [{ state: saved, scenarios: savedScenarios, history: savedHistory, damage: savedDamage }] =
    useState(loadSaved);
  const [damage, setDamage] = useState(savedDamage);

  // ── Config state
  const [tickers, setTickers] = useState(saved.tickers ?? DEFAULT_TICKERS);
  const [tickerInput, setTickerInput] = useState(tickers.join(', '));
  const [lookback, setLookback] = useState(saved.lookback ?? '1y');
  const [threshold, setThreshold] = useState(saved.threshold ?? 0.05);

  // ── Typed balances, used only for accounts with no shares or cash (see accountBalances)
  const [accounts, setAccounts] = useState(saved.accounts ?? EXAMPLE_BALANCES);
  // Accounts whose typed balance may be a leftover example, until the user answers
  const [examplesToCheck, setExamplesToCheck] = useState(() => questionsIn(saved));
  const loadedScenario = useRef(null); // timestamp of the scenario on screen, to save answers in

  // ── Current holdings: { "Taxable": { SPY: shares } }
  const [currentHoldings, setCurrentHoldings] = useState(
    () => saved.currentHoldings ?? Object.fromEntries(ACCOUNT_TYPES.map(a => [a, {}]))
  );

  // ── The weights I chose (see utils/target.js). Undefined until a plan has them.
  const [target, setTarget] = useState(saved.target ?? undefined);

  // What loading a template replaced. Undo lasts until my next change to the target, which makes
  // a new target object.
  const [replaced, setReplaced] = useState(null);
  const applied = replaced && target === replaced.goal ? replaced : null;
  const undoTemplate = () => {
    setTickers(applied.tickers);
    setTickerInput(applied.tickers.join(', '));
    setTarget(applied.target);
    setReplaced(null);
  };
  const changeWeight = (ticker, percent) => setTarget(t => orNone(setWeight(t, ticker, percent)));
  const changeTickers = change => {
    const list = typeof change === 'function' ? change(tickers) : change;
    setTickers(list);
    setTarget(t => orNone(withFunds(t, list)));
  };

  // ── What was paid for shares in the taxable account (see utils/lots.js)
  const [lots, setLots] = useState(saved.lots ?? {});
  const [sellFirst, setSellFirst] = useState(saved.sellFirst ?? 'oldest');
  const [taxRates, setTaxRates] = useState(saved.taxRates ?? NO_RATES);
  // True while an imported plan without lots leaves it open whether these belong to its holdings.
  const [lotsToCheck, setLotsToCheck] = useState(saved.lotsToCheck ?? false);
  const [lotsPaste, setLotsPaste] = useState(null); // the last paste: { before, after, ... }, for Undo
  const updateLots = next => {
    setLots(next);
    if (Object.keys(next).length === 0) setLotsToCheck(false);
  };

  // ── Analysis results
  const [analysisState, setAnalysisState] = useState('idle'); // idle | loading | done | error
  const [errorMsg, setErrorMsg] = useState('');
  const [failedTicker, setFailedTicker] = useState('');
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [lastFetch, setLastFetch] = useState(null);
  const [prices, setPrices] = useState({});
  const [vols, setVols] = useState({});
  const [targetWeights, setTargetWeights] = useState({});
  const [targetAllocation, setTargetAllocation] = useState({});
  const [trades, setTrades] = useState([]);
  // Each account before and after `trades`, as it was when they were worked out.
  const [changes, setChanges] = useState([]);
  // Shares in the taxable account at that time, which the lots sold are compared with.
  const [soldFrom, setSoldFrom] = useState({});
  // And the prices it used, by hand ones included.
  const [soldAt, setSoldAt] = useState({});
  const [corrMatrix, setCorrMatrix] = useState({});
  const [riskContrib, setRiskContrib] = useState({});
  const [perfData, setPerfData] = useState({ dates: [], rebalanced: [], buyAndHold: [] });
  const [lastRunSignature, setLastRunSignature] = useState('');

  // ── UI tabs
  const [tab, setTab] = useState('holdings'); // holdings | analysis | trades | retirement | portfolios | learn
  const [selectedTemplateId, setSelectedTemplateId] = useState(saved.selectedTemplateId ?? null);
  const [extraTemplateIds, setExtraTemplateIds] = useState(saved.extraTemplateIds ?? []);
  const [comparisonMode, setComparisonMode] = useState(saved.comparisonMode ?? true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMobile = useMediaQuery('(max-width: 1023px)');
  const lookbackRef = useRef(null);
  const [tickerStatus, setTickerStatus] = useState({}); // { SPY: 'ok'|'error'|'pending' }
  // { SPY: { price, asOf } } from the ticker check, or null once checked with no price. Kept apart from `prices`: with prices but no
  // targets, the trade preview would suggest selling everything.
  const [loadedQuotes, setLoadedQuotes] = useState({});
  const [scenarioName, setScenarioName] = useState('');
  const [scenarios, setScenarios] = useState(savedScenarios);

  // ── Value on the dates the app was used (see utils/history.js)
  const [history, setHistory] = useState(savedHistory);
  useEffect(() => {
    saveHistory(history);
  }, [history]);
  useEffect(() => onHistorySaved(setHistory), []);
  // An imported plan's history, while the user chooses between it and this browser's. Never saved.
  const [fileHistory, setFileHistory] = useState(null);
  const pauseSaving = () => {
    setHistory(h => ({ ...h, paused: true }));
    setFileHistory(h => h && { ...h, paused: true });
  };

  // ── Display prefs, backup tracking, stale-price handling
  const [prefs, setPrefs] = useState({
    fontScale: 1,
    highContrast: false,
    ...noticePrefs(saved),
  });
  const [learning, setLearning] = useState(saved.learning ?? { rubricChoice: null, modules: {} });
  const [lastBackupAt, setLastBackupAt] = useState(saved.lastBackupAt ?? null);
  const [staleQuotes, setStaleQuotes] = useState({}); // { SPY: cachedAtMs }
  const [priceOverrides, setPriceOverrides] = useState({}); // { SPY: number }
  // Typed for holdings with no other price, and saved: { XYZ: { price, enteredAt } }
  const [manualPrices, setManualPrices] = useState(saved.manualPrices ?? {});
  // The last edit that made an account's value jump: { cells, pasted, accounts, typed }
  const [jump, setJump] = useState(null);

  // ── Retirement state
  const [retirement, setRetirement] = useState({ ...DEFAULT_RETIREMENT, ...saved.retirement });
  const [retirementResults, setRetirementResults] = useState(null);
  const [retirementCalculating, setRetirementCalculating] = useState(false);

  // ── Persist on change
  useEffect(() => {
    saveState({
      tickers,
      target,
      lookback,
      threshold,
      accounts,
      examplesToCheck,
      currentHoldings,
      manualPrices,
      lots,
      sellFirst,
      taxRates,
      lotsToCheck,
      retirement,
      selectedTemplateId,
      extraTemplateIds,
      comparisonMode,
      prefs,
      lastBackupAt,
      learning,
    });
  }, [
    tickers,
    target,
    lookback,
    threshold,
    accounts,
    examplesToCheck,
    currentHoldings,
    manualPrices,
    lots,
    sellFirst,
    taxRates,
    lotsToCheck,
    retirement,
    selectedTemplateId,
    extraTemplateIds,
    comparisonMode,
    prefs,
    lastBackupAt,
    learning,
  ]);

  // Which accounts use a typed balance, and how much; needs no prices to know.
  const sources = Object.values(accountBalances(currentHoldings, accounts));
  const typedInUse = JSON.stringify(
    sources.map(b => (b.source === 'shares' ? b.source : b.balance))
  );
  const hasMoney = sources.some(b => b.source !== 'empty');
  const incomplete = whyIncomplete(target, tickers);
  const canRun = tickers.length > 0 && hasMoney && !incomplete;
  const runOff = incomplete && `Run Analysis is off: ${incomplete}`;
  // Only inputs that feed Run Analysis; retirement inputs are applied by Calculate.
  const signatureWith = useCallback(
    (overrides, list = tickers, goal = target) =>
      JSON.stringify({
        tickers: list,
        target: chosenFor(goal, list),
        lookback,
        threshold,
        typedInUse,
        held: entered(currentHoldings),
        overrides: Object.entries(overrides).sort(),
      }),
    [tickers, target, lookback, threshold, typedInUse, currentHoldings]
  );
  // ── Suggested equal-risk weights, shown beside mine until accepted. A suggestion is tagged with
  // what it was worked out from, so one for other funds, cash or period is never shown.
  const [suggestion, setSuggestion] = useState(null);
  const funds = [...new Set(tickers)].filter(t => t !== CASH);
  const cashTarget = target?.weights[CASH] ?? 0;
  const suggestionKey = JSON.stringify([funds, lookback, cashTarget]);
  const shownSuggestion = suggestion?.key === suggestionKey ? suggestion : null;
  const suggestWeights = async () => {
    const answer = found => setSuggestion({ key: suggestionKey, ...found });
    answer({});
    const settled = await Promise.allSettled(funds.map(t => fetchQuote(t, lookback)));
    const quotes = settled.map((r, i) => r.value ?? getCachedQuote(funds[i], lookback));
    const without = funds.filter((_, i) => !quotes[i]);
    if (without.length > 0) {
      const have = without.length > 1 ? 'have' : 'has';
      return answer({
        problem: `No suggestion: ${without.join(', ')} ${have} no price history.`,
      });
    }
    try {
      const vols = Object.fromEntries(quotes.map(q => [q.ticker, annualizedVol(q.closes)]));
      const corr = correlationMatrix(alignCloses(quotes));
      answer({ weights: roundSuggestion(ercWeights(vols, corr), cashTarget) });
    } catch (e) {
      answer({ problem: `No suggestion: ${e.message}.` });
    }
  };
  const suggesting = {
    shown: shownSuggestion,
    ask: suggestWeights,
    accept: () => {
      setTarget(t => fromSuggestion(t, shownSuggestion.weights, lookback, localDay()));
      setSuggestion(null);
    },
    cancel: () => setSuggestion(null),
  };

  // A typed price counts only while its box is on screen, which is while the quote is stale.
  const overrides = activeOverrides(priceOverrides, staleQuotes);

  // Listed tickers, then anything else still held (a template may have dropped it from the list).
  const pricedKey = [...new Set([...tickers, ...heldTickers(currentHoldings)])].join(',');
  // Also what was held at the last saved values: a sale since then is split using its price now.
  const heldBefore = history.values
    .slice(-2)
    .flatMap(v => Object.keys(v.held).filter(t => v.held[t][0] > 0));
  const lookupKey = [...new Set([...pricedKey.split(','), ...heldBefore])]
    .filter(Boolean)
    .join(',');

  // ── Debounced ticker validation
  useEffect(() => {
    const keepQuote = (t, quote) => {
      setLoadedQuotes(q => ({
        ...q,
        [t]: quote ? { price: quote.latestPrice, asOf: quote.asOf } : (q[t] ?? null),
      }));
    };
    const timer = setTimeout(async () => {
      const checks = lookupKey
        .split(',')
        .filter(Boolean)
        .map(async t => {
          setTickerStatus(s => ({ ...s, [t]: 'pending' }));
          try {
            keepQuote(t, await fetchQuote(t, lookback));
            setTickerStatus(s => ({ ...s, [t]: 'ok' }));
          } catch {
            keepQuote(t, getCachedQuote(t, lookback)); // last good quote, as Run Analysis uses
            setTickerStatus(s => ({ ...s, [t]: 'error' }));
          }
        });
      await Promise.all(checks);
    }, 500);
    return () => clearTimeout(timer);
  }, [lookupKey, lookback]);

  // ── Retry countdown
  useEffect(() => {
    if (retryCountdown <= 0) return;
    const t = setInterval(() => setRetryCountdown(c => c - 1), 1000);
    return () => clearInterval(t);
  }, [retryCountdown]);

  // Prices for everything on screen: typed override, analysis, loaded, then typed by hand.
  const displayPrices = {};
  const pricedTickers = pricedKey.split(',').filter(Boolean);
  for (const t of pricedTickers) {
    const price = overrides[t] ?? (prices[t] || loadedQuotes[t]?.price);
    if (price) displayPrices[t] = price;
  }
  const pricesLoading = unpricedHoldings(currentHoldings, displayPrices).some(
    t => !(t in loadedQuotes)
  );
  const needsPrice = pricedTickers.filter(t => loadedQuotes[t] === null && !displayPrices[t]);
  const manualInUse = Object.fromEntries(
    heldTickers(currentHoldings)
      .filter(t => needsPrice.includes(t) && manualPrices[t])
      .map(t => [t, manualPrices[t].price])
  );
  Object.assign(displayPrices, manualInUse);
  const noPrice = unpricedHoldings(currentHoldings, displayPrices);
  const isStale =
    analysisState === 'done' &&
    lastRunSignature !== signatureWith({ ...manualInUse, ...overrides });

  // ── What each account is worth. Everything below and every tab uses these, not the typed figures.
  const balances = accountBalances(currentHoldings, accounts, displayPrices);
  const accountValues = amounts(balances);
  const totalValue = sum(accountValues);
  const currentValueByTicker = valueByTicker(currentHoldings, displayPrices);
  // Kept with each projection, to tell when what is on screen no longer matches it.
  const retirementInputs = JSON.stringify({ retirement, accountValues });
  // Typed or example money in the total, which is in no holding the app knows. Never both kinds.
  const uninvestedAccounts = Object.values(balances).filter(b =>
    ['typed', 'example'].includes(b.source)
  );
  const uninvested =
    uninvestedAccounts.length > 0
      ? {
          source: uninvestedAccounts[0].source,
          amount: uninvestedAccounts.reduce((total, b) => total + b.balance, 0),
        }
      : null;
  // Only balances in use: shares or cash hide a typed one.
  const exampleQuestions = examplesToCheck.filter(a => balances[a].source === 'typed');
  // ── Save the total for the latest price date, a moment after it settles
  const quoteDate = priceDate(heldTickers(currentHoldings), pricedTickers, loadedQuotes);
  const lookups = lookupKey.split(',').filter(Boolean);
  const notSaving = [
    ['paused', history.paused || fileHistory !== null],
    ['loading', lookups.some(t => !(t in loadedQuotes))],
    ['unpriced', noPrice.length > 0],
    ['example', uninvested?.source === 'example'],
    ['question', exampleQuestions.length > 0],
    ['empty', !(totalValue > 0)],
  ].find(([, applies]) => applies)?.[0];
  const valueNow = notSaving
    ? null
    : valueOn(quoteDate, {
        currentHoldings,
        balances,
        prices: {
          ...Object.fromEntries(lookups.map(t => [t, loadedQuotes[t]?.price])),
          ...displayPrices,
        },
        previous: history.values.filter(v => v.date < quoteDate).at(-1),
      });
  const valueKey = JSON.stringify(valueNow);
  useEffect(() => {
    const value = JSON.parse(valueKey);
    if (!value) return;
    const timer = setTimeout(() => setHistory(h => addValue(h, value)), 1000);
    return () => clearTimeout(timer);
  }, [valueKey]);

  // Plans saved before balances came from shares can hold a typed figure that says otherwise.
  const showSharesNotice =
    !prefs.sharesNoticeSeen &&
    !pricesLoading &&
    ACCOUNT_TYPES.some(
      a =>
        balances[a].source === 'shares' && Math.abs((accounts[a] ?? 0) - balances[a].balance) >= 1
    );

  // ── Trade preview without re-running analysis: last targets, today's balances
  const previewPrices = { ...prices, ...displayPrices };
  const estimatedTrades = generateTrades(
    currentHoldings,
    taxLocationWaterfall(targetWeights, previewPrices, accountValues, totalValue),
    previewPrices,
    totalValue,
    threshold
  );
  const totalCash = sum(ACCOUNT_TYPES.map(a => holdingsValue(currentHoldings[a]).cash));

  // ── Run analysis
  // `list` and `showTab` let a template run on its own tickers without waiting for a render.
  const runAnalysis = useCallback(
    async ({ list = tickers, showTab = 'analysis', goal = target } = {}) => {
      if (whyIncomplete(goal, list)) return setTab('analysis'); // the card says what is missing
      setAnalysisState('loading');
      setErrorMsg('');
      setFailedTicker('');
      try {
        // Other held tickers are priced so they can be valued and sold, but get no target, and a
        // missing price for one does not stop the analysis.
        const others = heldTickers(currentHoldings).filter(t => !list.includes(t));
        const wanted = [...list, ...others];
        const settled = await Promise.allSettled(wanted.map(t => fetchQuote(t, lookback)));
        const stale = {};
        settled.forEach((r, i) => {
          const t = wanted[i];
          if (r.status === 'fulfilled') return cacheQuote(r.value, lookback);
          const cached = getCachedQuote(t, lookback);
          if (cached) {
            settled[i] = { status: 'fulfilled', value: cached };
            stale[t] = cached.at;
          }
        });
        const bad = list.filter((_, i) => settled[i].status === 'rejected');
        if (bad.length > 0) {
          setFailedTicker(bad[0]);
          const [have, they, them] =
            bad.length > 1 ? ['have', 'they', 'them'] : ['has', 'it', 'it'];
          const names = bad.join(', ');
          const kept = heldTickers(currentHoldings).some(t => bad.includes(t));
          throw new Error(
            `Could not fetch data for ${names}. ${names} ${have} no price history, so ${they} ` +
              `can't have a target. Remove ${them} from your list to continue.` +
              (kept ? ' Your shares stay, under Also held here.' : '')
          );
        }
        const results = settled.filter(s => s.status === 'fulfilled').map(s => s.value);

        const usedOverrides = activeOverrides(priceOverrides, stale);
        const newPrices = {};
        const newVols = {};
        for (const r of results) {
          newPrices[r.ticker] = usedOverrides[r.ticker] ?? r.latestPrice;
          if (!list.includes(r.ticker)) continue;
          newVols[r.ticker] = annualizedVol(r.closes);
        }
        // An unlisted holding whose fetch just failed keeps the price already on screen.
        for (const t of others) {
          if (!newPrices[t] && loadedQuotes[t]) newPrices[t] = loadedQuotes[t].price;
        }

        // Then a price typed by hand. Kept out of `prices`, so a real one replaces it at once.
        const usedManual = Object.fromEntries(
          others.filter(t => !newPrices[t] && manualPrices[t]).map(t => [t, manualPrices[t].price])
        );
        const runPrices = { ...newPrices, ...usedManual };

        // Balances from the prices just fetched, not from what was on screen.
        const runBalances = accountBalances(currentHoldings, accounts, runPrices);
        const values = amounts(runBalances);
        const total = sum(values);
        if (!(total > 0)) {
          throw new Error('Nothing you hold has a price, so your accounts are worth $0 here.');
        }

        const newCloses = alignCloses(results.filter(r => list.includes(r.ticker)));
        const corr = correlationMatrix(newCloses);
        const weights = chosenFor(goal, list) ?? ercWeights(newVols, corr);
        const allocation = taxLocationWaterfall(weights, runPrices, values, total);
        const newTrades = generateTrades(currentHoldings, allocation, runPrices, total, threshold);

        // Phase 3: correlation, risk contribution, performance simulation
        const rc = riskContribution(weights, newVols, corr);
        const perf = simulatePerformance(newCloses, weights, threshold);

        setStaleQuotes(stale);
        setPriceOverrides(usedOverrides);
        setPrices(newPrices);
        setVols(newVols);
        setTargetWeights(weights);
        setTargetAllocation(allocation);
        setTrades(newTrades);
        setChanges(accountChanges(currentHoldings, runBalances, runPrices, newTrades));
        setSoldFrom(currentHoldings.Taxable ?? {});
        setSoldAt(runPrices);
        setRetirementResults(null); // projected from the previous targets
        setCorrMatrix(corr);
        setRiskContrib(rc);
        setPerfData(perf);
        setAnalysisState('done');
        setLastFetch(new Date().toISOString());
        setLastRunSignature(signatureWith({ ...usedManual, ...usedOverrides }, list, goal));
        setTab(showTab);
      } catch (e) {
        setErrorMsg(e.message ?? String(e));
        setAnalysisState('error');
        setTab('analysis'); // the only tab that shows the message and suggested tickers
      }
    },
    [
      tickers,
      target,
      lookback,
      accounts,
      currentHoldings,
      loadedQuotes,
      manualPrices,
      threshold,
      signatureWith,
      priceOverrides,
    ]
  );

  // ── Calculate Retirement
  const calculateRetirement = useCallback(async () => {
    if (analysisState !== 'done') return;
    setRetirementCalculating(true);
    setRetirementResults(null);

    try {
      if (!(totalValue > 0)) {
        throw new Error('Your accounts are worth $0, so there is nothing to project.');
      }
      // Only what the target holds: a fund at 0% can't shorten the history, and cash has none.
      const held = weighted(targetWeights);
      const funds = Object.keys(held).filter(t => t !== CASH);
      const monthlyData = await Promise.allSettled(funds.map(t => fetchMonthlyHistory(t)));
      const histories = {};
      for (let i = 0; i < funds.length; i++) {
        if (monthlyData[i].status === 'fulfilled') {
          histories[funds[i]] = monthlyData[i].value;
        }
      }

      // Compute overlap
      const { aligned, effectiveYears, limitedBy } =
        funds.length > 0 ? computeOverlap(histories) : flatCash(retirement.horizonYears * 12);
      if (Object.keys(aligned).length === 0) {
        throw new Error('No overlapping price history across tickers');
      }

      // Build monthly portfolio values using target weights and aligned prices
      const tickersWithData = Object.keys(aligned);
      const portfolioValues = buildPortfolioPath(aligned, held, totalValue);

      // Apply income floor (SS/pension)
      const { netMonthlySpend, bridgeYears, laterIncome, currentAge } = spendPlan(
        retirement,
        new Date().getFullYear()
      );

      // Rolling SWR/PWR
      // Prefer the 1928-2025 index-proxy history when every holding has one.
      const rolling = rollingForPlan(held, portfolioValues, totalValue, {
        horizonYears: retirement.horizonYears,
        inflationRate: retirement.inflationRate,
        netMonthlySpend,
        laterIncome,
      });

      // RMD for each traditional account (exclude Roth IRA)
      const RMD_ACCOUNT_TYPES = ['Traditional IRA / 401k'];
      const rmdTable = {};
      for (const acct of RMD_ACCOUNT_TYPES) {
        if (accountValues[acct] != null) {
          rmdTable[acct] = {};
          for (let age = 73; age <= 90; age++) {
            rmdTable[acct][age] = requiredMinimumDistribution(age, accountValues[acct], {
              birthYear: retirement.birthYear,
            });
          }
        }
      }

      // Monte Carlo with withdrawals (dollars, with guardrails)
      const allCloses = {};
      for (const t of tickersWithData) {
        allCloses[t] = aligned[t];
      }
      // Resample whole historical years (1928+) when every holding has a proxy series;
      // otherwise fall back to Gaussian shocks.
      const proxies = Object.fromEntries(Object.keys(held).map(t => [t, proxyReturns(t)]));
      const useBootstrap = Object.values(proxies).every(Boolean);
      const bootstrap = useBootstrap
        ? Object.fromEntries(Object.entries(proxies).map(([t, rows]) => [t, rows.map(x => x.r)]))
        : null;
      // Same seed for every run, so static vs guardrail differ only by the spending rule.
      const runMc = guardrail =>
        monteCarloWithWithdrawals(allCloses, held, vols, corrMatrix, {
          simulations: 200,
          steps: retirement.horizonYears * 12,
          monthlySpend: netMonthlySpend,
          laterIncome,
          inflationRate: retirement.inflationRate,
          driftMode: retirement.driftMode,
          bootstrap,
          seed: 42,
          startingValue: totalValue,
          guardrail,
          age: currentAge,
        });
      const summarize = r => ({
        successRate: r.successRate,
        median: r.stats.median,
        p10: r.stats.p10,
      });
      const mc = runMc(retirement.guardrail);
      const guardrailComparison =
        retirement.guardrail === 'none'
          ? null
          : {
              policy: retirement.guardrail,
              static: summarize(runMc('none')),
              guardrail: summarize(mc),
            };

      // Drawdown path with cash buffer and guardrails
      const bufferDrawdown = drawdownPath(portfolioValues, netMonthlySpend, {
        inflationRate: retirement.inflationRate,
        cashBufferMonths: retirement.cashBufferMonths,
        guardrail: retirement.guardrail,
        startingValue: totalValue,
        age: currentAge,
        laterIncome,
      });

      setRetirementResults({
        ...rolling,
        inputs: retirementInputs,
        effectiveYears: effectiveYears ?? rolling.effectiveYears,
        limitedBy,
        bridgeYears,
        netMonthlySpend,
        bands: mc.bands,
        rmdTable,
        mcStats: mc.stats,
        guardrailComparison,
        mcMethod: useBootstrap ? 'bootstrap' : 'gaussian',
        cashEarnsNothing: held[CASH] > 0 && rolling.basis !== 'long-run',
        bufferStatus: {
          months: retirement.cashBufferMonths,
          remainingMonths:
            bufferDrawdown.bufferBalance != null && netMonthlySpend > 0
              ? Math.max(0, bufferDrawdown.bufferBalance / netMonthlySpend)
              : 0,
        },
      });
    } catch (e) {
      console.error('Retirement calculation failed:', e);
      setRetirementResults({ error: e.message });
    } finally {
      setRetirementCalculating(false);
    }
  }, [
    analysisState,
    targetWeights,
    vols,
    corrMatrix,
    accountValues,
    totalValue,
    retirement,
    retirementInputs,
  ]);

  // ── Load a portfolio template: replace tickers and re-run the analysis on them
  const loadTemplate = id => {
    const template = getTemplate(id);
    if (!template) return;
    const next = Object.keys(template.allocations);
    const goal = fromTemplate(template, localDay());
    // Loading the same template again keeps what was there before it.
    const before = applied?.goal.templateId === id ? applied : { tickers, target };
    setReplaced({ tickers: before.tickers, target: before.target, goal, name: template.name });
    setTickers(next);
    setTickerInput(next.join(', '));
    setTarget(goal);
    if (hasMoney) runAnalysis({ list: next, showTab: 'portfolios', goal });
  };

  // ── UI helpers
  const updateAccount = (name, val) => {
    // Editing one example figure leaves all three behind, so the others cannot pass as typed.
    setAccounts(prev => ({
      ...(isExample(prev) ? Object.fromEntries(ACCOUNT_TYPES.map(a => [a, 0])) : prev),
      [name]: parseFloat(val) || 0,
    }));
    setExamplesToCheck(list => list.filter(a => a !== name));
  };

  const updateHolding = (acct, ticker, val) => {
    setCurrentHoldings(prev => ({
      ...prev,
      [acct]: { ...prev[acct], [ticker]: parseFloat(val) || 0 },
    }));
  };

  const updateManualPrice = (ticker, price) =>
    setManualPrices(({ [ticker]: _old, ...rest }) =>
      price > 0 ? { ...rest, [ticker]: { price, enteredAt: localDay() } } : rest
    );

  // Called when a share or cash box is left, or after a paste, with the cells it changed.
  const reviewEdit = (edited, pasted = false) => {
    const cells = edited.filter(c => c.was !== c.now);
    if (cells.length === 0) return;
    const valuesWith = key =>
      accountBalances(withCells(currentHoldings, cells, key), {}, displayPrices);
    const before = valuesWith('was');
    const after = valuesWith('now');
    const jumped = [...new Set(cells.map(c => c.account))].filter(
      a =>
        cells.some(c => c.account === a && c.was > 0) &&
        ![...before[a].missing, ...after[a].missing].some(t => !(t in loadedQuotes)) &&
        valueJump(before[a].balance, after[a].balance)
    );
    // Without this an emptied account would fall back to a balance typed long ago.
    const emptied = jumped.filter(a => after[a].source === 'empty');
    emptied.forEach(a => updateAccount(a, 0));

    const again = jump?.cells.find(
      j => j.account === cells[0].account && j.ticker === cells[0].ticker
    );
    const putBack = !pasted && again?.was === cells[0].now;
    if (jumped.length > 0 && !putBack) {
      setJump({
        cells,
        pasted,
        accounts: jumped.map(a => ({
          account: a,
          before: before[a].balance,
          after: after[a].balance,
        })),
        typed: emptied.length > 0 ? { accounts, examplesToCheck } : null,
      });
    } else if (again) setJump(null);
  };

  // Clears the warning, and returns focus to the box it was about.
  const closeJump = undo => {
    const { cells, pasted, typed } = jump;
    // Rendered first, so the box sees its restored value when it gets focus.
    flushSync(() => {
      if (undo) {
        setCurrentHoldings(h => withCells(h, cells, 'was'));
        if (typed) {
          setAccounts(typed.accounts);
          setExamplesToCheck(typed.examplesToCheck);
        }
      }
      setJump(null);
    });
    const [{ account, ticker }] = cells;
    const box = ticker === CASH ? `cash-${account}` : `holding-${account}-${ticker}`;
    const target = pasted ? null : document.getElementById(box);
    (target ?? document.getElementById(`tab-${tab}`))?.focus();
  };

  const applyTickerInput = () => {
    const parsed = tickerInput
      .split(/[,\s]+/)
      .map(t => t.trim().toUpperCase())
      .filter(Boolean);
    changeTickers(parsed);
  };

  // Applies what can be read and returns { rows, skipped } so the tab can say what happened.
  const handlePaste = e => {
    const pasted = parseHoldings(e.clipboardData.getData('text'));
    pasted.rows.forEach(r => updateHolding(r.account, r.ticker, r.shares));
    reviewEdit(
      pasted.rows.map(({ account, ticker, shares }) => ({
        account,
        ticker,
        was: currentHoldings[account]?.[ticker] ?? 0,
        now: shares,
      })),
      true
    );
    return pasted;
  };

  const exportTradesCSV = () => {
    const headers = ['Action', 'Ticker', 'Account', 'Shares', 'Amount', 'Drift'];
    const rows = trades.map(t => [
      t.action,
      t.ticker,
      t.account,
      t.shares,
      t.dollarAmount,
      t.drift,
    ]);
    navigator.clipboard.writeText([headers, ...rows].map(r => r.join(',')).join('\n'));
  };

  const exportState = () => {
    const state = {
      tickers,
      lookback,
      threshold,
      accounts,
      accountValues,
      currentHoldings,
      prices,
      vols,
      targetWeights,
      targetAllocation,
      trades,
    };
    navigator.clipboard.writeText(JSON.stringify(state, null, 2));
  };

  const currentState = () => ({
    tickers,
    target,
    lookback,
    threshold,
    accounts,
    examplesToCheck,
    currentHoldings,
    manualPrices,
    lots,
    sellFirst,
    taxRates,
    lotsToCheck,
    retirement,
    selectedTemplateId,
    extraTemplateIds,
    comparisonMode,
    prefs,
    learning,
  });

  const downloadPlan = () => {
    saveFile(
      `risk-parity-compass-plan-${new Date().toISOString().slice(0, 10)}.json`,
      exportPlan(currentState(), scenarios, history)
    );
    setLastBackupAt(Date.now());
  };

  const importPlanText = text => {
    const plan = importPlan(text); // throws on invalid input
    const { state, scenarios: imported, history: theirs } = plan;
    setJump(null); // its Undo was for the plan being replaced
    if (state.tickers) {
      setTickers(state.tickers);
      setTickerInput(state.tickers.join(', '));
    }
    setTarget(state.target ?? undefined); // a file without one is from an older plan
    if (state.lookback) setLookback(state.lookback);
    if (state.threshold) setThreshold(state.threshold);
    if (state.accounts) {
      setAccounts(state.accounts);
      setExamplesToCheck(questionsIn(state));
    }
    loadedScenario.current = null;
    if (state.currentHoldings) setCurrentHoldings(state.currentHoldings);
    // The holdings may be someone else's: never mix them into this browser's history.
    const mustChoose = theirs !== null && history.values.length > 0;
    setFileHistory(mustChoose ? theirs : null);
    setHistory(h => (theirs && !mustChoose ? theirs : { ...h, paused: true }));
    // The same goes for lots, which would give wrong gains for them.
    const askAboutLots = plan.lots === null && Object.keys(lots).length > 0;
    if (plan.lots) setLots(plan.lots);
    setLotsToCheck(askAboutLots || (plan.lots !== null && state.lotsToCheck === true));
    if (state.sellFirst) setSellFirst(state.sellFirst);
    if (state.taxRates) setTaxRates(state.taxRates);
    if (state.manualPrices) setManualPrices(state.manualPrices);
    if (state.retirement) setRetirement(r => ({ ...r, ...state.retirement }));
    setPrefs(p => ({ ...p, ...noticePrefs(state) }));
    if (state.learning) setLearning(state.learning);
    if (state.selectedTemplateId !== undefined) setSelectedTemplateId(state.selectedTemplateId);
    if (state.extraTemplateIds) setExtraTemplateIds(state.extraTemplateIds);
    if (state.comparisonMode !== undefined) setComparisonMode(state.comparisonMode);
    if (imported.length) persistScenarios(imported);
    const { lotsDropped, targetDropped } = plan;
    return { mustChoose, askAboutLots, lotsDropped, targetDropped };
  };

  const persistScenarios = ns => {
    setScenarios(ns);
    saveScenarios(ns);
  };

  const saveScenario = name => {
    persistScenarios([
      ...scenarios,
      {
        name,
        timestamp: Date.now(),
        tickers,
        target,
        lookback,
        threshold,
        accounts,
        examplesToCheck,
        currentHoldings,
      },
    ]);
    setScenarioName('');
  };

  const loadScenario = s => {
    setJump(null);
    const now = { currentHoldings, accounts };
    if (ownedIn({ ...now, ...s }) !== ownedIn(now)) pauseSaving();
    setTickers(s.tickers);
    setTickerInput(s.tickers.join(', '));
    setTarget(s.target ?? undefined);
    if (s.lookback) setLookback(s.lookback);
    if (s.threshold) setThreshold(s.threshold);
    if (s.accounts) {
      setAccounts(s.accounts);
      setExamplesToCheck(questionsIn(s));
    }
    loadedScenario.current = s.timestamp;
    if (s.currentHoldings) setCurrentHoldings(s.currentHoldings);
  };

  // Answers one question, in the plan and in the scenario it came from, which would ask again.
  const answerExample = (account, keep) => {
    const answered = plan => ({
      ...plan,
      accounts: keep ? plan.accounts : { ...plan.accounts, [account]: 0 },
      examplesToCheck: questionsIn(plan).filter(a => a !== account),
    });
    const next = answered({ accounts, examplesToCheck });
    const from = scenarios.find(s => s.timestamp === loadedScenario.current);
    // Rendered first, so focus can move to what is left.
    flushSync(() => {
      setAccounts(next.accounts);
      setExamplesToCheck(next.examplesToCheck);
      if (from && questionsIn(from).includes(account)) {
        persistScenarios(scenarios.map(s => (s === from ? answered(s) : s)));
      }
    });
    const left = exampleQuestions.filter(a => a !== account);
    const following = left[Math.min(exampleQuestions.indexOf(account), left.length - 1)];
    document.getElementById(following ? keepButtonId(following) : `tab-${tab}`)?.focus();
  };

  const deleteScenario = ts => {
    persistScenarios(scenarios.filter(s => s.timestamp !== ts));
  };

  // ─── STYLES ───────────────────────────────────────────────────────────────

  const S = {
    app: {
      minHeight: '100vh',
      background: C.background,
      color: C.onSurface,
      fontFamily: "'Inter', 'system-ui', sans-serif",
      fontSize: 16,
    },
    header: {
      borderBottom: '1px solid #1e293b',
      padding: '18px 28px',
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      background: C.surface,
    },
    logo: {
      width: 32,
      height: 32,
      borderRadius: 8,
      background: 'linear-gradient(135deg, #1d4ed8, #0891b2)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: 16,
      flexShrink: 0,
    },
    title: { fontSize: 18, fontWeight: 600, color: C.onSurfaceStrong, letterSpacing: '-0.01em' },
    subtitle: { fontSize: 13, color: C.onSurfaceMuted, marginTop: 1 },
    body: { display: 'flex', height: 'calc(100vh - 62px)' },
    sidebar: {
      width: 260,
      background: C.surface,
      borderRight: '1px solid #1e293b',
      padding: '20px 16px',
      overflowY: 'auto',
      flexShrink: 0,
    },
    main: { flex: 1, overflowY: 'auto', padding: '20px 24px' },
    label: {
      fontSize: 12,
      fontWeight: 600,
      color: C.onSurfaceMuted,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      marginBottom: 6,
      display: 'block',
    },
    input: {
      width: '100%',
      minHeight: 44,
      background: C.surfaceInput,
      border: '1px solid #1e293b',
      borderRadius: 6,
      color: C.onSurface,
      padding: '11px 12px',
      fontSize: 15,
      boxSizing: 'border-box',
    },
    section: { marginBottom: 22 },
    sectionTitle: {
      fontSize: 13,
      fontWeight: 700,
      color: C.onSurfaceMuted,
      textTransform: 'uppercase',
      letterSpacing: '0.08em',
      marginBottom: 12,
      paddingBottom: 6,
      borderBottom: '1px solid #1e293b',
    },
    btn: {
      width: '100%',
      minHeight: 44,
      padding: '12px 0',
      background: 'linear-gradient(135deg, #1d4ed8, #0891b2)',
      color: '#fff',
      border: 'none',
      borderRadius: 8,
      fontSize: 15,
      fontWeight: 600,
      cursor: 'pointer',
      letterSpacing: '0.02em',
    },
    btnDisabled: { opacity: 0.45, cursor: 'not-allowed', filter: 'grayscale(0.4)' },
    tabs: {
      display: 'flex',
      gap: 4,
      marginBottom: 20,
      borderBottom: '1px solid #1e293b',
      paddingBottom: 0,
    },
    tabBtn: active => ({
      minHeight: 44,
      padding: '12px 16px',
      background: 'none',
      border: 'none',
      borderBottom: active ? '2px solid #3b82f6' : '2px solid transparent',
      color: active ? C.onSurface : C.onSurfaceMuted,
      cursor: 'pointer',
      fontSize: 15,
      fontWeight: active ? 600 : 400,
      marginBottom: -1,
    }),
    card: {
      background: C.surface,
      border: '1px solid #1e293b',
      borderRadius: 10,
      padding: '16px 18px',
      marginBottom: 14,
    },
    cardTitle: {
      fontSize: 13,
      fontWeight: 700,
      color: C.onSurfaceMuted,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      marginBottom: 12,
    },
    pill: color => ({
      display: 'inline-block',
      padding: '4px 9px',
      borderRadius: 100,
      fontSize: 12,
      fontWeight: 600,
      background:
        color === 'buy' ? C.positiveSurface : color === 'sell' ? C.negativeSurface : C.border,
      color: color === 'buy' ? C.onPositive : color === 'sell' ? C.onNegative : C.onSurfaceMuted,
    }),
    grid2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
    metricVal: {
      fontSize: 24,
      fontWeight: 700,
      color: C.onSurfaceStrong,
      letterSpacing: '-0.02em',
    },
    metricLbl: { fontSize: 12, color: C.onSurfaceMuted, marginTop: 2 },
    warning: {
      background: C.warningSurface,
      border: '1px solid #92400e',
      borderRadius: 8,
      padding: '10px 14px',
      color: C.warning,
      fontSize: 13,
      marginBottom: 14,
    },
    error: {
      background: C.errorSurface,
      border: '1px solid #7f1d1d',
      borderRadius: 8,
      padding: '12px 16px',
      color: C.onNegative,
      fontSize: 14,
      marginBottom: 14,
    },
    tableWrap: { overflowX: 'auto' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
    th: {
      padding: '10px 12px',
      textAlign: 'left',
      fontSize: 12,
      color: C.onSurfaceMuted,
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      borderBottom: '1px solid #1e293b',
    },
    td: { padding: '12px 12px', borderBottom: '1px solid #0f172a', color: C.onSurfaceSecondary },
    staleBanner: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      flexWrap: 'wrap',
      background: C.warningSurface,
      border: '1px solid #92400e',
      borderRadius: 8,
      padding: '10px 14px',
      color: C.warning,
      fontSize: 14,
      marginBottom: 14,
    },
    mobileAction: {
      position: 'fixed',
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 30,
      padding: '10px 16px',
      background: C.surface,
      borderTop: '1px solid #1e293b',
    },
  };

  // ─── RENDER ───────────────────────────────────────────────────────────────

  return (
    <div
      style={{ ...S.app, zoom: prefs.fontScale }}
      className={prefs.highContrast ? 'sd-hc' : undefined}
    >
      <style>{`
        .sd-table th:first-child, .sd-table td:first-child { position: sticky; left: 0; background: #0d1424; z-index: 1; }
        button:focus-visible, a:focus-visible, [role="tab"]:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
        .sd-tooltip-trigger:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
        .sd-input:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
        .sd-holdings-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(140px, 45%), 1fr)); gap: 10px; }
        @media (max-width: 480px) {
          .sd-change tr { display: grid; grid-template-columns: 1fr 1fr; position: relative; }
          .sd-change th:first-child { grid-column: 1 / -1; border-bottom: none !important; padding-bottom: 0 !important; }
          .sd-change thead th:first-child { position: absolute; width: 1px; height: 1px; padding: 0 !important; overflow: hidden; clip-path: inset(50%); }
        }
        .sd-history .sd-cell-label { display: none; }
        @media (max-width: 800px) {
          .sd-history thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
          .sd-history tbody tr { display: grid; grid-template-columns: 1fr 1fr; }
          .sd-history tbody th { grid-column: 1 / -1; }
          .sd-history tbody th, .sd-history tbody td { text-align: left !important; }
          .sd-history tbody th, .sd-history tbody td:not(:last-child) { border-bottom: none !important; padding-bottom: 0 !important; }
          .sd-history tbody td:last-child { grid-column: 1 / -1; }
          .sd-history .sd-cell-label { display: block; }
        }
        @keyframes sd-fall { to { transform: translateY(110vh) rotate(720deg); opacity: 0; } }
        .sd-confetti { animation: sd-fall 1.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
        @media (max-width: 1023px) {
          .sd-sidebar { position: fixed; top: 68px; bottom: 0; left: 0; z-index: 40; width: 290px; transform: translateX(-100%); transition: transform .2s ease; box-shadow: 0 0 20px rgba(0,0,0,.4); }
          .sd-sidebar.open { transform: translateX(0); }
          .sd-backdrop { position: fixed; inset: 68px 0 0 0; background: rgba(0,0,0,.5); z-index: 39; }
        }
        @media (min-width: 1024px) { .sd-backdrop { display: none; } }
        /* ponytail: filter-based contrast; per-token palette if it falls short */
        .sd-hc { filter: contrast(1.3) brightness(1.1); }
        @media print {
          .sd-sidebar, .sd-backdrop, .sd-noprint, header, [role="tablist"], button, details { display: none !important; }
          .sd-hc { filter: none; }
          body, div, main, section { background: #fff !important; color: #000 !important; box-shadow: none !important; }
          main { padding: 0 !important; width: 100% !important; }
          div, main { height: auto !important; overflow: visible !important; }
          .sd-card, .sd-card * { border-color: #999 !important; }
          svg text { fill: #000 !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sd-confetti { animation: none; display: none; }
          .sd-sidebar { transition: none; }
        }
      `}</style>
      {/* HEADER */}
      <header style={S.header}>
        {isMobile && (
          <button
            aria-label="Toggle sidebar"
            onClick={() => setMobileOpen(v => !v)}
            style={{
              background: 'none',
              border: 'none',
              color: C.onSurfaceMuted,
              fontSize: 20,
              cursor: 'pointer',
              padding: '2px 6px',
              minHeight: 44,
              minWidth: 44,
            }}
          >
            ☰
          </button>
        )}
        <div style={S.logo}>⚖</div>
        <div>
          <h1 style={S.title}>
            <Tooltip tip="Shannon's Demon (the strategy): rebalance to harvest volatility, not to chase returns">
              Risk Parity Compass
            </Tooltip>
          </h1>
          <div style={{ ...S.subtitle, display: isMobile ? 'none' : 'block' }}>
            Risk parity rebalancing · retirement drawdown · tax-aware
          </div>
        </div>
        <div
          style={{
            marginLeft: 'auto',
            fontSize: 14,
            color: C.onSurfaceMuted,
            whiteSpace: isMobile ? 'normal' : 'nowrap',
          }}
        >
          Total:{' '}
          <span data-testid="total-value" style={{ color: C.onSurface, fontWeight: 600 }}>
            {pricesLoading ? 'Loading prices…' : fmt.usd(totalValue)}
          </span>
          {!pricesLoading && <ExcludesNote tickers={noPrice} names={false} />}
        </div>
      </header>

      <div style={S.body}>
        {isMobile && mobileOpen && (
          <div className="sd-backdrop" onClick={() => setMobileOpen(false)} />
        )}
        {/* SIDEBAR */}
        <aside className={`sd-sidebar${mobileOpen ? ' open' : ''}`} style={S.sidebar}>
          {/* Tickers */}
          <div style={S.section}>
            <div style={S.sectionTitle}>Assets</div>
            <label style={S.label} htmlFor="tickers-input">
              Tickers (comma-separated)
            </label>
            <textarea
              id="tickers-input"
              className="sd-input"
              style={{ ...S.input, height: 68, resize: 'vertical', fontFamily: 'monospace' }}
              value={tickerInput}
              onChange={e => setTickerInput(e.target.value)}
              onBlur={applyTickerInput}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  applyTickerInput();
                  lookbackRef.current?.focus();
                }
              }}
            />
            <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginTop: 6 }}>
              {tickers.map(t => {
                const st = tickerStatus[t];
                const badge =
                  st === 'ok'
                    ? { c: C.positive, s: '✓' }
                    : st === 'error'
                      ? { c: C.negativeText, s: '✗' }
                      : st === 'pending'
                        ? { c: C.onSurfaceMuted, s: '⏳' }
                        : null;
                return (
                  <span key={t} style={{ marginRight: 10 }}>
                    <span style={{ color: badge?.c ?? C.onSurfaceMuted }}>{badge?.s ?? '·'}</span>{' '}
                    {t}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Advanced (collapsible) */}
          <div style={S.section}>
            <button
              type="button"
              onClick={() => setShowAdvanced(v => !v)}
              style={{
                background: 'none',
                border: 'none',
                color: C.onSurfaceMuted,
                cursor: 'pointer',
                fontSize: 14,
                padding: '10px 0',
                minHeight: 44,
                fontWeight: 600,
              }}
              aria-expanded={showAdvanced}
            >
              {showAdvanced ? '▼' : '▶'} Advanced
            </button>
            {showAdvanced && (
              <div style={{ marginTop: 12 }}>
                <div style={S.sectionTitle}>Parameters</div>
                <label style={S.label} htmlFor="lookback-select">
                  Volatility lookback
                </label>
                <select
                  ref={lookbackRef}
                  id="lookback-select"
                  aria-describedby="lookback-help"
                  className="sd-input"
                  style={{ ...S.input, marginBottom: 10 }}
                  value={lookback}
                  onChange={e => setLookback(e.target.value)}
                >
                  {LOOKBACK_OPTIONS.map(o => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
                <div
                  id="lookback-help"
                  style={{ fontSize: 13, color: C.onSurfaceMuted, marginBottom: 10 }}
                >
                  The price history used for volatility, correlation, the performance chart and
                  suggested weights. It doesn’t change weights you have set.
                </div>

                <label style={S.label} htmlFor="threshold-range">
                  <Tooltip tip="Only trade when drift exceeds this % — captures volatility premium above costs">
                    Rebalance threshold
                  </Tooltip>
                  : {fmt.pct(threshold)}
                </label>
                <input
                  id="threshold-range"
                  type="range"
                  min={0.01}
                  max={0.2}
                  step={0.01}
                  value={threshold}
                  onChange={e => setThreshold(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: C.primary, minHeight: 44 }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    color: C.onSurfaceMuted,
                  }}
                >
                  <span>1% (active)</span>
                  <span>20% (lazy)</span>
                </div>
                {Object.keys(prices).length > 0 && !pricesLoading && (
                  <div style={{ fontSize: 13, color: C.onSurfaceMuted, marginTop: 8 }}>
                    {estimatedTrades.length > 0
                      ? `~${estimatedTrades.length} trades if run now`
                      : 'No trades needed at current drift'}
                  </div>
                )}
              </div>
            )}
          </div>

          <AccountBalances
            S={S}
            accounts={accounts}
            balances={balances}
            pricesLoading={pricesLoading}
            updateAccount={updateAccount}
          />

          {/* Run button */}
          <button
            style={{
              ...S.btn,
              ...(analysisState === 'loading' || !canRun ? S.btnDisabled : {}),
            }}
            onClick={() => runAnalysis()}
            disabled={analysisState === 'loading' || !canRun}
          >
            {analysisState === 'loading' ? '⏳ Fetching data…' : '▶ Run Analysis'}
          </button>
          {runOff && <div style={{ fontSize: 13, color: C.warning, marginTop: 8 }}>{runOff}</div>}

          {analysisState === 'done' && (
            <div
              role="status"
              aria-live="polite"
              style={{ fontSize: 13, color: C.positiveText, textAlign: 'center', marginTop: 8 }}
            >
              ✓ Analysis complete
              {lastFetch && (
                <div style={{ color: C.onSurfaceMuted, marginTop: 2 }}>
                  Analysis run at{' '}
                  {new Date(lastFetch).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </div>
              )}
            </div>
          )}

          {/* Scenarios */}
          <div style={S.section}>
            <div style={S.sectionTitle}>Scenarios</div>
            <label style={S.label} htmlFor="scenario-name">
              Scenario name
            </label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input
                id="scenario-name"
                className="sd-input"
                style={{ ...S.input, flex: 1 }}
                placeholder="e.g. Retirement base case"
                value={scenarioName}
                onChange={e => setScenarioName(e.target.value)}
              />
              <button
                type="button"
                style={{
                  ...S.btn,
                  width: 'auto',
                  padding: '10px 14px',
                  ...(scenarioName.trim() ? {} : S.btnDisabled),
                }}
                onClick={() => saveScenario(scenarioName)}
                disabled={!scenarioName.trim()}
              >
                Save
              </button>
            </div>
            {scenarios.length === 0 && (
              <div style={{ fontSize: 13, color: C.onSurfaceMuted }}>
                Save a snapshot of inputs to compare later.
              </div>
            )}
            {scenarios.map(s => (
              <div
                key={s.timestamp}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  padding: '8px 0',
                  borderBottom: '1px solid #0f172a',
                }}
              >
                <span style={{ color: C.onSurfaceSecondary }}>
                  {s.name}
                  <span style={{ color: C.onSurfaceMuted, fontSize: 12, display: 'block' }}>
                    {new Date(s.timestamp).toLocaleDateString()}
                  </span>
                </span>
                <span style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: C.accent,
                      cursor: 'pointer',
                      fontSize: 13,
                      minHeight: 44,
                      minWidth: 44,
                      padding: '6px 8px',
                      borderRadius: 6,
                    }}
                    onClick={() => loadScenario(s)}
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete scenario ${s.name}`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: C.negativeText,
                      cursor: 'pointer',
                      fontSize: 13,
                      minHeight: 44,
                      minWidth: 44,
                      padding: '6px 8px',
                      borderRadius: 6,
                    }}
                    onClick={() => deleteScenario(s.timestamp)}
                  >
                    ✕
                  </button>
                </span>
              </div>
            ))}
          </div>

          <div
            style={{
              marginTop: 20,
              padding: '10px 12px',
              background: C.background,
              borderRadius: 8,
              fontSize: 13,
              color: C.onSurfaceMuted,
              lineHeight: 1.6,
            }}
          >
            ⚠ Prices are a saved snapshot, not live quotes. Data is for planning only — not
            financial advice. Verify trades before executing.
            <div style={{ marginTop: 8, fontSize: 12, color: C.onSurfaceMuted }}>
              v{__VERSION__} ·{' '}
              <a
                href={`https://github.com/paruff/risk-parity-compass/commit/${__COMMIT__}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: C.onSurfaceMuted }}
              >
                {__COMMIT_SHORT__}
              </a>
            </div>
          </div>
          <PlanTools
            onExport={downloadPlan}
            onImport={importPlanText}
            backupDue={backupDue(lastBackupAt)}
            prefs={prefs}
            setPrefs={setPrefs}
          />
        </aside>

        {/* MAIN CONTENT */}
        <main style={isMobile ? { ...S.main, paddingBottom: 96 } : S.main}>
          <DamageNotice
            S={S}
            damage={damage}
            onDownload={() => saveFile('risk-parity-compass-original.json', damagedFile(damage))}
            onDismiss={() => {
              dismissDamage();
              setDamage(null);
            }}
          />
          <ExampleNotice
            S={S}
            accounts={exampleQuestions}
            amounts={accountValues}
            onAnswer={answerExample}
          />
          {showSharesNotice && (
            <div style={S.staleBanner} role="status" className="sd-noprint">
              <span>
                Account values now come from your shares. A balance you typed is used only for an
                account with no shares or cash.
              </span>
              <button
                type="button"
                style={{ ...S.btn, width: 'auto', padding: '10px 16px' }}
                onClick={() => setPrefs(p => ({ ...p, sharesNoticeSeen: true }))}
              >
                Got it
              </button>
            </div>
          )}
          {applied && (
            <div
              style={S.staleBanner}
              role="status"
              className="sd-noprint"
              data-testid="template-applied"
            >
              <span>Your target is now {applied.name}.</span>
              <button
                type="button"
                style={{ ...S.btn, width: 'auto', padding: '10px 16px' }}
                onClick={undoTemplate}
              >
                Undo
              </button>
            </div>
          )}
          {isStale && (
            <div style={S.staleBanner} role="status">
              <span>Inputs changed since the last analysis.</span>
              <button
                type="button"
                style={{
                  ...S.btn,
                  width: 'auto',
                  padding: '10px 16px',
                  ...(incomplete ? S.btnDisabled : {}),
                }}
                onClick={() => runAnalysis()}
                disabled={Boolean(incomplete)}
              >
                Recalculate
              </button>
            </div>
          )}
          {Object.keys(staleQuotes).length > 0 && (
            <div style={S.staleBanner} role="status" className="sd-noprint">
              <span>
                Live prices unavailable for {Object.keys(staleQuotes).join(', ')}; using cached data
                from {new Date(Math.min(...Object.values(staleQuotes))).toLocaleString()}. Override
                a price:
              </span>
              {Object.keys(staleQuotes).map(t => (
                <label key={t} style={{ fontSize: 13 }}>
                  {t}{' '}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    aria-label={`Override price for ${t}`}
                    className="sd-input"
                    style={{ ...S.input, width: 90, display: 'inline-block' }}
                    value={priceOverrides[t] ?? ''}
                    onChange={e =>
                      setPriceOverrides(o => ({ ...o, [t]: parseFloat(e.target.value) || 0 }))
                    }
                  />
                </label>
              ))}
            </div>
          )}
          <PriceDate tickers={pricedTickers} quotes={loadedQuotes} />
          <div style={S.tabs} role="tablist" aria-label="Portfolio views">
            {[
              { id: 'holdings', label: 'Current Holdings' },
              { id: 'analysis', label: 'Risk Parity Targets' },
              { id: 'trades', label: `Trades${trades.length > 0 ? ` (${trades.length})` : ''}` },
              { id: 'retirement', label: 'Retirement' },
              { id: 'portfolios', label: 'Portfolios' },
              {
                id: 'learn',
                label: `Learn${dueModules(learning).length > 0 ? ' (refresher due)' : ''}`,
              },
            ].map((t, index, all) => (
              <button
                key={t.id}
                id={`tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                style={S.tabBtn(tab === t.id)}
                onClick={() => setTab(t.id)}
                onKeyDown={e => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  const step = e.key === 'ArrowRight' ? 1 : -1;
                  const nextId = all[(index + step + all.length) % all.length].id;
                  setTab(nextId);
                  document.getElementById(`tab-${nextId}`)?.focus();
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <JumpWarning
            S={S}
            jump={jump}
            onUndo={() => closeJump(true)}
            onDismiss={() => closeJump(false)}
          />

          {/* ── HOLDINGS TAB ── */}
          {tab === 'holdings' && (
            <HoldingsTab
              S={S}
              balances={balances}
              currentHoldings={currentHoldings}
              handlePaste={handlePaste}
              purchaseLots={
                <PurchaseLots
                  S={S}
                  lots={lots}
                  held={Object.fromEntries(
                    Object.entries(currentHoldings.Taxable ?? {}).filter(
                      ([t, n]) => t !== CASH && n > 0
                    )
                  )}
                  today={localDay()}
                  asking={lotsToCheck}
                  onChange={updateLots}
                  // Any later change, here or by an import, ends the offer to undo.
                  pasted={lotsPaste?.after === lots ? lotsPaste : null}
                  onPaste={paste => {
                    setLotsPaste(paste);
                    updateLots(paste.after);
                  }}
                  onAnswer={keep => {
                    if (!keep) setLots({});
                    setLotsToCheck(false);
                  }}
                />
              }
              valueHistory={
                <ValueHistory
                  S={S}
                  history={history}
                  fileHistory={fileHistory}
                  onKeep={() => {
                    setHistory(h => ({ ...h, paused: true }));
                    setFileHistory(null);
                  }}
                  onUseFile={() => {
                    setHistory(fileHistory);
                    setFileHistory(null);
                  }}
                  notSaving={notSaving}
                  noPrice={noPrice}
                  onResume={() => setHistory(h => ({ ...h, paused: false }))}
                  // Before prices arrive, any value deleted may be the current date's.
                  onDelete={date => setHistory(h => removeValue(h, date, quoteDate ?? date))}
                  onDeleteAll={() =>
                    setHistory(h => clearValues(h, quoteDate ?? h.values.at(-1)?.date))
                  }
                />
              }
              manualPrices={manualPrices}
              needsPrice={needsPrice}
              noPrice={noPrice}
              prices={displayPrices}
              pricesLoading={pricesLoading}
              targetWeights={targetWeights}
              reviewEdit={reviewEdit}
              tickers={tickers}
              updateHolding={updateHolding}
              updateManualPrice={updateManualPrice}
            />
          )}

          {/* ── ANALYSIS TAB ── */}
          {tab === 'analysis' && (
            <AnalysisTab
              S={S}
              target={target}
              onWeight={changeWeight}
              suggestion={suggesting}
              analysisState={analysisState}
              corrMatrix={corrMatrix}
              currentCash={totalCash}
              currentValueByTicker={currentValueByTicker}
              errorMsg={errorMsg}
              failedTicker={failedTicker}
              held={heldTickers(currentHoldings)}
              perfData={perfData}
              prices={prices}
              pricesLoading={pricesLoading}
              retryCountdown={retryCountdown}
              riskContrib={riskContrib}
              runAnalysis={runAnalysis}
              setRetryCountdown={setRetryCountdown}
              setTickerInput={setTickerInput}
              setTickers={changeTickers}
              targetAllocation={targetAllocation}
              targetWeights={targetWeights}
              threshold={threshold}
              tickers={tickers}
              totalValue={totalValue}
              trades={trades}
              uninvested={uninvested}
              vols={vols}
            />
          )}

          {/* ── TRADES TAB ── */}
          {tab === 'trades' && (
            <TradesTab
              S={S}
              analysisState={analysisState}
              accountChanges={changes}
              exportState={exportState}
              exportTradesCSV={exportTradesCSV}
              lots={lots}
              lotsToCheck={lotsToCheck}
              onSellFirst={setSellFirst}
              onTaxRates={setTaxRates}
              sellFirst={sellFirst}
              soldAt={soldAt}
              soldFrom={soldFrom}
              taxRates={taxRates}
              threshold={threshold}
              today={localDay()}
              trades={trades}
            />
          )}

          {/* ── RETIREMENT TAB ── */}
          {tab === 'retirement' && (
            <RetirementTab
              S={S}
              accounts={accountValues}
              analysisState={analysisState}
              calculateRetirement={calculateRetirement}
              noPrice={noPrice}
              pricesLoading={pricesLoading}
              retirement={retirement}
              retirementCalculating={retirementCalculating}
              retirementResults={retirementResults}
              resultsOutdated={retirementResults?.inputs !== retirementInputs}
              setRetirement={setRetirement}
            />
          )}

          {tab === 'learn' && (
            <ErrorBoundary>
              <div role="tabpanel" id="panel-learn" aria-labelledby="tab-learn">
                <LearnTab S={S} learning={learning} setLearning={setLearning} />
              </div>
            </ErrorBoundary>
          )}

          {tab === 'portfolios' && (
            <ErrorBoundary>
              <div role="tabpanel" id="panel-portfolios" aria-labelledby="tab-portfolios">
                <PortfoliosTab
                  S={S}
                  analysisState={analysisState}
                  targetWeights={targetWeights}
                  totalValue={pricesLoading ? 0 : totalValue}
                  retirement={retirement}
                  selectedTemplateId={selectedTemplateId}
                  setSelectedTemplateId={setSelectedTemplateId}
                  extraTemplateIds={extraTemplateIds}
                  setExtraTemplateIds={setExtraTemplateIds}
                  comparisonMode={comparisonMode}
                  setComparisonMode={setComparisonMode}
                  onLoadTemplate={loadTemplate}
                />
              </div>
            </ErrorBoundary>
          )}

          {isMobile && (
            <div style={S.mobileAction}>
              {runOff && (
                <div style={{ fontSize: 13, color: C.warning, marginBottom: 6 }}>{runOff}</div>
              )}
              <button
                type="button"
                style={{
                  ...S.btn,
                  ...(analysisState === 'loading' || !canRun ? S.btnDisabled : {}),
                }}
                onClick={() => runAnalysis()}
                disabled={analysisState === 'loading' || !canRun}
              >
                {analysisState === 'loading' ? '⏳ Fetching data…' : '▶ Run Analysis'}
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
