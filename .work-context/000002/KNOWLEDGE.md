# Durable Knowledge

## KC-0001: Comparative relay questions

- Kind: decision
- Status: active
- Created: 2026-11-19T09:41:05.083Z
- Updated: 2026-11-19T09:41:05.083Z
- Sources: []

The relay CLI remains a neutral read-only transport. The source-agent skill must formulate comparative transfer questions when the user contrasts the current project with a target project: include verified local symptoms and the comparison goal, while not asking the target to inspect source files or inventing local details. If required local facts are missing, the source agent must first inspect the current project or ask the user.

## KC-0002: Bounded progressive research contract

- Kind: fact
- Status: active
- Created: 2026-11-21T18:55:35.354Z
- Updated: 2026-11-21T18:55:35.354Z
- Sources: []

Initial cross-project research must be deliberately bounded: OpenCode step budgets are answer=6, implementation=10, transfer=14, and the initial report is capped at min(32 KiB, configured maxReportBytes). Reports add confidence (high|medium|low) and suggested_follow_up_questions alongside summary and unanswered_questions. Suggested follow-ups are informational only and require explicit caller approval through the existing resume --run flow; no automatic continuation. Preserve read-only registry, sensitive-file, retry, cancellation, user-approval, and format-only two-step repair safeguards. Format repair must use the same --follow progress callback as the initial run.
