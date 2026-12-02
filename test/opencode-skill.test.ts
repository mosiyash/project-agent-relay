import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { RelayError } from "../src/errors.js";
import {
  checkOpenCodeIntegration,
  installOpenCodeSkill,
} from "../src/opencode-skill.js";

test("installs the global skill and a narrow relay bash permission", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const result = await installOpenCodeSkill({ configHome });
  const skill = await readFile(result.skillPath, "utf8");
  const config = JSON.parse(await readFile(result.configPath, "utf8")) as {
    permission: { bash: Record<string, string> };
  };
  assert.match(skill, /name: project-agent-relay/);
  assert.match(skill, /connect or register the current project/);
  assert.match(skill, /Do not add a target path/);
  assert.match(skill, /message is addressed to you, the source agent/);
  assert.match(skill, /not necessarily a ready-made question/);
  assert.match(
    skill,
    /preserve the user's intent rather than their exact wording/,
  );
  assert.match(skill, /answerable using only files in the target project/);
  assert.match(skill, /stated local symptom, current behavior, or constraint/);
  assert.match(
    skill,
    /provided by the user or verified in the current project/,
  );
  assert.match(skill, /inspect the current project or ask focused questions/);
  assert.match(skill, /compare it with the supplied local context/);
  assert.match(skill, /Use staged research/);
  assert.match(
    skill,
    /every new target session must start with the answer profile/,
  );
  assert.match(skill, /even when the user's question looks short or narrow/);
  assert.match(skill, /phrase the initial question as reconnaissance/);
  assert.match(skill, /brief high-level answer without deep analysis/);
  assert.match(skill, /minimum necessary inspection/);
  assert.match(skill, /wait for that initial report/);
  assert.match(skill, /one focused follow-up at a time/);
  assert.match(skill, /continue the existing target session/);
  assert.match(skill, /do not request every possible detail/);
  assert.match(skill, /Never ask the target agent to inspect/);
  assert.match(skill, /Кратко, без глубокого анализа/);
  assert.match(skill, /как в этом проекте оформляют таблицы/);
  assert.match(skill, /В текущем проекте это не описано во flow/);
  assert.match(skill, /чем ваш подход отличается на высоком уровне/);
  assert.match(
    skill,
    /browser smoke-check иногда не дожидается загрузки страницы/,
  );
  assert.match(
    skill,
    /Как именно browser smoke-check ожидает готовность страницы/,
  );
  assert.match(
    skill,
    /project-agent-relay ask --follow --profile answer --project/,
  );
  assert.match(skill, /set the tool execution timeout to 960000 milliseconds/);
  assert.match(skill, /Never retry a relay command automatically/);
  assert.match(skill, /project-agent-relay status --run/);
  assert.match(skill, /project-agent-relay resume --follow/);
  assert.equal(config.permission.bash["project-agent-relay ask *"], "allow");
  assert.equal(config.permission.bash["project-agent-relay resume *"], "allow");
  assert.equal(config.permission.bash["project-agent-relay status *"], "allow");
  assert.equal(config.permission.bash["project-agent-relay latest *"], "allow");
  assert.equal(
    config.permission.bash["project-agent-relay register --project *"],
    "allow",
  );
  assert.match(skill, /registers only the current working directory/);
  assert.equal(
    result.skillPath,
    path.join(
      configHome,
      "opencode",
      "skills",
      "project-agent-relay",
      "SKILL.md",
    ),
  );
});

test("preserves existing configuration and requires force for a changed skill", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const configPath = path.join(configHome, "opencode", "opencode.jsonc");
  await mkdir(path.dirname(configPath), { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify({
      model: "example/model",
      permission: { bash: { "git status *": "allow" } },
    }),
  );
  const first = await installOpenCodeSkill({ configHome });
  const config = JSON.parse(await readFile(configPath, "utf8")) as {
    model: string;
    permission: { bash: Record<string, string> };
  };
  assert.equal(config.model, "example/model");
  assert.equal(config.permission.bash["git status *"], "allow");
  await writeFile(first.skillPath, "user-owned skill");
  await assert.rejects(
    installOpenCodeSkill({ configHome }),
    (error: unknown) => error instanceof RelayError && error.code === "CONFIG",
  );
  await installOpenCodeSkill({ configHome, force: true });
});

test("refuses to rewrite JSONC comments", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const configPath = path.join(configHome, "opencode", "opencode.jsonc");
  await mkdir(path.dirname(configPath), { recursive: true });
  await writeFile(
    configPath,
    '{\n  // keep this comment\n  "model": "example/model"\n}\n',
  );
  await assert.rejects(
    installOpenCodeSkill({ configHome }),
    (error: unknown) => error instanceof RelayError && error.code === "CONFIG",
  );
});

test("checks commented JSONC and refreshes only a stale skill", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const installed = await installOpenCodeSkill({ configHome });
  const commentedConfig = `{
  // Relay permissions are maintained manually.
  "permission": {
    "bash": {
      "project-agent-relay ask *": "allow",
      "project-agent-relay resume *": "allow",
      "project-agent-relay status *": "allow",
      "project-agent-relay latest *": "allow",
      "project-agent-relay register --project *": "allow",
    },
  },
}
`;
  await writeFile(installed.configPath, commentedConfig);
  await writeFile(installed.skillPath, "stale\n");

  const stale = await checkOpenCodeIntegration("0.1.0", { configHome });
  assert.equal(stale.status, "warning");
  assert.equal(stale.permissions.status, "ok");
  await installOpenCodeSkill({ configHome, force: true });

  assert.equal(await readFile(installed.configPath, "utf8"), commentedConfig);
  assert.equal(
    (await checkOpenCodeIntegration("0.1.0", { configHome })).status,
    "ok",
  );
});

test("reports invalid configuration as structured diagnostic state", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const installed = await installOpenCodeSkill({ configHome });
  await writeFile(installed.configPath, "{ invalid\n");

  const result = await checkOpenCodeIntegration("0.1.0", { configHome });
  assert.equal(result.status, "error");
  assert.equal(result.permissions.status, "invalid");
});

test("reports a healthy installed OpenCode integration", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  await installOpenCodeSkill({ configHome });

  const result = await checkOpenCodeIntegration("0.1.0", { configHome });
  assert.equal(result.status, "ok");
  assert.equal(result.skill.status, "ok");
  assert.equal(result.permissions.status, "ok");
  assert.deepEqual(result.permissions.missing, []);
  assert.equal(result.remediation, undefined);
});

test("reports stale skill and missing permissions with remediation", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const installed = await installOpenCodeSkill({ configHome });
  await writeFile(installed.skillPath, "stale skill\n");

  const stale = await checkOpenCodeIntegration("0.1.0", { configHome });
  assert.equal(stale.status, "warning");
  assert.equal(stale.skill.status, "stale");
  assert.equal(
    stale.remediation,
    "project-agent-relay install-opencode-skill --force",
  );

  await writeFile(installed.configPath, "{}\n");
  const missingPermissions = await checkOpenCodeIntegration("0.1.0", {
    configHome,
  });
  assert.equal(missingPermissions.status, "error");
  assert.equal(missingPermissions.permissions.status, "missing");
  assert.equal(missingPermissions.permissions.missing.length, 5);
});

test("reports a missing OpenCode integration without mutating config", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-skill-"));
  const result = await checkOpenCodeIntegration("0.1.0", { configHome });

  assert.equal(result.status, "error");
  assert.equal(result.skill.status, "missing");
  assert.equal(result.permissions.status, "missing");
  assert.equal(
    result.remediation,
    "project-agent-relay install-opencode-skill",
  );
});
