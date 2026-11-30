# Durable Knowledge

## KC-0001: Staged comparative relay research

- Kind: decision
- Status: active
- Created: 2026-11-19T09:41:05.083Z
- Updated: 2026-11-23T03:13:14.330Z
- Sources: ["src/opencode-skill.ts","src/prompt.ts","README.md","test/opencode-skill.test.ts"]

The relay CLI remains neutral read-only transport. Every new target session starts with a compact reconnaissance request using the answer profile, regardless of how short the source question appears, because target-side scope cannot be predicted. The source agent waits for that report, then continues the same target session through one focused resume question at a time, choosing the profile for each follow-up and stopping when the original goal is met or a genuine user decision is required. Comparative questions include only user-provided or locally verified symptoms, behavior, and constraints; the target agent compares its practice with that supplied context but never inspects source-project files. Missing local facts must be inspected locally or clarified with the user rather than invented.

## KC-0002: Bounded progressive research contract

- Kind: fact
- Status: active
- Created: 2026-11-21T18:55:35.354Z
- Updated: 2026-11-21T18:55:35.354Z
- Sources: []

Initial cross-project research must be deliberately bounded: OpenCode step budgets are answer=6, implementation=10, transfer=14, and the initial report is capped at min(32 KiB, configured maxReportBytes). Reports add confidence (high|medium|low) and suggested_follow_up_questions alongside summary and unanswered_questions. Suggested follow-ups are informational only and require explicit caller approval through the existing resume --run flow; no automatic continuation. Preserve read-only registry, sensitive-file, retry, cancellation, user-approval, and format-only two-step repair safeguards. Format repair must use the same --follow progress callback as the initial run.
