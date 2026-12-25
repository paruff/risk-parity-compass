# AI-native SDLC docs and milestones: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the repo one traceable line from vision to pull request, with GitHub milestones holding status.

**Architecture:** Product docs (`vision`, `prd`, `roadmap`, `spec`) sit above one folder per change. GitHub owns status. A small Node script checks links and stage order in CI.

**Tech Stack:** Markdown, Node 24 built-ins, vitest, GitHub Actions, `gh`.

**Spec:** `docs/superpowers/specs/2026-12-25-ai-native-sdlc-design.md`

## Global Constraints

- No change under `src/`; no new dependency.
- Each PR under 400 changed lines; Conventional Commits; agents never merge.
- Run Node commands as `env -u NODE_OPTIONS <cmd>`.
- FR-1 to FR-18 keep their IDs; `docs/spec.md` keeps §1, §3 and §4 numbering.
- `docs/superpowers/` history is not edited.
- Docs say "Risk Parity Radio community"; never name the person to be contacted.
- PRs A and B branch from `main` independently. PR C contains both and stays a draft against `main` until they merge, so no PR targets another branch.

## Review Focus

1. A link with an anchor or encoded space (`Known%20Limitations.md#data-source`) must resolve, not fail.
2. A folder with only `intent.md` is valid; work can stop at any stage.
3. `docs/changes/_template/` and `docs/changes/README.md` must not be treated as changes.
4. A stage file with no `**Status:**` line counts as not accepted.
5. Re-running the GitHub setup must not create duplicate milestones or issues.

The first four have tests in Task 4; the fifth has a check in Task 2.

| PR | Branch | Tasks |
|---|---|---|
| A | `docs/sdlc-process` | 1 |
| – | GitHub only | 2 |
| B | `docs/product-docs` | 3 |
| C | `ci/docs-check` | 4, 5 |

---

### Task 1: Change process and templates (PR A)

**Files:**
- Add: the design and this plan
- Create: `docs/changes/README.md`, `docs/changes/_template/{intent,spec,plan}.md`
- Create: `.github/ISSUE_TEMPLATE/change.yml`, `.github/ISSUE_TEMPLATE/bug.yml`, `.github/pull_request_template.md`

**Interfaces:** Produces the literal status line `**Status:** Draft` or `**Status:** Accepted`, and folder names matching `^\d+-[a-z0-9]+(-[a-z0-9]+)*$`.

- [ ] **Step 1:** Write `docs/changes/README.md` from the design's "How a change moves": the five stages, who accepts, when a folder is required, the update-the-plan rule.
- [ ] **Step 2:** Write the templates. Each starts with a title, `**Status:** Draft`, and an issue link. Sections:
  - `intent.md`: Problem · Proposed outcome · Who and what it affects · Constraints · Open questions
  - `spec.md`: Requirements (FR and outcome IDs) · Design · Test values (computed independently) · Concerns · Answers to the intent's open questions
  - `plan.md`: Files that change · Order of work · Risks · Proof
- [ ] **Step 3:** Write the issue forms. `change.yml` requires the problem, desired outcome, and an O1–O11 dropdown. `bug.yml` requires steps, expected and actual, and tells people not to paste real balances.
- [ ] **Step 4:** Write the PR template: `Closes #`, change folder or "not needed because", gates run, and "Docs updated".
- [ ] **Step 5:** Check that both forms parse: `ruby -ryaml -e 'ARGV.each{|f| YAML.load_file(f)}' .github/ISSUE_TEMPLATE/*.yml`. Expected: no output.
- [ ] **Step 6:** Commit `docs: add per-change intent, spec and plan process`, push, open PR A.

### Task 2: GitHub milestones and issues

**Files:** none. This writes to the public repo.

**Interfaces:** Produces milestone and issue numbers that Tasks 3 and 5 link to.

- [ ] **Step 1:** List what exists: `gh api 'repos/paruff/risk-parity-compass/milestones?state=all'` and `gh issue list --state all --limit 200`. Skip any title already present here and in Steps 2 and 4.
- [ ] **Step 2:** Create the milestones in order with `gh api repos/paruff/risk-parity-compass/milestones -f title=… -f description=… -f state=…`. Closed ones use the existing issue titles, for example `M1: Withdrawal engine core`. Open ones use the design's five titles, each with its outcome as the description.
- [ ] **Step 3:** Attach closed issues with `gh api -X PATCH repos/paruff/risk-parity-compass/issues/<n> -F milestone=<number>`:

  | Milestone | Issues |
  |---|---|
  | M1, M2 | #7; #8 |
  | M3, M3.5 | #9, #21; #22 |
  | M4, M5, M6 | #10; #11; #23 |
  | M7 | #29–#37 |

