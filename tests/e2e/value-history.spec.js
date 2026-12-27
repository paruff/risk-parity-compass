import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { mockPrices } from './helpers/mockPrices.js';

// Case numbers and figures are from docs/changes/73-value-over-time/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const TRAD = 'Traditional IRA / 401k';
const TODAY = '2026-12-26';
const HELD = { SPY: 100, TLT: 200, VNQ: 100, CASH: 1000 };
const ONE = { SPY: 620, TLT: 93, VNQ: 91 }; // prices in case 1
const at = (date, [spy, tlt, vnq], cash, shares = 100) => ({
  date,
  held: { SPY: [shares, spy], TLT: [200, tlt], VNQ: [100, vnq] },
  cash,
  typed: 0,
});
const FIRST = at('2026-11-26', [600, 95, 90], 1000); // $89,000
const SECOND = at('2026-12-06', [620, 93, 91], 6000); // $95,700

// Saved data is put in once, so a reload sees what the app itself saved.
async function open(
  page,
  {
    held = HELD,
    values,
    raw,
    typed = {},
    prices = ONE,
    plan = {},
    scenarios,
    late,
    lateFor = 'VNQ',
  } = {}
) {
  const quotes = Object.entries(prices).map(([t, price]) => [t, { price, asOf: TODAY }]);
  await mockPrices(page, CLOSES, undefined, { XYZ: null, ...Object.fromEntries(quotes) });
  if (late) {
    await page.route(`**/prices/${lateFor}.json`, async route => {
      await late;
      await route.fallback();
    });
  }
  const saved = {
    rpcompass_state: {
      tickers: ['SPY', 'TLT'],
      accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0, ...typed },
      currentHoldings: { Taxable: held },
      prefs: { sharesNoticeSeen: true },
      ...plan,
    },
    rpcompass_history: raw ?? (values && { values, paused: false, skipped: null }),
    rpcompass_scenarios: scenarios,
  };
  await page.addInitScript(
    entries => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      for (const [key, value] of Object.entries(entries)) {
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    },
    JSON.parse(JSON.stringify(saved))
  );
  await page.goto('/risk-parity-compass/');
}
const card = page => page.getByTestId('value-history');
const rows = page => card(page).locator('tbody tr');
const dots = page => card(page).locator('[data-part="dot"]');
const cash = page => page.locator('[id="cash-Taxable"]');
const showAll = page => card(page).getByText('Show every saved value').click();
const stored = page =>
  page.evaluate(() => JSON.parse(localStorage.getItem('rpcompass_history') ?? '{}').values ?? []);
const dates = async page => (await stored(page)).map(v => v.date);
// Long enough for prices to load and the app to have saved, had it been going to.
const settle = page => page.waitForTimeout(2500);

