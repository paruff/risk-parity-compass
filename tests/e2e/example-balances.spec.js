import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { mockPrices } from './helpers/mockPrices.js';

// Case numbers and figures are from docs/changes/120-example-balances/spec.md. SPY is $600.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const TRAD = 'Traditional IRA / 401k';
const ROTH = 'Roth IRA';
const typed = (Taxable, traditional, roth) => ({
  Taxable,
  [TRAD]: traditional,
  [ROTH]: roth,
});
const CASE_1 = {
  tickers: ['SPY', 'TLT'],
  accounts: typed(60000, 30000, 20000),
  currentHoldings: { Taxable: { SPY: 100 } },
};

// Saves the data once, so a reload sees what the app itself saved.
async function open(page, state, scenarios) {
  await mockPrices(page, CLOSES, undefined, { SPY: { price: 600 }, TLT: { price: 95 } });
  await page.addInitScript(
    ([s, sc]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      if (s) localStorage.setItem('rpcompass_state', JSON.stringify(s));
      if (sc) localStorage.setItem('rpcompass_scenarios', JSON.stringify(sc));
    },
    [state && { prefs: { sharesNoticeSeen: true }, ...state }, scenarios]
  );
  await page.goto('/risk-parity-compass/');
}

const total = page => page.getByTestId('total-value');
const notice = page => page.getByTestId('example-notice');
const keep = (page, account) =>
  notice(page).getByRole('button', { name: new RegExp(`^Keep .* in ${account}`) });
const zero = (page, account) =>
  notice(page).getByRole('button', { name: `Set to $0 in ${account}` });
const box = (page, account) => page.locator(`[id="acct-${account}"]`);

async function analyse(page) {
  await page.locator('aside').getByRole('button', { name: '▶ Run Analysis' }).click();
  await expect(page.locator('text=Risk Parity Weights')).toBeVisible({ timeout: 15000 });
}

async function importPlan(page, state) {
  await page.setInputFiles('input[aria-label="Import plan file"]', {
    name: 'plan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ app: 'risk-parity-compass', schemaVersion: 2, state, scenarios: [] })
    ),
  });
}