- [ ] **Step 4:** Create the design's 15 issues in M8–M12. Each body has Problem, Desired outcome, and the outcome ID. Math-finding issues quote their rows from `docs/superpowers/plans/2026-11-13-portfolio-math-review.md`. The price-source issue says it needs an API key from the owner.
- [ ] **Step 5:** Re-run Step 1. Expected: 13 milestones (8 closed, 5 open), 15 new issues, no duplicate titles. Open-issue counts: M8 2, M9 3, M10 3, M11 4, M12 3. Closed-issue counts: M3 2, M7 9, the rest 1 each.

### Task 3: Product documents (PR B)

**Files:**
- Rename: `docs/intent.md` → `docs/vision.md`; `docs/plan.md` → `docs/roadmap.md` (use `git mv`)
- Create: `docs/prd.md`
- Modify: `docs/spec.md`, `README.md`, `AGENTS.md`, `REVIEW.md`

**Interfaces:** Consumes the numbers from Task 2. Produces FR-19 onwards and O1–O11.

- [ ] **Step 1: Vision.** Keep why, non-goals, constraints, lessons and provenance. Rewrite users as the design's ordered list. Number outcomes O1–O7 and add O8–O11 with a "how we know" for each. Change "One milestone per branch/PR" to one issue. Update the pointers to other docs.
- [ ] **Step 2: PRD.** Move the FR table and non-functional requirements from the spec. Replace the Status column with Outcome; the milestone link shows status. Add one planned requirement per feature issue:

  | ID | Requirement | Milestone |
  |---|---|---|
  | FR-19 | Account balance is derived from shares × price + cash | M8 |
  | FR-20 | Current values show on load, without Run Analysis | M8 |
  | FR-21 | Chart of current allocation against target | M9 |
  | FR-22 | Each account shown before and after the trades | M9 |
  | FR-23 | Portfolio value over time (scope to be settled in its intent) | M9 |
  | FR-24 | Purchase lots (date, shares, cost) recorded; each taxable sale shows its gain or loss | M10 |
  | FR-25 | Loss-harvesting candidates, with wash-sale warnings across all accounts | M10 |
  | FR-26 | Room for gains in the 0% long-term capital-gains bracket | M10 |
  | FR-27 | A second price source when the first fails | M11 |
  | FR-28 | Guyton-Klinger and VPW selectable | M12 |
  | FR-29 | Lowest spend reached is shown for each guardrail | M12 |

- [ ] **Step 3: Roadmap.** Cut to: a Now / Next / Later table linking the five open milestones, one line of reasoning each; a link to closed milestones; and "Not scheduled" with the long-bond and commodity proxies, grouping tab props into context, and dropping the legacy-key migration. Remove every issue and PR status.
- [ ] **Step 4: Spec.** Remove §2, §5, §6 and §7, leaving a one-line pointer for each number. First confirm each open §6 gap is in `Known Limitations.md` or an issue; add any that is missing.
- [ ] **Step 5: Other files.** README: update the documentation table and replace the Roadmap table with a link. AGENTS.md: update Read first, Workflow and Current state, with `docs/changes/` as the place for new work. REVIEW.md: update the three `docs/plan.md` mentions, add "matches the change folder's spec and plan", and change the size rule to one issue per PR.
- [ ] **Step 6:** Run `git grep -nE 'docs/(intent|plan)\.md' -- ':!docs/superpowers'`. Expected: no output.
- [ ] **Step 7:** Check the size with `git diff -M --stat main`. If it is over 400 lines, move Step 5's README and REVIEW edits to PR C.
- [ ] **Step 8:** Commit `docs: split product docs into vision, prd, roadmap and spec`, push, open PR B.

### Task 4: Docs check in CI (PR C)

**Files:**
- Create: `scripts/check-docs.mjs`; Test: `scripts/check-docs.test.mjs`
- Modify: `vitest.config.js` (also include `scripts/**/*.test.mjs`), `package.json` (`"docs:check": "node scripts/check-docs.mjs"`), `.github/workflows/ci.yml` (run it after `format`), the gate lists in `AGENTS.md` and `REVIEW.md`

