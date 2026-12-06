# project-agent-relay

Local CLI orchestrator for AI-agent, read-only research of registered projects. From any directory, the user specifies a logical project name and question; relay finds the project in an explicit allowlist, launches the runner at its root, validates the structured response, and saves a report for auditing.

The MVP does not include MCP, an HTTP server, a UI, a job queue, or an editing mode.

## Requirements

- Node.js 20 or later;
- the OpenCode CLI for the `opencode` runner;
- OpenCode authentication configured in its local credential store.

The adapter has been verified with OpenCode `1.19.5`. The batch interface used is `opencode run --pure --format json --agent ... --dir ...`. Relay does not pass `--auto`.

## Installation

```bash
npm install
npm run build
npm link
```

After `npm link`, the `project-agent-relay` command is available from other projects on this machine. To run without linking, use `node /path/to/project-agent-relay/dist/src/cli.js`.

To let OpenCode agents in any project know about relay and invoke only its research command, install the global skill:

```bash
project-agent-relay install-opencode-skill
```

The command creates `~/.config/opencode/skills/project-agent-relay/SKILL.md` and adds narrowly scoped `bash` rules to `~/.config/opencode/opencode.json(c)` only for the lifecycle commands `project-agent-relay ask|resume|status|latest` and `register --project`. An existing skill is not replaced without `--force`. Commented `opencode.jsonc` is parsed read-only: if the required permissions are already present, the installer preserves the config byte-for-byte and may update only the skill; if rules are missing, it refuses to rewrite comments and asks you to add the permissions manually.

Restart OpenCode after installation: global skills and configuration are loaded only at startup. In another project, you can ask an agent: "Find out from CRM how transactional email delivery is implemented." The skill directs it to the registered project through relay rather than reading another project's directory directly. You can also say "Connect the current project as mailer"; the skill registers the OpenCode working directory and never accepts a target path.

To check the integration without changing files:

```bash
project-agent-relay doctor-opencode
```

The command always prints JSON containing the `schema`, package identity/version, and the status
of the global skill and required permissions. For a fully up-to-date integration,
it exits with code `0`; a missing, stale, or invalid state returns a
non-zero code and the exact remediation command.

## Configuration

By default, the registry is read from:

```text
~/.config/project-agent-relay/projects.json
```

The path can be overridden with the `PROJECT_AGENT_RELAY_CONFIG` variable or the `--config` option. This is a path to the registry, not to a target project. The CLI does not accept an arbitrary target path.

Use the structure in `projects.example.json`:

```json
{
  "version": 1,
  "defaults": {
    "timeoutMs": 900000,
    "idleTimeoutMs": 120000,
    "maxReportBytes": 262144
  },
  "projects": [
    {
      "name": "crm",
      "path": "/home/example/projects/crm",
      "runner": {
        "type": "opencode",
        "executable": "opencode"
      },
      "instructionPaths": ["AGENTS.md", "docs/architecture.md"]
    }
  ]
}
```

Registry rules:

- `name` contains lowercase Latin letters, digits, `_`, and `-`;
- `aliases` is optional and contains unique alternative names for the same project;
- `path` is an absolute path to an accessible directory and cannot be the filesystem root;
- `runner.type` currently supports `opencode` and the test-only `fake`;
- `instructionPaths` contains only relative paths within the project;
- sensitive names and paths containing `..` in `instructionPaths` are rejected;
- `timeoutMs` sets an emergency hard limit and is constrained to between 1 second and 30 minutes;
- `idleTimeoutMs` stops the runner only when no events occur and is constrained to between 30 seconds and 10 minutes;
- `maxReportBytes` is constrained to between 1 KiB and 1 MiB.

`fake` returns a deterministic empty report and does not read the project. It is intended for local CLI verification and tests, not code research.

## Usage

The current project can be registered under a logical name only from its root:

```bash
project-agent-relay register --project mailer
```

The command does not accept a project path, runner, or instruction paths. It saves the canonical path of the current directory with safe default settings.