test.describe('Example balances left in an older plan', () => {
  test('are asked about until answered, and count until then', async ({ page }) => {
    await open(page, CASE_1);
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(total(page)).toHaveText('$110,000');
      await expect(notice(page)).toContainText('Are these balances yours?');
      await expect(notice(page)).toContainText(`${TRAD}: $30,000`);
      await expect(notice(page)).toContainText(`${ROTH}: $20,000`);
    }
    await keep(page, TRAD).click();
    await expect(notice(page)).toContainText('Is this balance yours?');
    await expect(total(page)).toHaveText('$110,000');
    await zero(page, ROTH).click();
    await expect(notice(page)).toHaveCount(0);
    await expect(total(page)).toHaveText('$90,000');
    await page.reload();
    await expect(total(page)).toHaveText('$90,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('set to $0, change the targets', async ({ page }) => {
    await open(page, CASE_1);
    // SPY and TLT share one price history, so each target is half of the total.
    const target = page.locator('#panel-analysis tr', { hasText: 'SPY' }).first();
    await analyse(page);
    await expect(target).toContainText('$55,000');
    await zero(page, TRAD).click();
    await zero(page, ROTH).click();
    await expect(total(page)).toHaveText('$60,000');
    const outdated = page.getByText('Inputs changed since the last analysis');
    await expect(outdated).toBeVisible();
    await analyse(page);
    await expect(outdated).toHaveCount(0);
    await expect(target).toContainText('$30,000');
  });

  test('set to $0, end the required distribution', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-26T12:00:00-08:00'));
    await open(page, { ...CASE_1, retirement: { birthYear: 1953 } });
    await analyse(page);
    await page.getByRole('tab', { name: 'Retirement' }).click();
    const age73 = page.locator('#panel-retirement tr', {
      has: page.locator('td:first-child', { hasText: /^73$/ }),
    });
    const calculate = page.getByRole('button', { name: '▶ Calculate' });
    await calculate.click();
    await expect(age73).toContainText('$1,132', { timeout: 30000 }); // 30,000 / 26.5
    await zero(page, TRAD).click();
    await calculate.click();
    await expect(page.getByTestId('metric-success')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#panel-retirement')).not.toContainText('$1,132');
  });

  test('are not mentioned while shares hide them', async ({ page }) => {
    await open(page, { ...CASE_1, accounts: typed(50000, 120000, 20000) });
    await expect(total(page)).toHaveText('$200,000');
    await expect(notice(page)).toContainText(`${ROTH}: $20,000`);
    await expect(notice(page).getByRole('button')).toHaveCount(2);
    await expect(notice(page)).not.toContainText('Taxable');
  });

  test('are answered by typing another balance', async ({ page }) => {
    await open(page, CASE_1);
    await box(page, TRAD).fill('45000');
    await expect(notice(page)).not.toContainText(TRAD);
    await box(page, TRAD).fill('30000');
    await expect(notice(page)).toContainText(ROTH);
    await expect(notice(page)).not.toContainText(TRAD);
  });

  test('are not asked about when all three are unchanged, or already checked', async ({ page }) => {
    await open(page, { ...CASE_1, currentHoldings: {}, accounts: typed(50000, 30000, 20000) });
    await expect(total(page)).toHaveText('$100,000');
    await expect(page.locator('aside').getByText('Example balance')).toHaveCount(3);
    await expect(notice(page)).toHaveCount(0);
    await importPlan(page, { ...CASE_1, examplesToCheck: [] });
    await expect(total(page)).toHaveText('$110,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('are never asked about in a new plan', async ({ page }) => {
    await open(page);
    await expect(total(page)).toHaveText('$100,000');
    await box(page, 'Taxable').fill('60000');
    await box(page, TRAD).fill('30000');
    await expect(total(page)).toHaveText('$90,000');
    await expect(notice(page)).toHaveCount(0);
    await page.reload();
    await expect(total(page)).toHaveText('$90,000');
    await expect(notice(page)).toHaveCount(0);
  });

  test('in a scenario, are asked about once', async ({ page }) => {
    const other = { name: 'Other', timestamp: 2, tickers: ['SPY'], accounts: CASE_1.accounts };
    await open(page, { accounts: typed(1000, 0, 0) }, [
      { name: 'Old', timestamp: 1, ...CASE_1 },
      other,
    ]);
    const load = page.getByRole('button', { name: 'Load', exact: true }).first();
    await expect(total(page)).toHaveText('$1,000');
    await expect(notice(page)).toHaveCount(0);
    await load.click();
    await expect(total(page)).toHaveText('$110,000');
    await zero(page, TRAD).click();
    await zero(page, ROTH).click();
    await expect(total(page)).toHaveText('$60,000');
    await page.reload();
    await box(page, TRAD).fill('5000');
    await expect(total(page)).toHaveText('$65,000');
    await load.click();
    await expect(total(page)).toHaveText('$60,000');
    await expect(notice(page)).toHaveCount(0);
    const saved = await page.evaluate(() => JSON.parse(localStorage.rpcompass_scenarios));
    expect(saved[1]).toEqual(other);
  });

  test('in a plan file, are asked about, and the answers are exported', async ({ page }) => {
    await open(page, { accounts: typed(1000, 0, 0) });
    await importPlan(page, CASE_1);
    await expect(total(page)).toHaveText('$110,000');
    await keep(page, TRAD).click();
    await zero(page, ROTH).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export plan' }).click(),
    ]);
    const { state } = JSON.parse(await readFile(await download.path(), 'utf8'));
    expect(state.examplesToCheck).toEqual([]);
    expect(state.accounts).toEqual(typed(60000, 30000, 0));
  });

  test('come back into question when emptying an account is undone', async ({ page }) => {
    // Clearing the shares sets the hidden $50,000 to $0; Undo restores it, still unanswered.
    await open(page, { ...CASE_1, accounts: typed(50000, 120000, 0) });
    await expect(total(page)).toHaveText('$180,000'); // prices have loaded
    await page.locator('#holding-Taxable-SPY').fill('');
    await page.locator('#holding-Taxable-SPY').blur();
    await page.getByTestId('jump-warning').getByRole('button', { name: 'Undo' }).click();
    await expect(total(page)).toHaveText('$180,000');
    const saved = await page.evaluate(() => JSON.parse(localStorage.rpcompass_state));
    expect(saved.accounts.Taxable).toBe(50000);
    expect(saved.examplesToCheck).toEqual(['Taxable']);
  });

  test('can be answered from the keyboard, with no accessibility violations', async ({ page }) => {
    await open(page, CASE_1);
    await expect(notice(page)).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
    await keep(page, TRAD).focus();
    await page.keyboard.press('Enter');
    await expect(keep(page, ROTH)).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(total(page)).toHaveText('$90,000');
    await expect(page.locator('#tab-holdings')).toBeFocused();
  });
});
