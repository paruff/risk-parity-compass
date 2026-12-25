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
