import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { layoutProblems } from './helpers/layoutProblems.js';
import { mockPrices } from './helpers/mockPrices.js';

// Made-up prices and holdings, from the test values in docs/changes/147-chosen-target/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const PRICES = {
  VTI: { price: 400 },
  VIOV: { price: 100 },
  VGLT: { price: 50 },
  SHY: { price: 80 },
  GLDM: { price: 80 },
};
// The other funds in the templates, and KBWP, which is in none.
const MORE_PRICES = {
  VUG: { price: 500 },
  DBMF: { price: 25 },
  KBWP: { price: 100 },
  VGIT: { price: 50 },
  PDBC: { price: 20 },
  BIL: { price: 100 },
  VGSH: { price: 50 },
};
// Each fund swings by a different amount, so that equal risk would not give these weights and a
// run that ignored them would trade. VTI and VIOV swing alike, so equal risk splits those in half.
const SWING = {
  VTI: 10,
  VIOV: 10,
  VGLT: 6,
  SHY: 1,
  GLDM: 4,
  VUG: 9,
  DBMF: 3,
  KBWP: 7,
  VGIT: 2,
  PDBC: 5,
  BIL: 0.5,
  VGSH: 1.5,
};
const HISTORIES = Object.fromEntries(
  Object.entries({ ...PRICES, ...MORE_PRICES }).map(([ticker, own]) => [
    ticker,
    { ...own, closes: CLOSES.map((_, i) => 100 + Math.sin(i * 0.1) * SWING[ticker]) },
  ])
);
const TRAD = 'Traditional IRA / 401k';
const FUNDS = Object.keys(PRICES);
const EQUAL_RISK = 'Equal risk, worked out each time you run the analysis';

// $1,000,000, 20% in each fund (case 1).
const AT_TARGET = { VTI: 500, VIOV: 2000, VGLT: 4000, SHY: 2500, GLDM: 2500 };
const planWith = (held, more = {}) => ({
  tickers: FUNDS,
  accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 },
  currentHoldings: { [TRAD]: held },
  prefs: { sharesNoticeSeen: true },
  ...more,
});

const card = page => page.getByTestId('my-target');
const box = (page, ticker) => page.getByLabel(`${ticker} target, percent`);
const run = page => page.getByRole('button', { name: '▶ Run Analysis' });
const total = page => page.getByTestId('target-total');
const source = page => page.getByTestId('target-source');
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('rpcompass_state')));
const openTargets = page => page.getByRole('tab', { name: 'Risk Parity Targets' }).click();

// Saved once, not on every load, so that a reload shows what the app saved.
async function open(page, plan) {
  await mockPrices(page, CLOSES, undefined, HISTORIES);
  await page.goto('/risk-parity-compass/');
  await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), plan);
  await page.reload();
  await openTargets(page);
}

async function type(page, weights) {
  for (const [ticker, percent] of Object.entries(weights)) await box(page, ticker).fill(percent);
}
const EACH_20 = Object.fromEntries(FUNDS.map(t => [t, '20']));

