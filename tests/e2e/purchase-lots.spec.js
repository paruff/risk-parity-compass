import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFile } from 'node:fs/promises';
import { mockPrices } from './helpers/mockPrices.js';

// Figures are from docs/changes/74-purchase-lots/spec.md.
const CLOSES = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i * 0.1) * 5);
const OLD = { bought: '2019-03-15', shares: 40, cost: 11200 };
const NEW = { bought: '2026-08-10', shares: 60, cost: 38400 };
const BOTH = { SPY: [OLD, NEW] };

// Saved data is put in once, so a reload sees what the app itself saved.
async function open(page, { held = { SPY: 100 }, plan = {}, scenarios = [] } = {}) {
  await page.clock.setFixedTime(new Date('2026-12-26T18:00:00Z'));
  const quote = price => ({ price, asOf: '2026-12-26' });
  await mockPrices(page, CLOSES, undefined, { SPY: quote(620), TLT: quote(93), VNQ: quote(91) });
  await page.addInitScript(
    ([state, saved]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rpcompass_state', JSON.stringify(state));
      localStorage.setItem('rpcompass_scenarios', JSON.stringify(saved));
    },
    [
      {
        tickers: ['SPY', 'TLT'],
        accounts: { Taxable: 0, 'Traditional IRA / 401k': 0, 'Roth IRA': 0 },
        currentHoldings: { Taxable: held },
        prefs: { sharesNoticeSeen: true },
        ...plan,
      },
      scenarios,
    ]
  );
  await page.goto('/risk-parity-compass/');
}
const section = page => page.getByTestId('purchase-lots');
const heading = page => section(page).locator('summary');
const fund = (page, ticker) => section(page).getByRole('group', { name: `${ticker} lots` });
const rows = (page, ticker) => fund(page, ticker).locator('tbody tr');
const question = page => page.getByTestId('lots-question');
const box = (page, name) => section(page).getByLabel(name, { exact: true });
const press = (page, name) => section(page).getByRole('button', { name, exact: true }).click();
const stored = page =>
  page.evaluate(() => JSON.parse(localStorage.getItem('rpcompass_state')).lots ?? {});
async function add(page, ticker, bought, shares, cost) {
  await box(page, 'Ticker').fill(ticker);
  await box(page, 'Date bought').fill(bought);
  await box(page, 'Shares').fill(shares);
  await box(page, 'Total cost ($)').fill(cost);
  await press(page, 'Add lot');
}
const importFile = (page, saved = {}) =>
  page.getByLabel('Import plan file').setInputFiles({
    name: 'plan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        app: 'risk-parity-compass',
        schemaVersion: 2,
        state: { tickers: ['SPY'], currentHoldings: { Taxable: { SPY: 5 } }, ...saved },
      })
    ),
  });
const TLT_LOT = { bought: '2021-06-15', shares: 200, cost: 28000 };