```bash
project-agent-relay ask \
  --follow \
  --profile implementation \
  --project crm \
  --question "How is transactional email delivery implemented?"
```

A successful command prints a JSON report to stdout and the path to the saved copy to stderr. The report contains:

`--follow` prints a compact heartbeat to stderr every 30 seconds: the current model step, time of last activity, and cumulative input/output token counters. Report start, oversized-output recovery attempts, and readiness are printed on separate lines. `--follow-details` enables a diagnostic stream with individual read/search/tool events. File contents, model text, and raw tool output are never printed in any mode. On timeout, relay terminates the runner process group, records the `timed_out` status and final event in the audit log. Cancellation of an already submitted request at the AI provider still depends on the provider supporting cancellation.

The global skill runs the Bash tool with an external timeout of `960000ms`, which exceeds the local hard limit of `900000ms`. Relay separately applies an inactivity timeout of `120000ms`, terminates its process group first, and returns `[TIMEOUT]`. The skill prohibits a repeated `ask` after a timeout, interruption, or empty result: it checks `status` first, restores a completed result through `latest`, and continues the same target session through `resume`.

Each `ask` prints a `Run ID` and saves the OpenCode session ID without the question text. Lifecycle commands allow restoring the result or continuing the same target session:

```bash
project-agent-relay status --run <run-id>
project-agent-relay latest --project mssh
project-agent-relay resume --follow --profile answer \
  --run <run-id> \
  --question "Is an external production provider used?"
```

`resume` selects the profile anew for each follow-up but passes the saved `sessionID` to OpenCode. Only one active run is allowed at a time for each canonical project. File paths in a report are considered evidence references: the source agent does not read them directly and, when more detail is needed, asks the target agent a follow-up through `resume`.

If the target model returns JSON with invalid syntax or schema, relay performs a format-only correction once in the same OpenCode session. Repair prohibits new research, is limited to two model steps, and undergoes strict validation again. A second invalid response ends the run with a `REPORT` error and is not emitted as a successful report.

If runner stdout exceeds its byte limit, relay automatically continues the captured OpenCode session up to two times before returning the existing `RUNNER` failure. These continuations technically disable every tool, request only facts already gathered, use progressively stricter item and character bounds, and are limited to two model steps each. The two-attempt budget and the original hard-timeout deadline are shared by the initial response and any format-repair response. Other `RUNNER` failures are not retried. If no session ID was captured, the shared deadline has expired, or both compact recovery attempts also exceed the limit, relay preserves the terminal error flow so the calling agent can ask the user before another manual continuation.

`--profile` controls the form and cost of research without changing the original question:

- `answer`: a specific fact, up to 6 model steps; the target returns only `summary` and `unanswered_questions`, without a file list or mechanism analysis;
- `implementation`: analysis of implementation, flow, configuration, tests, and risks, up to 10 model steps; this is the default for direct CLI invocation;
- `transfer`: comprehensive analysis for transfer, separating transferable practices from project-specific details, up to 14 model steps.

## Advisory capability profiles

Relay uses `opencode-capability-profiles` version `0.1.0`. It maps relay query
profiles to capability depths as follows: `answer` → `light`, `implementation`
→ `standard`, and `transfer` → `deep`.

The shared resolver reads optional global
`~/.config/opencode/capability-profiles.json` and target-project
`.opencode/capability-profiles.json` mappings. A project mapping takes
precedence over a global mapping. The resolved target is advisory context for
the target agent only; relay never changes models from these mappings.
`runner.model`, when configured in the registry, remains the sole explicit
executable override and is passed to OpenCode as `--model`.

The global skill conducts research in stages. Each new target session starts with `answer`, even when the initial question looks short: the source agent cannot know in advance how extensive the research inside the target project will be. The first question explicitly requests brief reconnaissance without deep analysis, with the minimum necessary verification and a list of the primary mechanisms or areas for follow-up. If the brief answer is insufficient, the source agent waits for it to complete and continues the same session through `resume`, asking one focused question at a time with the appropriate profile. The next question is selected based on the original goal and previous answer; possible follow-ups are not launched all at once.