async function analyse(page) {
  await run(page).click();
  await expect(page.getByText('Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}

// Each trade as "ACTION TICKER shares".
async function trades(page) {
  await page.getByRole('tab', { name: /^Trades/ }).click();
  const rows = page.locator('#panel-trades table').first().locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const cells = await rows.evaluateAll(all =>
    all.map(row => [0, 1, 3].map(i => row.cells[i].textContent.trim()).join(' '))
  );
  return cells.sort();
}

test.describe('Typing my own weights', () => {
  test('a portfolio already at them needs no trades', async ({ page }) => {
    await open(page, planWith(AT_TARGET));
    await type(page, EACH_20);
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    await expect(source(page)).toHaveText('Your own weights');
    await analyse(page);
    await page.getByRole('tab', { name: /^Trades/ }).click();
    await expect(page.getByText('No trades needed.')).toBeVisible();
  });

  test('a portfolio away from them gets the trades that reach them', async ({ page }) => {
    // Case 3: 26, 18, 18, 19 and 19% of $1,000,000.
    await open(page, planWith({ VTI: 650, VIOV: 1800, VGLT: 3600, SHY: 2375, GLDM: 2375 }));
    await type(page, EACH_20);
    await analyse(page);
    expect(await trades(page)).toEqual([
      'BUY GLDM 125.00',
      'BUY SHY 125.00',
      'BUY VGLT 400.00',
      'BUY VIOV 200.00',
      'SELL VTI 150.00',
    ]);
  });

  test('weights short of 100% turn Run Analysis off and say why', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV', 'VGLT'] }));
    await type(page, { VTI: '40', VIOV: '40', VGLT: '20' });
    await analyse(page);
    await type(page, { VGLT: '19.5' });
    await expect(total(page)).toHaveText('Total 0.50% left to assign');
    await expect(run(page)).toBeDisabled();
    await expect(page.getByText(/Run Analysis is off/)).toHaveText(
      'Run Analysis is off: 0.50% left to assign in My target.'
    );
    // The earlier results stay, marked as out of date.
    await expect(page.getByText('Inputs changed since the last analysis.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recalculate' })).toBeDisabled();
    await expect(page.getByText('Risk Parity Weights')).toBeVisible();
  });

  test('a fund I add has to be filled in, and removing one leaves a gap', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await type(page, { VTI: '60', VIOV: '40' });
    await page.fill('#tickers-input', 'VTI, VIOV, SHY');
    await page.press('#tickers-input', 'Enter');
    await expect(box(page, 'SHY')).toHaveValue('');
    await expect(page.getByText(/Run Analysis is off/)).toContainText('SHY needs a weight');
    await type(page, { SHY: '0' });
    await expect(run(page)).toBeEnabled();
    await page.fill('#tickers-input', 'VIOV, SHY');
    await page.press('#tickers-input', 'Enter');
    await expect(total(page)).toHaveText('Total 60.00% left to assign');
    await expect(run(page)).toBeDisabled();
  });

  test('with none filled in, equal risk is worked out as before', async ({ page }) => {
    // The same price history for both, so equal risk is half each.
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await analyse(page);
    const targets = page.locator('#panel-analysis table').first().locator('tbody td:nth-child(3)');
    await expect(targets.nth(0)).toHaveText('50.0%');
    await expect(targets.nth(1)).toHaveText('50.0%');

    await type(page, { VTI: '30' });
    await expect(source(page)).toHaveText('Your own weights');
    await type(page, { VTI: '' });
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await expect(run(page)).toBeEnabled();
    await expect.poll(async () => (await saved(page)).target).toBeUndefined();
  });

  test('they stay after a reload, in a scenario and in an exported plan', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await type(page, { VTI: '62.5', VIOV: '37.5' });
    await page.reload();
    await openTargets(page);
    await expect(box(page, 'VTI')).toHaveValue('62.5');
    await expect(box(page, 'VIOV')).toHaveValue('37.5');
    await expect(source(page)).toHaveText('Your own weights');

    await page.fill('#scenario-name', 'Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export plan' }).click(),
    ]);
    const buffer = await readFile(await download.path());

    await type(page, { VTI: '10', VIOV: '90' });
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(box(page, 'VTI')).toHaveValue('62.5');

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await openTargets(page);
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await page.setInputFiles('input[aria-label="Import plan file"]', {
      name: 'plan.json',
      mimeType: 'application/json',
      buffer,
    });
    await expect(page.getByText('Plan imported.')).toBeVisible();
    await expect(box(page, 'VTI')).toHaveValue('62.5');
    await expect(box(page, 'VIOV')).toHaveValue('37.5');
  });

  test('the card works from the keyboard and has no violations', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await box(page, 'VTI').focus();
    await page.keyboard.type('55');
    await page.keyboard.press('Tab');
    await expect(box(page, 'VIOV')).toBeFocused();
    await page.keyboard.type('45');
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    const { violations } = await new AxeBuilder({ page }).include('#panel-analysis').analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
  ]) {
    test(`the card fits ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, planWith(AT_TARGET, { prefs: { sharesNoticeSeen: true, fontScale } }));
      await type(page, { ...EACH_20, GLDM: '19.99' });
      await expect(total(page)).toHaveText('Total 0.01% left to assign');
      expect(await layoutProblems(card(page))).toEqual([]);
    });
  }
});

const applied = page => page.getByTestId('template-applied');
const tickers = page => page.locator('#tickers-input');

async function load(page, name) {
  await page.getByRole('tab', { name: 'Portfolios' }).click();
  await page.getByRole('button', { name: `Load ${name}` }).click();
  await expect(page.getByText('✓ Analysis complete')).toBeVisible({ timeout: 15000 });
}

async function expectNoTrades(page) {
  await page.getByRole('tab', { name: /^Trades/ }).click();
  await expect(page.getByText('No trades needed.')).toBeVisible();
}

test.describe('Loading a template', () => {
  const GB = 'Golden Butterfly';
  const spread = {
    Taxable: { VTI: 500, GLDM: 2500 },
    [TRAD]: { VGLT: 4000, SHY: 2500 },
    'Roth IRA': { VIOV: 2000 },
  };
  for (const [name, plan] of [
    ['held at its weights', planWith(AT_TARGET)],
    ['held at its weights across accounts', planWith({}, { currentHoldings: spread })],
    [
      '4 points from them',
      planWith({ ...AT_TARGET, VTI: 600, VIOV: 1900, VGLT: 3800, SHY: 2375, GLDM: 2375 }),
    ],
    ['exactly 5 points from them', planWith({ ...AT_TARGET, SHY: 1875, KBWP: 500 })],
  ]) {
    test(`a portfolio ${name} needs no trades`, async ({ page }) => {
      await open(page, { ...plan, tickers: ['VTI', 'VIOV'] });
      await load(page, GB);
      await expectNoTrades(page);
    });
  }

  test('a fund outside it, past the band, is sold to reach it', async ({ page }) => {
    await open(page, planWith({ ...AT_TARGET, SHY: 1250, KBWP: 1000 }));
    await load(page, GB);
    expect(await trades(page)).toEqual(['BUY SHY 1250.00', 'SELL KBWP 1000.00']);
  });

  // $1,000,000 at each template's weights, at the prices above.
  for (const [name, held] of [
    ['All Seasons (RPR Version)', { VTI: 750, VGLT: 8000, VGIT: 3000, GLDM: 937.5, PDBC: 3750 }],
    ['Golden Ratio', { VUG: 420, VIOV: 2100, VGLT: 5200, GLDM: 2000, DBMF: 4000, BIL: 600 }],
    ['Permanent Portfolio', { VTI: 625, VGLT: 5000, VGSH: 5000, GLDM: 3125 }],
  ]) {
    test(`${name}, already held, needs no trades`, async ({ page }) => {
      await open(page, planWith(held, { tickers: ['VTI', 'VIOV'] }));
      await load(page, name);
      await expectNoTrades(page);
    });
  }

  test('says so, and Undo brings back my funds and weights', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await type(page, { VTI: '60', VIOV: '40' });
    await load(page, GB);
    await expect(applied(page)).toContainText('Your target is now Golden Butterfly');
    await openTargets(page);
    await expect(source(page)).toHaveText('Golden Butterfly, as published by the template');
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    await expect(box(page, 'SHY')).toHaveValue('20');
    const { violations } = await new AxeBuilder({ page }).include('#panel-analysis').analyze();
    expect(violations).toEqual([]);

    await applied(page).getByRole('button', { name: 'Undo' }).click();
    await expect(tickers(page)).toHaveValue('VTI, VIOV');
    await expect(box(page, 'VTI')).toHaveValue('60');
    await expect(box(page, 'VIOV')).toHaveValue('40');
    await expect(source(page)).toHaveText('Your own weights');
    await expect(applied(page)).toHaveCount(0);
    await expect(page.getByText('Inputs changed since the last analysis.')).toBeVisible();
  });

  test('Undo brings back having no weights, even after loading twice', async ({ page }) => {
    await open(page, planWith(AT_TARGET, { tickers: ['VTI', 'VIOV'] }));
    await load(page, GB);
    await page.getByRole('tab', { name: 'Portfolios' }).click();
    await page.getByRole('button', { name: `Load ${GB}` }).click();
    await applied(page).getByRole('button', { name: 'Undo' }).click();
    await openTargets(page);
    await expect(tickers(page)).toHaveValue('VTI, VIOV');
    await expect(source(page)).toHaveText(EQUAL_RISK);
    await expect.poll(async () => (await saved(page)).target).toBeUndefined();
  });

  test('one changed weight makes them my own and ends Undo', async ({ page }) => {
    await open(page, planWith(AT_TARGET));
    await load(page, GB);
    await openTargets(page);
    await expect(source(page)).toHaveText('Golden Butterfly, as published by the template');
    await expect(applied(page)).toBeVisible();
    await type(page, { VTI: '19' });
    await expect(source(page)).toHaveText('Your own weights');
    await expect(applied(page)).toHaveCount(0);
  });
});

// A cash target can't be typed until step 6, so these start from a saved plan.
const savedTarget = weights => ({ weights, source: 'own', asked: false });

test.describe('A saved cash target', () => {
  const only = (weights, held) =>
    planWith(held, { tickers: ['VTI'], target: savedTarget(weights) });

  test('leaves the cash in the account, and shows it', async ({ page }) => {
    await open(page, only({ VTI: 0.9, CASH: 0.1 }, { VTI: 250 }));
    await analyse(page);
    // 250 VTI at $400 is $100,000: 10% of it, $10,000, ends up in cash.
    expect(await trades(page)).toEqual(['SELL VTI 25.00']);
    await expect(page.locator('#panel-trades tr', { hasText: 'Cash' })).toContainText('$10,000');
  });

  test('of only cash still gives retirement figures and a comparison', async ({ page }) => {
    await open(page, only({ VTI: 0, CASH: 1 }, { VTI: 2500 }));
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    await page.getByRole('button', { name: '▶ Calculate' }).click();
    await expect(page.getByTestId('metric-success')).toHaveText(/^\d+\.\d%$/, { timeout: 30000 });
    await expect(page.getByTestId('metric-horizon')).toHaveText('98.0 yr');
    await page.getByRole('tab', { name: 'Portfolios' }).click();
    await page.locator('#template-select').selectOption('golden-butterfly');
    await expect(page.getByTestId('metric-swr-current')).toHaveText(/^\d+\.\d+%$/, {
      timeout: 30000,
    });
  });
});

test.describe('The cash box', () => {
  const row = (page, table, ticker) =>
    page
      .locator('#panel-analysis table')
      .nth(table)
      .locator('tbody tr', { has: page.locator(`td:text-is("${ticker}")`) });

  test('case 5: leaves $60,000 in cash, shown before and after', async ({ page }) => {
    const funds = ['VUG', 'VIOV', 'VGLT', 'GLDM', 'DBMF'];
    await open(page, planWith({ CASH: 1000000 }, { tickers: funds }));
    await type(page, { VUG: '21', VIOV: '21', VGLT: '26', GLDM: '16', DBMF: '10', Cash: '6' });
    await expect(total(page)).toHaveText('Total 100.00% ✓');
    await analyse(page);
    await expect(page.getByTestId('target-chart')).toContainText(/CASH.*target 6\.0%/);
    expect(await trades(page)).toEqual([
      'BUY DBMF 4000.00',
      'BUY GLDM 2000.00',
      'BUY VGLT 5200.00',
      'BUY VIOV 2100.00',
      'BUY VUG 420.00',
    ]);
    await expect(page.locator('#panel-trades tr', { hasText: 'Cash' })).toHaveText(
      /^Cash\s*\$1,000,000 · 100\.0%\s*\$60,000 · 6\.0%$/
    );
  });

  test('gives cash a row with none held, and keeps it after a reload', async ({ page }) => {
    await open(page, planWith({ VTI: 250 }, { tickers: ['VTI'] }));
    await type(page, { VTI: '90', Cash: '10' });
    await page.reload();
    await openTargets(page);
    await expect(box(page, 'Cash')).toHaveValue('10');
    await analyse(page);
    await expect(row(page, 0, 'CASH')).toContainText('10.0%');
    await expect(row(page, 0, 'CASH')).toContainText('$10,000');
    // The second table places it: $10,000 in the account that holds the money.
    await expect(row(page, 1, 'CASH')).toContainText('$10,000');
    const { violations } = await new AxeBuilder({ page }).include('#panel-analysis').analyze();
    expect(violations).toEqual([]);
  });

  test('all cash shows no NaN, and no risk contribution', async ({ page }) => {
    await open(page, planWith({ VTI: 250 }, { tickers: ['VTI'] }));
    await type(page, { VTI: '0', Cash: '100' });
    await analyse(page);
    await expect(row(page, 0, 'CASH')).toContainText('100.0%');
    await expect(page.locator('#panel-analysis')).not.toContainText('NaN');
    await expect(page.getByText('Risk Contribution', { exact: true })).toHaveCount(0);
  });

  for (const [fund, notes] of [
    ['VTI', 0], // every holding has a 1928-2025 series, so cash earns the T-bill rate
    ['KBWP', 1],
  ]) {
    test(`retirement with cash beside ${fund} says when cash earns nothing`, async ({ page }) => {
      await open(page, planWith({ [fund]: 250 }, { tickers: [fund] }));
      await type(page, { [fund]: '50', Cash: '50' });
      await analyse(page);
      await page.getByRole('tab', { name: 'Retirement' }).click();
      await page.getByRole('button', { name: '▶ Calculate' }).click();
      await expect(page.getByTestId('metric-success')).toBeVisible({ timeout: 30000 });
      await expect(page.getByTestId('cash-no-return')).toHaveCount(notes);
    });
  }
});

// Daily log returns of ±volatility / √252, so each fund's yearly volatility is that figure.
const alternating = volatility =>
  Array.from({ length: 504 }, (_, i) => 100 * (i % 2 ? Math.exp(volatility / Math.sqrt(252)) : 1));
// AAA swings half as much as BBB over the last year, and as much as it before that.
const recent = (volatility, earlier) => [
  ...alternating(earlier).slice(0, 252),
  ...alternating(volatility).slice(0, 252),
];

test.describe('Suggesting equal-risk weights', () => {
  const funds = ['SPY', 'TLT'];
  const histories = {
    SPY: { closes: recent(0.1, 0.2) },
    TLT: { closes: recent(0.2, 0.2) },
  };
  const suggestButton = page => page.getByRole('button', { name: 'Suggest equal-risk weights' });
  const suggested = (page, ticker) => page.getByTestId(`suggested-${ticker}`);

  async function start(page, plan = {}, perTicker = histories) {
    await mockPrices(page, alternating(0.1), undefined, perTicker);
    await page.goto('/risk-parity-compass/');
    const full = planWith({ SPY: 100, TLT: 100 }, { tickers: funds, ...plan });
    await page.evaluate(s => localStorage.setItem('rpcompass_state', JSON.stringify(s)), full);
    await page.reload();
    await openTargets(page);
  }

  test('shows them beside mine and changes nothing until accepted', async ({ page }) => {
    await start(page);
    await type(page, { SPY: '50', TLT: '50' });
    await suggestButton(page).click();
    await expect(suggested(page, 'SPY')).toHaveText('66.7%');
    await expect(suggested(page, 'TLT')).toHaveText('33.3%');
    await expect(box(page, 'SPY')).toHaveValue('50');
    const { violations } = await new AxeBuilder({ page }).include('#panel-analysis').analyze();
    expect(violations).toEqual([]);

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(suggested(page, 'SPY')).toHaveCount(0);
    await expect(box(page, 'SPY')).toHaveValue('50');
    await expect(source(page)).toHaveText('Your own weights');
  });

  test('case 14: accepted weights stay after the look-back period changes', async ({ page }) => {
    await start(page);
    await suggestButton(page).click();
    await page.getByRole('button', { name: 'Use these weights' }).click();
    await expect(box(page, 'SPY')).toHaveValue('66.7');
    await expect(box(page, 'TLT')).toHaveValue('33.3');
    await expect(source(page)).toHaveText(
      /^Equal risk, suggested on [A-Z][a-z]{2} \d{1,2}, \d{4} from 1y of prices$/
    );
    await page.getByRole('button', { name: /Advanced/ }).click();
    await page.selectOption('#lookback-select', '2y');
    await analyse(page);
    await openTargets(page);
    await expect(box(page, 'SPY')).toHaveValue('66.7');
    await expect(box(page, 'TLT')).toHaveValue('33.3');
  });

  test('case 12: leaves my cash target and shares the rest', async ({ page }) => {
    await start(page);
    await type(page, { Cash: '10' });
    await suggestButton(page).click();
    await expect(suggested(page, 'SPY')).toHaveText('60.0%');
    await expect(suggested(page, 'TLT')).toHaveText('30.0%');
    await page.getByRole('button', { name: 'Use these weights' }).click();
    await expect(box(page, 'Cash')).toHaveValue('10');
    await expect(total(page)).toHaveText('Total 100.00% ✓');
  });

  test('is withdrawn when the look-back period or a fund changes', async ({ page }) => {
    await start(page);
    await suggestButton(page).click();
    await expect(suggested(page, 'SPY')).toBeVisible();
    await page.getByRole('button', { name: /Advanced/ }).click();
    await page.selectOption('#lookback-select', '2y');
    await expect(suggested(page, 'SPY')).toHaveCount(0);
  });

  test('names a fund without price history and changes nothing', async ({ page }) => {
    await start(page, {}, { ...histories, TLT: null });
    await type(page, { SPY: '50', TLT: '50' });
    await suggestButton(page).click();
    await expect(page.getByTestId('suggestion-problem')).toHaveText(
      'No suggestion: TLT has no price history.'
    );
    await expect(suggested(page, 'SPY')).toHaveCount(0);
    await expect(box(page, 'SPY')).toHaveValue('50');
  });

  test('the two columns fit a phone at 130% text', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await start(page, { prefs: { sharesNoticeSeen: true, fontScale: 1.3 } });
    await suggestButton(page).click();
    await expect(suggested(page, 'SPY')).toBeVisible();
    expect(await layoutProblems(card(page))).toEqual([]);
  });
});
