# Durable Knowledge

## KC-0001: MVP security boundary

- Kind: fact
- Status: active
- Created: 2026-11-08T13:11:45.276Z
- Updated: 2026-11-30T16:22:47.686Z
- Sources: ["97bd12d"]

Targets are selected only from the JSON registry. OpenCode runs with --pure, shell=false argument arrays, restrictive inline read-only permissions, a sanitized non-secret environment, timeout/output limits, structured report validation, and metadata-only audit logs. The sanitized environment preserves only DBUS_SESSION_BUS_ADDRESS and XDG_RUNTIME_DIR for credential-store session routing; it does not forward credentials. The MVP does not provide an OS-level sandbox.

## KC-0002: Verified OpenCode adapter contract

- Kind: fact
- Status: active
- Created: 2026-11-08T13:12:06.275Z
- Updated: 2026-11-08T13:12:06.275Z
- Sources: []

Installed OpenCode version is 1.19.5. Its help confirms batch command opencode run with --format json, --agent, --dir, --model, and --pure; --auto exists but is intentionally not used. Resolved agent output confirmed the inline relay-research permission ordering.

## KC-0003: Repository language policy

- Kind: decision
- Status: active
- Created: 2026-11-17T05:45:28.666Z
- Updated: 2026-11-17T05:45:28.666Z
- Sources: []

All repository-facing content must be in English. Before publishing, translate any non-English information intended for the repository.

## KC-0004: Work-context versioning policy

- Kind: decision
- Status: active
- Created: 2026-11-17T05:46:30.453Z
- Updated: 2026-11-17T05:46:30.453Z
- Sources: []

Commit work-context files to Git, except for `.work-context/local/`, which must remain local and is ignored.

## KC-0005: Project-side work-context updates

- Kind: decision
- Status: superseded
- Created: 2026-12-02T05:40:14.032Z
- Updated: 2026-12-02T05:43:41.317Z
- Sources: ["package.json","README.md"]
- Replacement: KC-0007

Target projects update their pinned-local opencode-work-context integration from their own repository root with `npm run wc:update`. The package source project must not write into target project directories. Updates refresh package-managed integration files, require review of dependency and generated changes, and take effect after restarting OpenCode.

## KC-0006: Current-project registration security contract

- Kind: fact
- Status: active
- Created: 2026-12-02T05:42:29.868Z
- Updated: 2026-12-02T05:42:29.868Z
- Sources: ["src/config.ts","src/cli.ts","src/opencode-skill.ts"]

The relay registration command accepts a logical project name and derives the registered target exclusively from the command's current working directory; arbitrary target paths are not accepted. The global OpenCode skill advertises natural-language connect/register requests and instructs agents to invoke exactly `project-agent-relay register --project <registered-name>`.

## KC-0007: Relay excludes project update rollout

- Kind: decision
- Status: active
- Created: 2026-12-02T05:43:37.189Z
- Updated: 2026-12-02T05:43:37.189Z
- Sources: ["README.md"]

Project-side work-context update rollout belongs to opencode-kit, not project-agent-relay. Relay remains a read-only cross-project research tool and does not own update commands that modify target projects.
