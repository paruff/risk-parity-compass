// @vitest-environment node
import { expect, it } from 'vitest';
import { findBrokenLinks, findStageProblems, pathLookup } from './check-docs.mjs';

const exists = p => ['docs/spec.md', 'Known Limitations.md'].includes(p);
const broken = text => findBrokenLinks({ 'docs/a.md': text }, exists).map(b => b.target);
const D = 'docs/changes/69-derive-balances';
const accepted = '**Status:** Accepted';
const draft = '**Status:** Draft';

it('reports missing links and backticked docs paths', () => {
  expect(broken('[x](gone.md) `docs/plan.md`')).toEqual(['gone.md', 'docs/plan.md']);
});

it('resolves relative links, anchors and encoded spaces', () => {
  expect(
    broken('[a](spec.md#3) [b](../Known%20Limitations.md#data-source) `docs/spec.md`')
  ).toEqual([]);
});

it('skips web links, anchors and placeholders', () => {
  expect(broken('[a](https://x.y) [b](#top) `docs/changes/<issue>-<name>/` `docs/*.md`')).toEqual(
    []
  );
});

it('accepts a folder that stops at intent, and ignores the template and README', () => {
  expect(
    findStageProblems({
      [`${D}/intent.md`]: draft,
      'docs/changes/_template/plan.md': draft,
      'docs/changes/README.md': '',
    })
  ).toEqual([]);
});

it('accepts a plan whose earlier stages are accepted', () => {
  expect(
    findStageProblems({
      [`${D}/intent.md`]: accepted,
      [`${D}/spec.md`]: accepted,
      [`${D}/plan.md`]: draft,
    })
  ).toEqual([]);
});

it.each([
  ['draft intent', { [`${D}/intent.md`]: draft, [`${D}/spec.md`]: accepted }],
  ['no status line', { [`${D}/intent.md`]: '# x', [`${D}/spec.md`]: accepted }],
  ['missing spec', { [`${D}/intent.md`]: accepted, [`${D}/plan.md`]: accepted }],
  ['bad name', { 'docs/changes/Share_Portfolio/intent.md': accepted }],
])('reports one problem: %s', (_, files) => {
  expect(findStageProblems(files)).toHaveLength(1);
});

it('ignores links inside code, but still checks backticked docs paths outside fences', () => {
  const fence = '```js\nhandlers[type](event); // `docs/gone.md`\n```\n';
  expect(broken(`${fence}\`[a](nope.md)\` \`docs/plan.md\``)).toEqual(['docs/plan.md']);
});

it('reports a malformed percent sign instead of crashing', () => {
  expect(broken('[a](100%.md)')).toEqual(['100%.md']);
});

it('lets a change folder name docs it creates or deletes, but still checks its links', () => {
  const docs = { [`${D}/plan.md`]: 'Delete `docs/plan.md`. [x](gone.md)' };
  expect(findBrokenLinks(docs, exists).map(b => b.target)).toEqual(['gone.md']);
});

it('looks paths up by exact case and includes folders', () => {
  const has = pathLookup(['docs/changes/README.md']);
  expect(['docs/changes/README.md', 'docs/changes/', 'docs', '.'].map(has)).toEqual([
    true,
    true,
    true,
    true,
  ]);
  expect(['docs/changes/readme.md', 'docs/gone/'].map(has)).toEqual([false, false]);
});

it.each([
  ['parentheses in the file name', '[a](notes(1).md)'],
  ['a query', '[a](spec.md?plain=1#3)'],
  ['a leading slash, meaning the repository root', '[a](/docs/spec.md)'],
  ['a backticked path with a section', '`docs/spec.md#3`'],
  ['a backticked path with a line number', '`docs/spec.md:42` `docs/spec.md:42-51`'],
  ['a footnote', '[^1]: gone.md'],
])('does not report a link with %s', (_, text) => {
  const has = p => ['docs/spec.md', 'docs/notes(1).md'].includes(p);
  expect(findBrokenLinks({ 'docs/a.md': text }, has)).toEqual([]);
});

it.each([
  ['a reference definition', '[a][ref]\n\n[ref]: gone.md', 'gone.md'],
  ['an HTML link', '<a href="gone.md">a</a>', 'gone.md'],
  ['an HTML image', '<img alt="a" src="gone.png">', 'gone.png'],
  ['a link in angle brackets', '[a](<gone file.md>)', 'gone file.md'],
  ['a backticked path with a space', '`docs/gone file.md`', 'docs/gone file.md'],
])('reports a missing target in %s', (_, text, target) => {
  expect(broken(text)).toEqual([target]);
});

it('finds an existing path that contains a space', () => {
  expect(broken('[a](<../Known Limitations.md>)\n\n[b]: ../Known%20Limitations.md')).toEqual([]);
});

it('says what the status line must be when it has extra text', () => {
  const files = { [`${D}/intent.md`]: `${accepted} (2026-12-26)`, [`${D}/spec.md`]: draft };
  expect(findStageProblems(files)).toEqual([
    `${D}/spec.md: needs an accepted intent.md first (its status line must be exactly "${accepted}")`,
  ]);
});

it('ignores a status line inside a code block', () => {
  const files = { [`${D}/intent.md`]: `\`\`\`\n${accepted}\n\`\`\`\n`, [`${D}/spec.md`]: draft };
  expect(findStageProblems(files)).toHaveLength(1);
});