test.describe('Purchase lots', () => {
  test('adds lots, compares them with the shares, and keeps them', async ({ page }) => {
    await open(page);
    await expect(heading(page)).toHaveText('Purchase lots (optional)');
    await heading(page).click();
    await expect(fund(page, 'SPY')).toContainText('No lots yet.');
    await add(page, 'spy', '2026-08-10', '60', '$38,400');
    await expect(fund(page, 'SPY')).toContainText('Lots cover 60 of your 100 shares.');
    await expect(heading(page)).toHaveText("Purchase lots: 1 fund doesn't match your shares");
    await expect(box(page, 'Date bought')).toBeFocused();
    await expect(section(page).getByTestId('lot-message')).toHaveText(
      'Added 60 SPY bought Aug 10, 2026.'
    );
    await add(page, 'SPY', '2019-03-15', '40', '11200');
    await expect(fund(page, 'SPY')).toContainText('Matches your 100 shares.');
    await page.reload();
    await expect(heading(page)).toHaveText('Purchase lots (optional)');
    await heading(page).click();
    const cells = await rows(page, 'SPY').evaluateAll(all =>
      all.map(r => [...r.children].slice(0, 4).map(c => c.innerText.trim()))
    );
    expect(cells).toEqual([
      ['Mar 15, 2019', '40', '$280.00', '$11,200.00'],
      ['Aug 10, 2026', '60', '$640.00', '$38,400.00'],
    ]);
    expect(await stored(page)).toEqual(BOTH);
  });

  test('says when lots have more shares than are held', async ({ page }) => {
    await open(page, { plan: { lots: { ...BOTH, TLT: [TLT_LOT] } } });
    await expect(heading(page)).toHaveText("Purchase lots: 1 fund doesn't match your shares");
    await heading(page).click();
    // TLT was sold, but its lots are still here.
    await expect(fund(page, 'TLT')).toContainText('Lots have 200 more shares than you hold.');
    await page.locator('[id="holding-Taxable-SPY"]').fill('80');
    await expect(fund(page, 'SPY')).toContainText(
      'Lots have 20 more shares than you hold. If you sold some, update them here.'
    );
    await expect(heading(page)).toHaveText("Purchase lots: 2 funds don't match your shares");
  });

  test('edits a lot, and can be cancelled', async ({ page }) => {
    await open(page, { plan: { lots: BOTH } });
    await heading(page).click();
    const edit = 'Edit the 60 SPY shares bought Aug 10, 2026';
    await press(page, edit);
    await expect(box(page, 'Date bought')).toBeFocused();
    await expect(box(page, 'Shares')).toHaveValue('60');
    await box(page, 'Shares').fill('1');
    await press(page, 'Cancel');
    await expect(box(page, 'Shares')).toHaveValue('');
    expect(await stored(page)).toEqual(BOTH);

    await press(page, edit);
    await box(page, 'Shares').fill('10');
    await box(page, 'Total cost ($)').fill('6400');
    await press(page, 'Save lot');
    await expect(rows(page, 'SPY')).toHaveCount(2);
    await expect(fund(page, 'SPY')).toContainText('Lots cover 50 of your 100 shares.');
    await expect(fund(page, 'SPY').getByText('SPY', { exact: true })).toBeFocused();
    expect(await stored(page)).toEqual({ SPY: [OLD, { ...NEW, shares: 10, cost: 6400 }] });
  });

  test('deletes lots, and moves focus to what is left', async ({ page }) => {
    await open(page, { plan: { lots: { ...BOTH, TLT: [TLT_LOT] } } });
    await heading(page).click();
    await press(page, 'Delete the 40 SPY shares bought Mar 15, 2019');
    await expect(rows(page, 'SPY')).toHaveCount(1);
    await expect(
      section(page).getByRole('button', { name: 'Delete the 60 SPY shares bought Aug 10, 2026' })
    ).toBeFocused();
    await press(page, 'Delete the 60 SPY shares bought Aug 10, 2026');
    await expect(fund(page, 'SPY')).toContainText('No lots yet.');
    await expect(fund(page, 'SPY').getByText('SPY', { exact: true })).toBeFocused();
    await press(page, 'Delete the 200 TLT shares bought Jun 15, 2021');
    await expect(fund(page, 'TLT')).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    expect(await stored(page)).toEqual({});
  });

  test('explains each mistake beside its box, and adds nothing', async ({ page }) => {
    await open(page);
    await heading(page).click();
    await add(page, 'CASH', '2026-12-27', '0', '-5');
    for (const [name, message] of [
      ['Ticker', 'Enter a fund, such as SPY.'],
      ['Date bought', 'This date is in the future.'],
      ['Shares', 'Enter a number above 0.'],
      ['Total cost ($)', 'Enter the cost of the whole lot, $0 or more.'],
    ]) {
      await expect(box(page, name)).toHaveAccessibleDescription(message);
      await expect(box(page, name)).toHaveAttribute('aria-invalid', 'true');
    }
    await expect(box(page, 'Ticker')).toBeFocused();
    expect(await stored(page)).toEqual({});
    await add(page, 'SPY', '2026-12-26', '100', '0');
    await expect(fund(page, 'SPY')).toContainText('Matches your 100 shares.');
    await expect(section(page).locator('[aria-invalid="true"]')).toHaveCount(0);
  });

  test('leaves lots alone when a scenario is loaded', async ({ page }) => {
    const scenario = {
      name: 'What if',
      timestamp: 1,
      tickers: ['SPY'],
      currentHoldings: { Taxable: { SPY: 500 } },
    };
    await open(page, { plan: { lots: BOTH }, scenarios: [scenario] });
    await heading(page).click();
    await expect(fund(page, 'SPY')).toContainText('Matches your 100 shares.');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(fund(page, 'SPY')).toContainText('Lots cover 100 of your 500 shares.');
    await expect(question(page)).toHaveCount(0);
    expect(await stored(page)).toEqual(BOTH);
  });

  test('opens a plan that has no taxable account', async ({ page }) => {
    await open(page, { plan: { currentHoldings: { 'Roth IRA': { SPY: 10 } } } });
    await expect(page.getByTestId('total-value')).toHaveText('$6,200');
    await expect(heading(page)).toHaveText('Purchase lots (optional)');
  });

  test('keeps the holdings and other lots when one is damaged', async ({ page }) => {
    await open(page, { plan: { lots: { SPY: [OLD, { bought: 'x' }] } } });
    await expect(page.getByTestId('total-value')).toHaveText('$62,000');
    await expect(page.getByTestId('damage-notice')).toContainText('purchase lots');
    expect(await stored(page)).toEqual({ SPY: [OLD] });
  });
});

