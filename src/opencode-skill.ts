import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { parse as parseJsonc, type ParseError } from "jsonc-parser";
import { configError } from "./errors.js";

const SKILL_NAME = "project-agent-relay";
const REQUIRED_BASH_PERMISSIONS = {
  "project-agent-relay ask *": "allow",
  "project-agent-relay resume *": "allow",
  "project-agent-relay status *": "allow",
  "project-agent-relay latest *": "allow",
  "project-agent-relay register --project *": "allow",
} as const;
const SKILL_CONTENT = `---
name: project-agent-relay
description: Use ONLY when the user asks to research another registered local project or to connect or register the current project with project-agent-relay. Runs read-only research by registered name and registers only the current working directory.
---

# Project Agent Relay

Use this skill for a request about a different local project, such as "find out in CRM how email delivery works", or to register the current project. Do not use it for arbitrary filesystem paths.

To register the current project, obtain a logical name from the user and run exactly:

\`project-agent-relay register --project <registered-name>\`

Never accept or add a path argument. This command registers only the current working directory.

1. The user's message is addressed to you, the source agent. It is not necessarily a ready-made question for the target project and must not be forwarded mechanically.
2. Identify the registered target project and determine what information must be learned from that project.
3. Derive a self-contained target question addressed directly to the target project's agent:
   - preserve the user's intent rather than their exact wording;
   - phrase the question from the target project's perspective so that "this project" means the target;
   - make it answerable using only files in the target project;
   - remove routing such as "ask mssh" or "узнай у mssh";
   - remove instructions to the source agent such as "let it give you", "then propose", or "пусть он тебе даст";
   - when the user contrasts the current project with the target, identify the stated local symptom, current behavior, or constraint;
   - include that local context only when it was provided by the user or verified in the current project; otherwise inspect the current project or ask focused questions rather than inventing it;
   - for a comparison, ask the target agent to describe its practice and compare it with the supplied local context, identifying material differences;
   - do not add technical scope, expected files, technologies, constraints, or output requirements that the user did not request.
4. Use staged research instead of asking for a complete deep analysis in one run:
   - every new target session must start with the answer profile, even when the user's question looks short or narrow; the source agent cannot reliably predict how much target-project research it requires;
   - phrase the initial question as reconnaissance: request a brief high-level answer without deep analysis, based on the minimum necessary inspection, and ask for the main mechanisms or components and useful follow-up directions;
   - if that compact report fully answers a narrow factual question, stop there;
   - wait for that initial report before deciding what detail is actually needed;
   - continue the same target session through resume, asking one focused follow-up at a time and selecting answer, implementation, or transfer for that specific follow-up;
   - use the original user goal and each previous report to choose the next question; do not request every possible detail or launch independent asks;
   - stop when the original goal is answered, or ask the user only when a genuine choice or missing local fact blocks the next focused question.
5. Never ask the target agent to inspect source-project files or make assumptions about the source project. It may compare its practice with verified local context supplied in the question. The source agent applies the returned practices to its own project afterward.
6. Projection examples:
   - User to source: "Посмотри у mssh, как у них оформлены таблицы, и предложи, как сделать у нас." Initial target question with answer profile: "Кратко, без глубокого анализа: как в этом проекте оформлены таблицы и какие основные механизмы для этого используются?"
   - User to source: "Как оформлять таблицы, если у нас этого нет во flow? Спроси у mssh, пусть он даст skill или flow." Initial target question with answer profile: "Кратко, без глубокого анализа: как в этом проекте оформляют таблицы? В текущем проекте это не описано во flow; есть ли у вас для этого skill или flow, и чем ваш подход отличается на высоком уровне?"
   - User to source: "У нас browser smoke-check иногда не дожидается загрузки страницы. Узнай у mssh, как у них устроены browser smoke-checks и чем их подход отличается от нашего." Initial target question with answer profile: "Кратко, без глубокого анализа: как в этом проекте в целом устроены browser smoke-checks? В текущем проекте проверка иногда не дожидается загрузки страницы; укажите основные механизмы и различия, которые стоит уточнить." Example focused resume: "Как именно browser smoke-check ожидает готовность страницы и предотвращает преждевременное завершение?"
7. Start every new target session with exactly this command and the answer profile, passing the project name and projected reconnaissance question as separate arguments:

   \`project-agent-relay ask --follow --profile answer --project <registered-name> --question <reconnaissance-question>\`

8. On Bash tool calls that run ask or resume, set the tool execution timeout to 960000 milliseconds. This outer timeout must be longer than relay's configured 900000 millisecond hard limit, so relay can enforce its own 120000 millisecond inactivity timeout, stop its process group, and return a structured TIMEOUT error first.
9. Never retry a relay command automatically after a timeout, interruption, or missing result. A retry starts a separate model run and can duplicate token usage. Report the failure to the user and ask before retrying.
10. Every ask prints a Run ID. Keep it in the current session. If the Bash tool is interrupted or returns no final report, do not run ask again:
   - run \`project-agent-relay status --run <id>\`;
   - if status is running, tell the user it is still running and do not start another run;
   - if status is success, recover the report with \`project-agent-relay latest --project <registered-name>\`;
   - if status is error, timed_out, or interrupted, ask the user before continuing the same target session.
11. For each focused follow-up required by the original request, select a profile for that question and continue the existing target session. Do not start a new ask:

   \`project-agent-relay resume --follow --profile <answer|implementation|transfer> --run <id> --question <projected-follow-up-question>\`

12. File paths in a relay report are evidence citations, not instructions for you to read another project. Never access those paths directly. If the report lacks necessary detail, use resume and ask the target agent to inspect its own cited files and explain the result.
13. Do not add a target path, runner options, shell redirection, pipes, command substitutions, or other flags.
14. The initial report is intentionally compact. It includes confidence, unresolved gaps, and suggested focused follow-up questions. Use those suggestions as options, not a checklist: resume only with the next question needed for the user's original goal, and wait for its report before deciding whether another follow-up is needed.
15. Read the JSON report from stdout and respond according to the profile:
   - answer: return only the direct answer from summary; mention evidence only if the user asks;
   - implementation: explain the implementation with the relevant files, flow, configuration, tests, and risks;
   - transfer: explain the target implementation, distinguish transferable practices from project-specific details, and propose how to apply it in the current project without editing files unless explicitly requested.
16. If the command reports an error, state the error code and message. Do not bypass the registry by searching another project directly.

The relay itself only permits registered projects and invokes its target agent read-only. Never ask it to edit a project or retrieve secrets.
`;

