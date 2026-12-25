# Changes

Each larger change gets a folder here, `docs/changes/<issue>-<short-name>/`, for example `docs/changes/69-derive-balances/`. Copy the files from [`_template/`](_template/) one stage at a time.

| Stage | File | Answers | Starts when |
|---|---|---|---|
| 1 | GitHub issue | What is wrong or wanted? | Anyone files it, in a milestone where one fits |
| 2 | `intent.md` | What do we want, why, and within what limits? | The issue is picked up |
| 3 | `spec.md` | What exactly will it do, and how will we know the numbers are right? | The intent is accepted |
| 4 | `plan.md` | Which files change, in what order, and what proves it? | The spec is accepted |
| 5 | Pull request | Does the change match the spec and plan? | The plan is accepted |

## Rules

- **When a folder is needed:** the change builds, adds or alters a requirement in `docs/prd.md` or a contract in `docs/spec.md`. Anything else needs only an issue.
- **Who accepts:** the owner. An agent writes `**Status:** Accepted` only after the owner has said so.
- **Status line:** every file has one, either `**Status:** Draft` or `**Status:** Accepted`.
- **If the work departs from the plan,** update `plan.md` in the same commit.
- **When the change ships,** update `docs/prd.md` and `docs/spec.md` to match. The folder stays as the record.
- **Progress lives in GitHub,** in the issue and its milestone, never in these files.

Work from before 2026-12-25 is recorded in `docs/superpowers/`.