test.describe('Value over time', () => {
  test('shows the change since the first visit, split in two', async ({ page }) => {
    await open(page, { held: { ...HELD, CASH: 6000 }, values: [FIRST] });
    await expect(card(page)).toContainText('$95,700 on Dec 26, 2026');
    await expect(card(page)).toContainText('Up $6,700 since Nov 26, 2026');
    await expect(card(page)).toContainText(/From prices\s*\+\$1,700/);
    await expect(card(page)).toContainText(/From changes to your holdings\s*\+\$5,000/);
    await expect(card(page)).toContainText('deposits, withdrawals, trades and dividends');
    await expect(dots(page)).toHaveCount(2);
    const [first, last] = await dots(page).evaluateAll(all =>
      all.map(d => d.getBoundingClientRect().top)
    );
    expect(last).toBeLessThan(first);
  });

  test('adds up several visits, and lists each one', async ({ page }) => {
    await open(page, {
      held: { SPY: 105, TLT: 200, VNQ: 100, CASH: 2850 },
      prices: { SPY: 630, TLT: 92, VNQ: 91 },
      values: [FIRST, SECOND],
    });
    await expect(card(page)).toContainText('$96,500 on Dec 26, 2026');
    await expect(card(page)).toContainText('Up $7,500 since Nov 26, 2026');
    await expect(card(page)).toContainText(/From prices\s*\+\$2,500/);
    await expect(card(page)).toContainText(/holdings\s*\+\$5,000/);
    await showAll(page);
    await expect(rows(page)).toHaveCount(3);
    const cells = await rows(page).evaluateAll(all =>
      all.map(r => [...r.children].slice(0, 5).map(c => c.innerText.trim()))
    );
    expect(cells).toEqual([
      ['Dec 26, 2026', '$96,500', '+$800.00', '+$800.00', '$0.00'],
      ['Dec 6, 2026', '$95,700', '+$6,700', '+$1,700', '+$5,000'],
      ['Nov 26, 2026', '$89,000', '–', '–', '–'],
    ]);
    // Nov 26 to Dec 6 is 10 of the 30 days.
    const across = await card(page).evaluate(el => {
      const box = el.querySelector('[data-part="plot"]').getBoundingClientRect();
      return [...el.querySelectorAll('[data-part="dot"]')].map(d => {
        const { left, width } = d.getBoundingClientRect();
        return ((left + width / 2 - box.left) / box.width) * 100;
      });
    });
    [0, 33.33, 100].forEach((x, i) => expect(Math.abs(across[i] - x)).toBeLessThan(0.5));
  });

  test('says when the value has gone down', async ({ page }) => {
    await open(page, {
      held: { SPY: 100, TLT: 200, VNQ: 100 },
      prices: { SPY: 540, TLT: 97, VNQ: 85 },
      values: [FIRST],
    });
    await expect(card(page)).toContainText('Down $7,100 since Nov 26, 2026');
    await expect(card(page)).toContainText(/From prices\s*−\$6,100/);
    await expect(card(page)).toContainText(/holdings\s*−\$1,000/);
  });

  test('counts a holding sold since the last visit, listed nowhere else', async ({ page }) => {
    await open(page, { held: { SPY: 100, TLT: 200, CASH: 10100 }, values: [FIRST] });
    await expect(card(page)).toContainText(/From prices\s*\+\$1,700/);
    await expect(card(page)).toContainText(/holdings\s*\$0\.00/);
    await expect(page.locator('#panel-holdings')).not.toContainText('VNQ');
  });

  test('saves the first value, and one a day with the last total', async ({ page }) => {
    await open(page, { prices: { SPY: 600, TLT: 95, VNQ: 90 } });
    await expect(card(page)).toContainText('Saved $89,000 on Dec 26, 2026.');
    await expect(dots(page)).toHaveCount(0);
    await cash(page).fill('2000');
    await expect(card(page)).toContainText('Saved $90,000');
    await cash(page).fill('3000');
    await expect(card(page)).toContainText('Saved $91,000');
    expect(await stored(page)).toEqual([at(TODAY, [600, 95, 90], 3000)]);
    await page.reload();
    await expect(card(page)).toContainText('Saved $91,000');
  });

  for (const [name, options, reason] of [
    ['a holding has no price', { held: { ...HELD, XYZ: 5 } }, 'XYZ has no price'],
    [
      'the examples are in use',
      { held: {}, typed: { Taxable: 50000, [TRAD]: 30000, 'Roth IRA': 20000 } },
      'example balances are never saved',
    ],
    [
      'a balance may be an example',
      { typed: { [TRAD]: 30000 } },
      'until you say whether your typed balances are yours',
    ],
    ['nothing is entered', { held: {} }, 'Enter your shares, cash or balances'],
  ]) {
    test(`saves nothing while ${name}, and says why`, async ({ page }) => {
      await open(page, options);
      await expect(card(page)).toContainText(reason);
      await settle(page);
      expect(await stored(page)).toEqual([]);
    });
  }

  test('waits for the last price, so a total is never too low', async ({ page }) => {
    let release;
    const late = new Promise(resolve => (release = resolve));
    await open(page, { late });
    await settle(page);
    expect(await stored(page)).toEqual([]);
    release();
    await expect.poll(() => stored(page)).toEqual([at(TODAY, [620, 93, 91], 1000)]);
  });

  test('pauses for a scenario until I say the holdings are mine', async ({ page }) => {
    const base = { tickers: ['SPY', 'TLT'], accounts: { Taxable: 0, [TRAD]: 0, 'Roth IRA': 0 } };
    await open(page, {
      values: [FIRST],
      scenarios: [
        { ...base, name: 'same', timestamp: 1, currentHoldings: { Taxable: HELD } },
        { ...base, name: 'what if', timestamp: 2, currentHoldings: { Taxable: { SPY: 500 } } },
      ],
    });
    await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
    const load = page.getByRole('button', { name: 'Load', exact: true });
    await load.first().click();
    await expect(card(page)).not.toContainText('Saving is paused');
    const before = await stored(page);
    await load.last().click();
    await expect(page.getByTestId('total-value')).toHaveText('$310,000');
    await expect(card(page)).toContainText('Saving is paused');
    await page.reload();
    await expect(card(page)).toContainText('Saving is paused');
    await settle(page);
    expect(await stored(page)).toEqual(before);
    await card(page).getByRole('button', { name: 'These are my holdings' }).click();
    await expect(card(page)).toContainText('$310,000 on Dec 26, 2026');
    await expect(card(page)).not.toContainText('Saving is paused');
  });

  test('deletes one value, and does not save today again', async ({ page }) => {
    await open(page, { values: [FIRST, SECOND] });
    await showAll(page);
    await expect(rows(page)).toHaveCount(3);
    await card(page).getByRole('button', { name: 'Delete the value for Dec 6, 2026' }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(
      card(page).getByRole('button', { name: 'Delete the value for Nov 26, 2026' })
    ).toBeFocused();
    await card(page).getByRole('button', { name: 'Delete the value for Dec 26, 2026' }).click();
    await expect.poll(() => dates(page)).toEqual([FIRST.date]);
    await page.reload();
    await expect(card(page)).toContainText('Saved $89,000 on Nov 26, 2026.');
    await settle(page);
    expect(await dates(page)).toEqual([FIRST.date]);
  });

  test('does not bring back a value deleted before prices arrive', async ({ page }) => {
    let release;
    const late = new Promise(resolve => (release = resolve));
    await open(page, { values: [FIRST, at(TODAY, [620, 93, 91], 1000)], late, lateFor: '*' });
    await showAll(page);
    await card(page).getByRole('button', { name: 'Delete the value for Dec 26, 2026' }).click();
    release();
    await expect(page.getByTestId('total-value')).toHaveText('$90,700');
    await settle(page);
    expect(await dates(page)).toEqual([FIRST.date]);
    await card(page).getByRole('button', { name: 'Delete all' }).click();
    await card(page).getByRole('button', { name: 'Yes, delete all 1' }).click();
    await settle(page);
    expect(await stored(page)).toEqual([]);
  });

  test('deletes everything only after a second press', async ({ page }) => {
    await open(page, { values: [FIRST, SECOND] });
    await showAll(page);
    await expect(rows(page)).toHaveCount(3);
    await card(page).getByRole('button', { name: 'Delete all' }).click();
    await card(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(rows(page)).toHaveCount(3);
    await card(page).getByRole('button', { name: 'Delete all' }).click();
    await card(page).getByRole('button', { name: 'Yes, delete all 3' }).click();
    await expect(card(page)).toContainText('Nothing is saved');
    await settle(page);
    expect(await stored(page)).toEqual([]);
  });

  test('keeps what another tab saved', async ({ page, context }) => {
    await open(page, { values: [FIRST] });
    await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
    const other = await context.newPage();
    await other.goto('/risk-parity-compass/prices/index.json');
    const later = at('2026-12-28', [640, 93, 91], 1000);
    await other.evaluate(v => {
      const h = JSON.parse(localStorage.getItem('rpcompass_history'));
      localStorage.setItem('rpcompass_history', JSON.stringify({ ...h, values: [...h.values, v] }));
    }, later);
    await expect(card(page)).toContainText('on Dec 28, 2026');
    await cash(page).fill('7000');
    await settle(page);
    expect((await stored(page)).at(-1)).toEqual(later);
  });

  test('keeps the holdings when the history is damaged', async ({ page }) => {
    await open(page, { raw: '{nope' });
    await expect(page.getByTestId('total-value')).toHaveText('$90,700');
    await expect(page.getByTestId('damage-notice')).toContainText('value history');
    await page.getByTestId('damage-notice').getByRole('button', { name: 'Dismiss' }).click();
    await expect.poll(() => dates(page)).toEqual([TODAY]);
    await page.reload();
    await expect(page.getByTestId('total-value')).toHaveText('$90,700');
    await expect(page.getByTestId('damage-notice')).toHaveCount(0);
  });

  test('has every figure as text, with no accessibility violations', async ({ page }) => {
    await open(page, { values: [FIRST, SECOND] });
    await expect(dots(page)).toHaveCount(3);
    await showAll(page);
    await expect(card(page).locator('[data-part="chart"]')).toHaveAttribute('aria-hidden', 'true');
    const table = card(page).getByRole('table', { name: 'Every saved value' });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Date',
      'Total',
      'Change',
      'From prices',
      'From holdings',
      'Delete',
    ]);
    await expect(table.getByRole('rowheader')).toHaveCount(3);
    const { violations } = await new AxeBuilder({ page })
      .include('[data-testid="value-history"]')
      .analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
    [700, 1.3],
  ]) {
    test(`fits a screen ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, {
        held: { SPY: 2000, TLT: 200, VNQ: 100, CASH: 1000 },
        values: [at('2026-11-26', [600, 95, 90], 1000, 1900), SECOND],
        plan: { prefs: { sharesNoticeSeen: true, fontScale } },
      });
      await expect(card(page)).toContainText('$1,268,700 on Dec 26, 2026');
      await showAll(page);
      await expect(rows(page)).toHaveCount(3);
      const table = card(page).getByRole('table');
      await expect(table.getByRole('columnheader')).toHaveCount(6);
      await expect(table.getByRole('rowheader')).toHaveCount(3);
      const problems = await card(page).evaluate(el => {
        const found = [];
        const edge = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth) found.push('card scrolls sideways');
        if (edge.right > window.innerWidth) found.push('card is off screen');
        for (const wrap of el.querySelectorAll('[data-part="table"]')) {
          if (wrap.scrollWidth > wrap.clientWidth) found.push('table scrolls sideways');
        }
        const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          // The headings are only for screen readers when each row is stacked.
          const heading = texts.currentNode.parentElement.closest('thead');
          if (heading?.getBoundingClientRect().height < 2) continue;
          for (const { 0: word, index } of texts.currentNode.data.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(texts.currentNode, index);
            range.setEnd(texts.currentNode, index + word.length);
            const boxes = [...range.getClientRects()];
            if (boxes.length > 1) found.push(`split: ${word}`);
            if (boxes.some(b => b.right > edge.right)) found.push(`outside: ${word}`);
          }
        }
        return found;
      });
      expect(problems).toEqual([]);
    });
  }
});

// A plan worth $5,200 at case 1's prices, and what it was worth before: $5,000.
const THEIRS = { date: '2026-12-01', held: { SPY: [5, 600] }, cash: 2000, typed: 0 };
const importFile = (page, history, held = { SPY: 5, CASH: 2100 }) =>
  page.getByLabel('Import plan file').setInputFiles({
    name: 'plan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        app: 'risk-parity-compass',
        schemaVersion: 2,
        state: { tickers: ['SPY'], currentHoldings: { Taxable: held } },
        history,
      })
    ),
  });
const press = (page, name) => card(page).getByRole('button', { name }).click();
const paused = page => card(page).getByText('Saving is paused, because');
const asking = page => card(page).getByText('each have a value history');

test.describe('Value history in plan files', () => {
  test('comes back from an exported plan after the browser is cleared', async ({ page }) => {
    await open(page, { held: { ...HELD, CASH: 6000 }, values: [FIRST] });
    await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
    const before = await stored(page);
    await expect(
      page.getByText('Includes your value history, purchase lots and tax rates.')
    ).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export plan' }).click(),
    ]);
    const buffer = await readFile(await download.path());
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(card(page)).not.toContainText('$95,700');
    await page
      .getByLabel('Import plan file')
      .setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer });
    await expect(card(page)).toContainText('$95,700 on Dec 26, 2026');
    await expect(card(page)).toContainText('Up $6,700 since Nov 26, 2026');
    await settle(page);
    expect(await stored(page)).toEqual(before);
    await expect(paused(page)).toHaveCount(0);
    await expect(asking(page)).toHaveCount(0);
    // Saving goes on: $1,000 more cash is in today's value.
    await cash(page).fill('7000');
    await expect(card(page)).toContainText('$96,700 on Dec 26, 2026');
  });

  test("pauses, and keeps this browser's, when the file has none", async ({ page }) => {
    await open(page, { values: [FIRST] });
    await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
    const before = await stored(page);
    await importFile(page, undefined);
    await expect(page.getByTestId('total-value')).toHaveText('$5,200');
    await expect(paused(page)).toBeVisible();
    await expect(asking(page)).toHaveCount(0);
    await settle(page);
    expect(await stored(page)).toEqual(before);
  });

  test.describe('when both have one', () => {
    let before;
    test.beforeEach(async ({ page }) => {
      await open(page, { values: [FIRST] });
      await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
      before = await stored(page);
      await importFile(page, { values: [THEIRS] });
      await expect(page.getByTestId('total-value')).toHaveText('$5,200');
      await expect(asking(page)).toBeVisible();
      await settle(page);
      expect(await stored(page)).toEqual(before);
    });

    test('says so beside the import button, and in the card', async ({ page }) => {
      await expect(page.getByText('choose which value history to keep')).toBeVisible();
      await expect(card(page)).toContainText('This browser: 2 values, latest Dec 26, 2026');
      await expect(card(page)).toContainText('The file: 1 value, latest Dec 1, 2026');
      const { violations } = await new AxeBuilder({ page })
        .include('[data-testid="value-history"]')
        .analyze();
      expect(violations).toEqual([]);
    });

    test("keeps this browser's, still paused", async ({ page }) => {
      await press(page, "Keep this browser's");
      await expect(asking(page)).toHaveCount(0);
      await expect(paused(page)).toBeVisible();
      await expect(card(page).getByText('Value over time')).toBeFocused();
      await settle(page);
      expect(await stored(page)).toEqual(before);
    });

    test("uses the file's, and goes on saving", async ({ page }) => {
      await press(page, "Use the file's");
      await expect(card(page)).toContainText('$5,200 on Dec 26, 2026');
      // 5 shares x $20 from prices, and $100 more cash.
      await expect(card(page)).toContainText('Up $200.00 since Dec 1, 2026');
      await expect(card(page)).toContainText(/From prices\s*\+\$100\.00/);
      await expect(asking(page)).toHaveCount(0);
      await expect(paused(page)).toHaveCount(0);
      await expect.poll(() => dates(page)).toEqual([THEIRS.date, TODAY]);
    });

    test("keeps this browser's, paused, after a reload without choosing", async ({ page }) => {
      await page.reload();
      await expect(paused(page)).toBeVisible();
      await expect(asking(page)).toHaveCount(0);
      await settle(page);
      expect(await stored(page)).toEqual(before);
    });

    test("drops the first file's when a second file has none", async ({ page }) => {
      await importFile(page, undefined, { SPY: 1 });
      await expect(page.getByTestId('total-value')).toHaveText('$620.00');
      await expect(asking(page)).toHaveCount(0);
      await expect(paused(page)).toBeVisible();
      expect(await stored(page)).toEqual(before);
    });
  });

  test("stays paused with the file's when a scenario was loaded before choosing", async ({
    page,
  }) => {
    const scenario = {
      name: 'What if',
      timestamp: 1,
      tickers: ['SPY'],
      currentHoldings: { Taxable: { SPY: 1 } },
    };
    await open(page, { values: [FIRST], scenarios: [scenario] });
    await expect.poll(() => dates(page)).toEqual([FIRST.date, TODAY]);
    await importFile(page, { values: [THEIRS] });
    await expect(asking(page)).toBeVisible();
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(page.getByTestId('total-value')).toHaveText('$620.00');
    await press(page, "Use the file's");
    await expect(paused(page)).toBeVisible();
    await settle(page);
    expect(await stored(page)).toEqual([THEIRS]);
  });

  test('imports the plan and the readable values of a damaged history', async ({ page }) => {
    await open(page, { held: {}, plan: { tickers: ['SPY'] } });
    await importFile(page, { values: [THEIRS, { date: '2026-12-02', held: 'x' }] });
    await expect(page.getByTestId('total-value')).toHaveText('$5,200');
    await expect.poll(() => dates(page)).toEqual([THEIRS.date, TODAY]);
    await expect(paused(page)).toHaveCount(0);
  });
});