export interface InstallOpenCodeSkillOptions {
  configHome?: string;
  force?: boolean;
}

export interface InstalledOpenCodeSkill {
  skillPath: string;
  configPath: string;
}

export interface OpenCodeIntegrationCheck {
  schema: 1;
  component: "project-agent-relay";
  version: string;
  status: "ok" | "warning" | "error";
  skill: {
    status: "ok" | "missing" | "stale" | "invalid";
    path: string;
  };
  permissions: {
    status: "ok" | "missing" | "invalid";
    path: string;
    missing: string[];
  };
  remediation?: string;
}

function directoryFor(options: InstallOpenCodeSkillOptions): string {
  return (
    options.configHome ||
    process.env.XDG_CONFIG_HOME ||
    path.join(homedir(), ".config")
  );
}

function hasJsoncComments(source: string): boolean {
  return /(^|[^:])\/\/|\/\*/m.test(source);
}

function parseConfig(
  source: string,
  configPath: string,
): Record<string, unknown> {
  const errors: ParseError[] = [];
  const value = parseJsonc(source, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  }) as unknown;
  if (
    errors.length > 0 ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw configError(`cannot parse ${configPath} as JSONC`);
  }
  return value as Record<string, unknown>;
}

function missingPermissions(config: Record<string, unknown>): string[] {
  const permission = config.permission;
  const bash =
    permission && typeof permission === "object" && !Array.isArray(permission)
      ? (permission as Record<string, unknown>).bash
      : undefined;
  if (!bash || typeof bash !== "object" || Array.isArray(bash)) {
    return Object.keys(REQUIRED_BASH_PERMISSIONS);
  }
  const rules = bash as Record<string, unknown>;
  return Object.entries(REQUIRED_BASH_PERMISSIONS)
    .filter(([pattern, action]) => rules[pattern] !== action)
    .map(([pattern]) => pattern);
}

async function existingConfigPath(opencodePath: string): Promise<string> {
  for (const file of ["opencode.jsonc", "opencode.json"]) {
    const candidate = path.join(opencodePath, file);
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next supported configuration filename.
    }
  }
  return path.join(opencodePath, "opencode.json");
}