const paste = (page, text) =>
  box(page, 'Paste many lots').evaluate((el, pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', pasted);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);
const result = page => section(page).getByTestId('lots-pasted');

test.describe('Pasting purchase lots', () => {
  const SPY_ROWS = 'SPY\t3/15/2019\t40\t$11,200.00\nSPY\t8/10/2026\t60\t$38,400.00';

  test('replaces the funds it can read, and says what it did', async ({ page }) => {
    await open(page, { held: { SPY: 100, TLT: 200 }, plan: { lots: { SPY: [NEW] } } });
    await heading(page).click();
    await paste(page, `${SPY_ROWS}\nTLT\t6/15/2021\t150\t$21,000.00\nTLT\tVarious\t50\t$7,000.00`);
    await expect(result(page)).toContainText('SPY: 1 lot replaced with 2.');
    await expect(result(page)).toContainText('TLT Various 50 $7,000.00 (not a date)');
    await expect(result(page)).toContainText("TLT: not changed, because a row can't be read.");
    await expect(fund(page, 'SPY')).toContainText('Matches your 100 shares.');
    await expect(fund(page, 'TLT')).toContainText('No lots yet.');
    expect(await stored(page)).toEqual(BOTH);
  });

  test('makes no duplicates when pasted twice, and undoes the last paste', async ({ page }) => {
    await open(page);
    await heading(page).click();
    await paste(page, SPY_ROWS);
    await expect(result(page)).toContainText('SPY: 2 lots added.');
    await paste(page, SPY_ROWS);
    await expect(result(page)).toContainText('SPY: 2 lots replaced with 2.');
    await expect(rows(page, 'SPY')).toHaveCount(2);
    await paste(page, 'SPY,2021-06-15,5,2000');
    await expect(rows(page, 'SPY')).toHaveCount(1);
    await press(page, 'Undo');
    await expect(rows(page, 'SPY')).toHaveCount(2);
    await expect(result(page)).toBeEmpty();
    await expect(box(page, 'Paste many lots')).toBeFocused();
    expect(await stored(page)).toEqual(BOTH);
  });

  test('offers Undo after a visit to another tab, until lots change', async ({ page }) => {
    await open(page, { plan: { lots: BOTH } });
    await heading(page).click();
    await paste(page, 'SPY,2021-06-15,5,2000');
    await page.getByRole('tab', { name: 'Trades' }).click();
    await page.getByRole('tab', { name: 'Current Holdings' }).click();
    await heading(page).click();
    await expect(section(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    await add(page, 'SPY', '2026-08-10', '60', '38400');
    await expect(section(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);

    await paste(page, 'SPY,2021-06-15,5,2000');
    await expect(section(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    await importFile(page, { lots: { TLT: [TLT_LOT] } });
    await expect(fund(page, 'TLT')).toBeVisible();
    await expect(section(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);
  });

  test('says so when nothing can be read', async ({ page }) => {
    await open(page, { plan: { lots: BOTH } });
    await heading(page).click();
    await paste(page, 'hello there');
    await expect(result(page)).toContainText('No lots added.');
    await expect(result(page)).toContainText('hello there (not a ticker)');
    await expect(section(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);
    expect(await stored(page)).toEqual(BOTH);
  });
});

test.describe('Purchase lots in plan files', () => {
  test('come back from an exported plan after the browser is cleared', async ({ page }) => {
    await open(page, { plan: { lots: BOTH, sellFirst: 'highest' } });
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
    await expect(page.getByTestId('damage-notice')).toHaveCount(0);
    await expect.poll(() => stored(page)).toEqual({});
    await page
      .getByLabel('Import plan file')
      .setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer });
    await expect.poll(() => stored(page)).toEqual(BOTH);
    await expect(question(page)).toHaveCount(0);
    const order = await page.evaluate(
      () => JSON.parse(localStorage.getItem('rpcompass_state')).sellFirst
    );
    expect(order).toBe('highest');
  });

  test("the file's replace mine, without the ones that can't be read", async ({ page }) => {
    await open(page, { plan: { lots: BOTH } });
    await importFile(page, { lots: { TLT: [TLT_LOT, { shares: 'x' }] } });
    await expect(
      page.getByText('1 purchase lot could not be read and was left out.')
    ).toBeVisible();
    await expect(page.getByTestId('total-value')).toHaveText('$3,100');
    await expect.poll(() => stored(page)).toEqual({ TLT: [TLT_LOT] });
    await expect(question(page)).toHaveCount(0);
  });

  test('a file without lots asks nothing when there are none here', async ({ page }) => {
    await open(page);
    await importFile(page);
    await expect(page.getByText('Plan imported.', { exact: true })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });

  test.describe('a file without lots, when there are some here', () => {
    test.beforeEach(async ({ page }) => {
      await open(page, { plan: { lots: BOTH } });
      await importFile(page);
      await expect(page.getByTestId('total-value')).toHaveText('$3,100');
      await expect(question(page)).toContainText('has no purchase lots');
      await expect(page.getByText('choose whether to keep your purchase lots')).toBeVisible();
      expect(await stored(page)).toEqual(BOTH);
    });

    test('keeps them', async ({ page }) => {
      await question(page).getByRole('button', { name: 'Keep my lots' }).click();
      await expect(question(page)).toHaveCount(0);
      await expect(heading(page)).toBeFocused();
      await page.reload();
      await expect(page.getByTestId('total-value')).toHaveText('$3,100');
      await expect(question(page)).toHaveCount(0);
      expect(await stored(page)).toEqual(BOTH);
    });

    test('removes them', async ({ page }) => {
      await question(page).getByRole('button', { name: 'Remove them' }).click();
      await expect(question(page)).toHaveCount(0);
      await expect(heading(page)).toHaveText('Purchase lots (optional)');
      await expect.poll(() => stored(page)).toEqual({});
    });

    test('asks again after a reload, until a file has lots', async ({ page }) => {
      await page.reload();
      await expect(question(page)).toBeVisible();
      expect(await stored(page)).toEqual(BOTH);
      await importFile(page, { lots: { TLT: [TLT_LOT] } });
      await expect(question(page)).toHaveCount(0);
      await expect.poll(() => stored(page)).toEqual({ TLT: [TLT_LOT] });
    });

    test('is not asked again about lots added after deleting the old ones', async ({ page }) => {
      await heading(page).click();
      await press(page, 'Delete the 40 SPY shares bought Mar 15, 2019');
      await press(page, 'Delete the 60 SPY shares bought Aug 10, 2026');
      await expect(question(page)).toHaveCount(0);
      await add(page, 'SPY', '2026-08-10', '5', '3200');
      await expect(fund(page, 'SPY')).toContainText('Matches your 5 shares.');
      await expect(question(page)).toHaveCount(0);
    });
  });
});

test.describe('Purchase lots on any screen', () => {
  const lots = {
    SPY: [
      { bought: '2019-03-15', shares: 4000.1234, cost: 1120034.55 },
      { bought: '2026-08-10', shares: 1060.5, cost: 678720 },
    ],
  };
  test('has no accessibility violations, with the question and errors showing', async ({
    page,
  }) => {
    await open(page, { held: { SPY: 100, TLT: 5 }, plan: { lots, lotsToCheck: true } });
    await expect(question(page)).toBeVisible();
    await heading(page).click();
    await paste(page, 'SPY,2019-03-15,40,11200\nSPY,2026-08-10,60,38400\nTLT,Various,5,100');
    await expect(result(page)).toContainText('replaced');
    await press(page, 'Add lot');
    const table = fund(page, 'SPY').getByRole('table', { name: 'SPY lots' });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Bought',
      'Shares',
      'Cost per share',
      'Total cost',
      'Change',
    ]);
    await expect(table.getByRole('rowheader')).toHaveCount(2);
    const { violations } = await new AxeBuilder({ page }).include('#panel-holdings').analyze();
    expect(violations).toEqual([]);
  });

  for (const [width, fontScale] of [
    [360, 1],
    [390, 1.3],
    [820, 1.3],
  ]) {
    test(`fits a screen ${width}px wide at ${fontScale * 100}% text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const prefs = { sharesNoticeSeen: true, fontScale };
      await open(page, { plan: { lots, lotsToCheck: true, prefs } });
      await expect(question(page)).toBeVisible();
      await heading(page).click();
      await expect(rows(page, 'SPY')).toHaveCount(2);
      await expect(fund(page, 'SPY')).toContainText('$1,120,034.55');
      await paste(page, 'VNQ\t3/15/2019\t40\t11,200\nTLT\tVarious\t1,234.5678\t$1,120,034.55');
      await expect(result(page)).toContainText('VNQ: 1 lot added.');
      const problems = await section(page).evaluate(el => {
        const found = [];
        const edge = el.getBoundingClientRect();
        if (edge.right > window.innerWidth) found.push('off screen');
        for (const part of [el, ...el.querySelectorAll('*')]) {
          const { overflowX } = getComputedStyle(part);
          if (overflowX === 'auto' && part.scrollWidth > part.clientWidth) found.push('scrolls');
          if (part.matches('button, input') && part.getBoundingClientRect().height < 44) {
            found.push(`small: ${part.textContent || part.id}`);
          }
        }
        const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (texts.nextNode()) {
          const headings = texts.currentNode.parentElement.closest('thead');
          if (headings?.getBoundingClientRect().height < 2) continue;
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