The user's message is treated as an instruction to the source agent, not as a ready-made prompt for the target project. The source agent preserves the intent and formulates an independent question that can be answered from the target project. When the user asks for a comparison, the skill includes in that question only a symptom, behavior, or constraint provided by the user or verified in the current project, and asks the target agent to identify material differences from its own practice. If local facts are unknown, the source agent first inspects the current project or asks a clarifying question instead of inventing context. The target agent still does not read files from the current project: the source agent's routing and relay actions are not passed on.

For example, for the request "Our browser smoke-check sometimes does not wait for the page to load. Find out from mssh how their browser smoke-checks are implemented and how their approach differs from ours," the skill sends a question about browser smoke-checks to `mssh`, adds the stated local behavior, and asks for material differences without asking the target agent to read files from the current project.

- `summary`;
- `files` with a path and purpose;
- `flow`;
- `configuration` with setting names and purposes only;
- `tests`;
- `transferable_practices`;
- `project_specific_details`;
- `risks`;
- `unanswered_questions`.

## Storage

By default, data is saved in `${XDG_STATE_HOME:-~/.local/state}/project-agent-relay`:

- `reports/*.json` contains validated reports;
- `runs/*.json` contains lifecycle metadata and OpenCode session IDs without question text;
- `audit.jsonl` contains the time, project name, runner, status, duration, and error code.

The audit log does not record the question, prompt, model response, or target-project configuration values. Directories are created with mode `0700`, and new files with `0600`.

## Security Model

- The target project is selected only by name from the local registry.
- Before launch, the directory's existence, type, and accessibility are checked; the runner receives its canonical path.
- The process is launched through `spawn(executable, args)` with `shell: false`; the prompt is passed directly through stdin and is not interpolated into a shell command or positional argument.
- OpenCode is launched with `--pure`, so target-project plugins are not loaded.
- The global OpenCode skill receives permissions only for `project-agent-relay ask|resume|status|latest` and registering the current directory through `register --project`; it does not receive permission for arbitrary shell commands or direct access to other projects.
- The inline agent policy first denies all tools, then allows only `read`, `glob`, and `grep`; `edit`, shell, subagents, web, and external access remain prohibited.
- Additional deny rules block `.env`, keys, tokens, secrets, and dumps. The unified prompt repeats these restrictions and prohibits changes.
- The child process receives a sanitized environment without API tokens or other arbitrary variables. Only `DBUS_SESSION_BUS_ADDRESS` and `XDG_RUNTIME_DIR` are retained for access to the OpenCode credential store: they route the current user's D-Bus session but do not contain credentials. Therefore, the provider must be authenticated through the OpenCode credential store, not only through an environment variable.
- Execution time, runner stdout, and final report size are limited.
- Relay has no write operations in the target project.

OS process limitation: the CLI runs as the current user and is not a filesystem sandbox. MVP guarantees rely on the OpenCode deny policy, disabled external plugins, the absence of a shell tool, and a read-only prompt. Protection from a compromised runner binary requires a separate OS sandbox, which the MVP does not provide.

## Exit Codes

- `0`: success;
- `1`: internal error;
- `2`: invalid arguments or configuration;
- `3`: the project is absent from the registry or inaccessible;
- `4`: the runner did not start, exited with an error, exceeded the timeout, or exceeded the output limit;
- `5`: the runner response is not a valid report.

## Development

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
```

Tests do not invoke the model: they verify allowlist configuration validation, the prompt, a safe argument array and sanitized environment, process-error handling, OpenCode JSONL, and the report schema.

## Current Limitations

- One production adapter is implemented: OpenCode. The runner interface permits adding other adapters.
- Actual research completeness depends on the model and on files available to read-only tools.
- Relay does not verify a report's semantic truthfulness, only its structure and size.
- The audit log is locally append-only by convention, but has no cryptographic protection from modification by the machine owner.