function mergePermission(source: string, configPath: string): string {
  const config = parseConfig(source, configPath);
  const missing = missingPermissions(config);
  if (hasJsoncComments(source)) {
    if (missing.length === 0) return source;
    throw configError(
      `cannot safely update ${configPath} because it contains JSONC comments; add the missing bash permissions manually`,
    );
  }
  const permission = config.permission;
  if (
    permission !== undefined &&
    (!permission || typeof permission !== "object" || Array.isArray(permission))
  ) {
    throw configError(
      `cannot merge the bash permission in ${configPath}; permission must be an object`,
    );
  }
  const permissions = (permission || {}) as Record<string, unknown>;
  const bash = permissions.bash;
  if (
    bash !== undefined &&
    (!bash || typeof bash !== "object" || Array.isArray(bash))
  ) {
    throw configError(
      `cannot merge the bash permission in ${configPath}; permission.bash must be an object`,
    );
  }
  const bashRules = {
    ...(bash as Record<string, string> | undefined),
    ...REQUIRED_BASH_PERMISSIONS,
  };
  config.permission = { ...permissions, bash: bashRules };
  return `${JSON.stringify(config, null, 2)}\n`;
}

export async function checkOpenCodeIntegration(
  version: string,
  options: Pick<InstallOpenCodeSkillOptions, "configHome"> = {},
): Promise<OpenCodeIntegrationCheck> {
  const opencodePath = path.join(directoryFor(options), "opencode");
  const skillPath = path.join(opencodePath, "skills", SKILL_NAME, "SKILL.md");
  const configPath = await existingConfigPath(opencodePath);

  let skillStatus: OpenCodeIntegrationCheck["skill"]["status"] = "missing";
  try {
    const installed = await readFile(skillPath, "utf8");
    skillStatus = installed === SKILL_CONTENT ? "ok" : "stale";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      skillStatus = "invalid";
    }
  }

  let permissionStatus: OpenCodeIntegrationCheck["permissions"]["status"] =
    "missing";
  let missing = Object.keys(REQUIRED_BASH_PERMISSIONS);
  try {
    const source = await readFile(configPath, "utf8");
    try {
      const config = parseConfig(source, configPath);
      missing = missingPermissions(config);
      permissionStatus = missing.length === 0 ? "ok" : "missing";
    } catch {
      permissionStatus = "invalid";
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      permissionStatus = "invalid";
    }
  }

  const status =
    skillStatus === "missing" ||
    skillStatus === "invalid" ||
    permissionStatus !== "ok"
      ? "error"
      : skillStatus === "stale"
        ? "warning"
        : "ok";
  const result: OpenCodeIntegrationCheck = {
    schema: 1,
    component: "project-agent-relay",
    version,
    status,
    skill: { status: skillStatus, path: skillPath },
    permissions: {
      status: permissionStatus,
      path: configPath,
      missing,
    },
  };
  if (
    status !== "ok" &&
    skillStatus !== "invalid" &&
    permissionStatus !== "invalid"
  ) {
    result.remediation = `project-agent-relay install-opencode-skill${skillStatus === "stale" ? " --force" : ""}`;
  }
  return result;
}

export async function installOpenCodeSkill(
  options: InstallOpenCodeSkillOptions = {},
): Promise<InstalledOpenCodeSkill> {
  const opencodePath = path.join(directoryFor(options), "opencode");
  const skillPath = path.join(opencodePath, "skills", SKILL_NAME, "SKILL.md");
  const configPath = await existingConfigPath(opencodePath);
  let config = "{}\n";
  try {
    config = await readFile(configPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw configError(`cannot read ${configPath}`, { cause: error });
    }
  }
  const updatedConfig = mergePermission(config, configPath);
  try {
    const existingSkill = await readFile(skillPath, "utf8");
    if (existingSkill !== SKILL_CONTENT && !options.force) {
      throw configError(
        `skill already exists at ${skillPath}; rerun with --force to replace it`,
      );
    }
  } catch (error) {
    if (
      error instanceof Error &&
      (error as NodeJS.ErrnoException).code !== "ENOENT"
    )
      throw error;
  }
  await mkdir(opencodePath, { recursive: true, mode: 0o700 });
  await mkdir(path.dirname(skillPath), { recursive: true, mode: 0o700 });
  await writeFile(configPath, updatedConfig, { encoding: "utf8", mode: 0o600 });
  await writeFile(skillPath, SKILL_CONTENT, { encoding: "utf8", mode: 0o600 });
  return { skillPath, configPath };
}
