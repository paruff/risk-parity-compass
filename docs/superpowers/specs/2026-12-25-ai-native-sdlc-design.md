# AI-native SDLC docs and milestones: design

**Date:** 2026-12-25 · **Status:** Approach and design approved by Phil Ruff in conversation, 2026-12-25; open milestones revised the same day from their answers about users, shares and tax harvesting

## Why

The product has no scheduled work, no GitHub milestones, and a plan file that has drifted from GitHub. Someone picking up the next piece of work, person or agent, has to reconstruct why it matters. This change makes one traceable line:

vision → requirement → milestone → issue → intent → spec → plan → pull request

It follows Anthropic's [AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook), in which each change has an `intent.md`, `spec.md` and `plan.md`, and each approved file starts the next stage. The playbook has no vision, PRD or roadmap file. Those are our additions, and they stay thin.

## Who and what the product is for next

From the owner:

- **Users, in order:** the owner and friends, then the Risk Parity Radio community once it is announced there.
- **What should get better:** tracking, rebalancing and seeing the portfolio.
- **Key at tax time:** tax-loss harvesting and tax-gain harvesting. The app has neither, and stores no cost basis or purchase dates.
- **Core idea:** a portfolio is defined by its shares. Prices change, shares don't, so a price lookup gives the value: "I enter shares of what I own and that derives the balance of the account."

The app does not work that way yet. The user enters shares and also types each account's balance. The typed balance drives targets, trades and retirement; shares × price is only used to warn about a mismatch. Values also stay hidden until Run Analysis is clicked. That gap is the first new milestone.

## Goals

- Every requirement names the outcome it serves; every open milestone names the requirements it delivers.
- GitHub alone holds status. Docs hold reasons and order.
- M1–M7 exist as closed GitHub milestones; upcoming work exists as open ones with issues.
- An agent can start the next change from the repo and its issue alone.

## Non-goals

- No change to the app (`src/`) or its runtime dependencies.
- No GitHub Projects board, dates, estimates or sprints.
- No rewrite of `docs/superpowers/`. It stays as history.
- No automated agent jobs, hooks or evals from the playbook. They can come later.

**Failure even if it works:** a one-line fix needs three documents, or the same status lives in two places.

## Approaches

| Approach | Trade-off |
|---|---|
| **Product docs plus a folder per change (picked)** | Matches the playbook and keeps the long-lived "why" separate from each change. More files, so small fixes are exempt. |
| Keep the three flat files and add sections | Least work, but one plan file for everything is what went stale. |
| Put everything in GitHub issues | Single place, but intent and specs are not versioned or reviewed with the code. |

## The documents

| File | Holds | Comes from |
|---|---|---|
| `docs/vision.md` | Why, users, outcomes O1–O11, non-goals, constraints, provenance | `docs/intent.md` (renamed) |
| `docs/prd.md` | Requirements, each with an outcome and a milestone | `docs/spec.md` §2 and §5 |
| `docs/roadmap.md` | Now / Next / Later, linking to milestones | `docs/plan.md` (renamed and cut down) |
| `docs/spec.md` | Architecture, calculation contracts, testing rules | Itself, minus §2, §5, §6 and §7 |
| `docs/changes/README.md` | How a change moves through the stages | New |
| `docs/changes/_template/` | `intent.md`, `spec.md`, `plan.md` templates | New |

`docs/spec.md` keeps its section numbers §1, §3 and §4, because other files cite them. FR-1 to FR-18 keep their IDs.

**Outcomes.** O1–O7 are the seven in today's intent. New:

- **O8:** I enter shares and cash; the app gives me current values without typed balances.
- **O9:** I can see how far I am from target and what to trade, at a glance.
- **O10:** Someone from the Risk Parity Radio community can complete the flow without help.
- **O11:** I can see which taxable lots could be sold for a loss or a gain this year, and the estimated federal tax effect.

## How a change moves

1. **Issue**, in a milestone where one fits.
2. **`intent.md`**: problem, proposed outcome, who and what it affects, constraints, open questions.
3. **`spec.md`**: requirements, design, test values computed independently, concerns.
4. **`plan.md`**: files that change, order of work, risks, proof.
5. **Pull request.** The owner reviews and merges.

Folder: `docs/changes/<issue>-<short-name>/`. Each file has a `**Status:**` of Draft or Accepted. Only the owner accepts; an agent records Accepted only after the owner says so. A spec needs an accepted intent, and a plan needs an accepted spec.

A folder is required when a change adds or alters a requirement in the PRD or a contract in the spec. Anything else needs only an issue. If the work departs from the plan, the plan is updated in the same commit.

The new flow replaces `docs/superpowers/plans/` and `docs/superpowers/specs/` for new work. This design and its plan are the last ones there.

## Milestones

**Closed:** M1, M2, M3, M3.5, M4, M5, M6 and M7, with their existing issues attached. #21 belongs to M3; #29–#37 belong to M7. #24, #41, #64 and #65 belong to none.

**Open:**

| Milestone | Outcome | Issues |
|---|---|---|
| **M8: Portfolio defined by shares** (Now) | O8 | Derive account balances from shares, prices and cash · Show current values on load, without Run Analysis |
| **M9: See and rebalance** (Next) | O9 | Chart current allocation against target · Show what each account looks like before and after the trades · Track portfolio value over time |
| **M10: Tax-loss and tax-gain harvesting** (Next) | O11 | Record purchase lots and show the gain or loss of each trade · Show tax-loss harvesting candidates with wash-sale warnings · Show how much gain fits in the 0% capital-gains bracket |
| **M11: Ready for the Risk Parity Radio community** (Next) | O10 | Confirm the price source's terms and add a fallback · Try the full flow with friends and fix what stops them · Re-check templates against Risk Parity Radio · Fix math findings 3 and 11 |
| **M12: Spending rules** (Later) | O1 | Fix math findings 9 and 12 and carry Guyton-Klinger state across years · Make Guyton-Klinger and VPW selectable · Show the lowest spend reached |

M10 follows M8 because lots are shares with a date and a cost. Its outputs are planning estimates, consistent with the "no personalised tax advice" non-goal.

M11 comes before the announcement because `Known Limitations.md` already says to review Yahoo's terms before promoting the site widely. A fallback provider needs an API key only the owner can obtain.

## Enforcement

`scripts/check-docs.mjs`, run by `npm run docs:check` and CI, uses only Node built-ins. It fails when:

- a Markdown link or a backticked `docs/…` path in a current doc points at nothing;
- a change folder is misnamed, or a stage exists without the accepted stage before it.

It skips `docs/superpowers/`, web links, anchors, and paths containing `<`, `*` or `…`. Issue and PR templates ask for the milestone, outcome and change folder. Whether a change needed a folder is a judgement, so that stays a line in `REVIEW.md`.

## Decisions made on the owner's behalf

- Math findings 3 and 11 move to M11 and 9 and 12 to M12. The first proposal had all four in M8, but share tracking matters more.
- Harvesting gets its own milestone, after share tracking and rebalancing. It cannot help with the 2026 tax year.
- "Track portfolio value over time" is a reading of "easier tracking". Its intent must settle whether that is wanted.
- The repo is public, so docs say "Risk Parity Radio community" and do not name the person to be contacted.
- The change ends with a **Draft** intent for the first M8 issue, as the first use of the template. What happens to balances people have already typed is an open question there.

## Constraints

Pull requests under 400 changed lines, Conventional Commits, no new dependency, agents never merge.
