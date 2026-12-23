# The OpenSSF criticality score: the baseline, and how a reading can be repeated

Once a day a workflow (`.github/workflows/telemetry.yml`) scores this repository with the OpenSSF
[criticality_score](https://github.com/ossf/criticality_score) tool. This page holds the first two readings in full,
shows how each score follows from its own signals, and says what a reading keeps from now on.

**The score is a measurement.** Nothing in this repository is done to move it.

## What the score measures

- **How widely a project is used and kept up:** its age, its contributors and their organisations, its commits,
  releases, issue activity and mentions.
- **Not the quality or the security of the code.** A young project with one author scores low however well it is made.
- **A number from 0 to 1.** The tool prints it as `default_score`, to five places.

## How a reading is taken

| | |
|---|---|
| The tool | `github.com/ossf/criticality_score/v2/cmd/criticality_score` |
| Its release | `v2.0.4`, fixed in the workflow |
| The release's checksum | `h1:RiNO0CLKGde18Srus5OWGVahI1qg7YfPz67j/whwkdU=` (Go's checksum database) |
| Its settings | `-depsdev-disable`; everything else as the tool ships |
| The scoring | the tool's own default: `config/scorer/original_pike.yml`, built into the program |
| What is scored | `https://github.com/George4480/Widgit-app`, as GitHub describes it at that moment |

- **`-depsdev-disable` leaves out one source of signals,** the count of packages that depend on this one. That source
  needs a Google Cloud project. The default scoring does not use it, so the score is the same with or without it.
- **The scoring was read from the tool's source at that release,** not taken from memory: the file built into the
  program is `original_pike.yml`, byte for byte.

## The first two readings, in full

Both were taken by the workflow on its daily schedule. The values are what the tool printed, copied from each run's
log; "the same" stands for a value identical to the one beside it.

| | 21 December 2026 | 22 December 2026 |
|---|---|---|
| Score | **0.23333** | **0.23346** |
| Run | 50811344392 | 51063043589 |
| Recorded at | 13:30:28 UTC | 12:57:48 UTC |
| `main` at that moment | `2c0d939` | `cd007cd` |
| Go the tool was built with | go1.27.5 | go1.27.5 |

| As printed | Run 50811344392 (21 December) | Run 51063043589 (22 December) |
|---|---|---|
| `repo.url` | https://github.com/George4480/Widgit-app | the same |
| `repo.language` | TypeScript | the same |
| `repo.license` | MIT License | the same |
| `repo.star_count` | 0 | 0 |
| `repo.created_at` | 2025-12-05T02:20:48Z | the same |
| `repo.updated_at` | 2026-12-21T04:48:34Z | 2026-12-21T22:24:32Z |
| `legacy.created_since` | 12 | 12 |
| `legacy.updated_since` | 0 | 0 |
| `legacy.contributor_count` | 2 | 2 |
| `legacy.org_count` | 1 | 1 |
| `legacy.commit_frequency` | **5.15** | **5.21** |
| `legacy.recent_release_count` | 1 | 1 |
| `legacy.updated_issues_count` | 0 | 0 |
| `legacy.closed_issues_count` | 0 | 0 |
| `legacy.issue_comment_frequency` | 0 | 0 |
| `legacy.github_mention_count` | 0 | 0 |
| `default_score` | **0.23333** | **0.23346** |

**One signal changed between them:** the commits a week, from 5.15 to 5.21. That is the whole of the difference.

## How a score follows from its signals

The default scoring is a weighted mean. For each signal:

1. the value is held to its upper bound;
2. it becomes a share from 0 to 1: `log(1 + value) / log(1 + bound)`;
3. for `legacy.updated_since`, where smaller is better, the share is turned over: `1 − share`;
4. the share is multiplied by the signal's weight.

The score is the sum of those, divided by the sum of the weights (10.5).

**The reading of 21 December, worked out again:**

| Signal | What it is | Value | Bound | Weight | Share | Weight × share |
|---|---|---|---|---|---|---|
| `legacy.created_since` | months since the repository was made | 12 | 120 | 1 | 0.53483 | 0.53483 |
| `legacy.updated_since` | months since it last changed | 0 | 120 | 1 | 1.00000 | 1.00000 |
| `legacy.contributor_count` | people with commits | 2 | 5000 | 2 | 0.12898 | 0.25797 |
| `legacy.org_count` | organisations those people belong to | 1 | 10 | 1 | 0.28906 | 0.28906 |
| `legacy.commit_frequency` | commits a week, over the last year | 5.15 | 1000 | 1 | 0.26292 | 0.26292 |
| `legacy.recent_release_count` | releases in the last year | 1 | 26 | 0.5 | 0.21031 | 0.10515 |
| `legacy.updated_issues_count` | issues updated in the last 90 days | 0 | 5000 | 0.5 | 0 | 0 |
| `legacy.closed_issues_count` | issues closed in the last 90 days | 0 | 5000 | 0.5 | 0 | 0 |
| `legacy.issue_comment_frequency` | comments an issue, over the last 90 days | 0 | 15 | 1 | 0 | 0 |
| `legacy.github_mention_count` | mentions of the project in commit messages | 0 | 500000 | 2 | 0 | 0 |
| | | | | **10.5** | | **2.44994** |

- 2.44994 ÷ 10.5 = 0.233328, which the tool prints as **0.23333**.
- With 5.21 commits a week the fifth row becomes 0.26433, the sum 2.45135, and the score **0.23346**.

Both scores come out as the tool printed them. So the two readings are consistent with their own signals, and with
the scoring the tool ships.

## What a reading keeps from now on

The first two readings kept only their score. Their signals above were copied from the runs' logs, which GitHub
keeps for a limited time. From the day the workflow in this change runs, each reading is kept whole, on the branch
`telemetry`:

| File | What it holds |
|---|---|
| `dev-telemetry.json` | the scores alone, in the form they have always had. The widget reads this |
| `openssf-readings.json` | each reading whole: the score as printed, every signal, the tool's release and checksum, the Go it was built with, the settings, the commit of `main`, and the run |

- **A reading is added and never rewritten.** The two scores above stay in `dev-telemetry.json` as they were reported.
- **The score kept is the tool's own,** never one worked out by the workflow.
- **A change of tool or settings shows in the record:** each reading names the release, its checksum and its flags.

## Repeating a reading

- **By the workflow:** Actions, Telemetry, Run workflow. The reading is added to the branch `telemetry`.
- **By hand,** with Go and a GitHub token that can read public repositories:

```bash
go install github.com/ossf/criticality_score/v2/cmd/criticality_score@v2.0.4
GITHUB_AUTH_TOKEN=<a token> "$(go env GOPATH)/bin/criticality_score" -depsdev-disable https://github.com/George4480/Widgit-app
```

A reading taken on another day will differ where the signals differ: the commits a week move with every week, and
the months since creation with every month.

## What this page does not show

- **What GitHub answered the tool.** A reading keeps the tool's signals, not GitHub's raw answers behind them.
- **That the count of dependents is nought.** It is not counted: that source is switched off.
- **Anything about how the code is written.** The score does not look at it.