**Interfaces:** Produces:
- `findBrokenLinks(docs, exists)`: `docs` is `{ [path]: text }`, `exists` is `(repoPath) => boolean`; returns `[{ file, target }]`
- `findStageProblems(files)`: `files` is `{ [path]: text }` for everything under `docs/changes/`; returns `string[]`

- [ ] **Step 1: Write the failing tests.**

```js
// @vitest-environment node
import { expect, it } from 'vitest';
import { findBrokenLinks, findStageProblems } from './check-docs.mjs';

const exists = p => ['docs/spec.md', 'Known Limitations.md'].includes(p);
const broken = text => findBrokenLinks({ 'docs/a.md': text }, exists).map(b => b.target);
const D = 'docs/changes/70-share-portfolio';
const accepted = '**Status:** Accepted';

it('reports missing links and backticked docs paths', () => {
  expect(broken('[x](gone.md) `docs/plan.md`')).toEqual(['gone.md', 'docs/plan.md']);
});
it('resolves relative links, anchors and encoded spaces', () => {
  expect(broken('[a](spec.md#3) [b](../Known%20Limitations.md#data-source) `docs/spec.md`')).toEqual([]);
});
it('skips web links, anchors and placeholders', () => {
  expect(broken('[a](https://x.y) [b](#top) `docs/changes/<issue>-<name>/` `docs/*.md`')).toEqual([]);
});
it('accepts a folder that stops at intent, and ignores the template and README', () => {
  expect(findStageProblems({
    [`${D}/intent.md`]: '**Status:** Draft',
    'docs/changes/_template/plan.md': '**Status:** Draft',
    'docs/changes/README.md': '',
  })).toEqual([]);
});
it('accepts a plan whose earlier stages are accepted', () => {
  expect(findStageProblems({
    [`${D}/intent.md`]: accepted, [`${D}/spec.md`]: accepted, [`${D}/plan.md`]: '**Status:** Draft',
  })).toEqual([]);
});
it.each([
  ['draft intent', { [`${D}/intent.md`]: '**Status:** Draft', [`${D}/spec.md`]: accepted }],
  ['no status line', { [`${D}/intent.md`]: '# x', [`${D}/spec.md`]: accepted }],
  ['missing spec', { [`${D}/intent.md`]: accepted, [`${D}/plan.md`]: accepted }],
  ['bad name', { 'docs/changes/Share_Portfolio/intent.md': accepted }],
])('reports one problem: %s', (_, files) => {
  expect(findStageProblems(files)).toHaveLength(1);
});
```

- [ ] **Step 2:** Run `env -u NODE_OPTIONS npx vitest run scripts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement both functions. A stage is checked only against the stage directly before it. When run directly, read every `*.md` from `git ls-files` except `docs/superpowers/`, print each problem as `file: problem`, and exit 1 if there are any.
- [ ] **Step 4:** Run the tests again (expected: PASS), then `env -u NODE_OPTIONS npm run docs:check` (expected: exit 0). Fix any doc it reports.
- [ ] **Step 5:** Prove that it catches a break: add `[x](gone.md)` to `docs/roadmap.md`, confirm exit 1, then remove it.
- [ ] **Step 6:** Commit `ci: check doc links and change stages`.

### Task 5: First change folder, as a draft (PR C)

**Files:** Create `docs/changes/<n>-derive-balances/intent.md`, where `<n>` is the number of "Derive account balances from shares, prices and cash".

- [ ] **Step 1:** Fill in the intent template with **Status: Draft**.
  - Problem: shares and balances are both typed, and only the balance drives targets, trades and retirement.
  - Outcome: O8, FR-19.
  - Affects: the Assets and Accounts inputs, Holdings, Trades, Retirement, saved plans and scenarios.
  - Open questions: what happens to balances already saved; what someone does who knows a balance but not the shares; what is shown when a ticker has no price; whether the 5% mismatch warning still has a purpose.
- [ ] **Step 2:** Run all gates: `test`, `lint`, `format`, `docs:check`, `build`, `test:e2e`. Expected: all pass.
- [ ] **Step 3:** Commit `docs: draft intent for share-derived balances`, push, open PR C. Stop there: the owner accepts or corrects the intent.
