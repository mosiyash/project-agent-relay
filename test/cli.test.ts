import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import {
  createOutputRecoveringRun,
  isMainModule,
  parseArguments,
  parseRegisterArguments,
  parseResumeArguments,
  resolveCliProfileRecommendation,
} from "../src/cli.js";
import { runnerError, runnerOutputLimitError } from "../src/errors.js";
import { installOpenCodeSkill } from "../src/opencode-skill.js";
import type { Runner, RunnerRequest } from "../src/types.js";

const execFileAsync = promisify(execFile);

function recoveryRequest(): RunnerRequest {
  return {
    project: {
      name: "crm",
      aliases: [],
      path: "/srv/crm",
      runner: { type: "opencode" },
      instructionPaths: [],
    },
    projectPath: "/srv/crm",
    prompt: "original prompt",
    timeoutMs: 1_000,
    idleTimeoutMs: 1_000,
    maxOutputBytes: 4_096,
    profile: "implementation",
  };
}

test("recognizes a globally linked CLI symlink as the main module", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "relay-cli-"));
  const target = path.join(directory, "cli.js");
  const link = path.join(directory, "project-agent-relay");
  await writeFile(target, "");
  await symlink(target, link);

  assert.equal(isMainModule(pathToFileURL(target).href, link), true);
  assert.equal(isMainModule(pathToFileURL(target).href, undefined), false);
});

test("parses registration without accepting a project path", () => {
  const options = parseRegisterArguments(["register", "--project", "mailer"]);
  assert.equal(options.project, "mailer");
  assert.throws(
    () =>
      parseRegisterArguments([
        "register",
        "--project",
        "mailer",
        "--path",
        "/tmp/mailer",
      ]),
    /Usage:/,
  );
});

test("parses --follow independently of valued ask options", () => {
  const options = parseArguments([
    "ask",
    "--follow",
    "--project",
    "crm",
    "--profile",
    "answer",
    "--question",
    "How does it work?",
  ]);
  assert.equal(options.follow, "compact");
  assert.equal(options.project, "crm");
  assert.equal(options.profile, "answer");
});

test("supports detailed follow mode and rejects combined follow modes", () => {
  const detailed = parseArguments([
    "ask",
    "--follow-details",
    "--project",
    "crm",
    "--question",
    "How does it work?",
  ]);
  assert.equal(detailed.follow, "details");
  assert.throws(
    () =>
      parseArguments([
        "ask",
        "--follow",
        "--follow-details",
        "--project",
        "crm",
        "--question",
        "How does it work?",
      ]),
    /only one follow mode/,
  );
});

test("defaults to implementation and rejects unknown profiles", () => {
  const options = parseArguments([
    "ask",
    "--project",
    "crm",
    "--question",
    "How does it work?",
  ]);
  assert.equal(options.profile, "implementation");
  assert.throws(
    () =>
      parseArguments([
        "ask",
        "--project",
        "crm",
        "--profile",
        "huge",
        "--question",
        "How does it work?",
      ]),
    /invalid profile/,
  );
});

test("resolves each CLI profile through the shared advisory mapping", () => {
  assert.deepEqual(resolveCliProfileRecommendation("answer", "/srv/crm"), {
    depth: "light",
    source: "current",
    advisory: true,
  });
  assert.deepEqual(
    resolveCliProfileRecommendation("implementation", "/srv/crm"),
    {
      depth: "standard",
      source: "current",
      advisory: true,
    },
  );
  assert.deepEqual(resolveCliProfileRecommendation("transfer", "/srv/crm"), {
    depth: "deep",
    source: "current",
    advisory: true,
  });
});

test("doctor-opencode returns stable JSON and a meaningful exit status", async () => {
  const configHome = await mkdtemp(path.join(tmpdir(), "relay-doctor-"));
  await installOpenCodeSkill({ configHome });
  const cliPath = path.resolve("dist/src/cli.js");

  const healthy = await execFileAsync(
    process.execPath,
    [cliPath, "doctor-opencode"],
    {
      env: { ...process.env, XDG_CONFIG_HOME: configHome },
    },
  );
  const result = JSON.parse(healthy.stdout) as {
    schema: number;
    component: string;
    status: string;
    version: string;
  };
  assert.deepEqual(
    {
      schema: result.schema,
      component: result.component,
      status: result.status,
      version: result.version,
    },
    {
      schema: 1,
      component: "project-agent-relay",
      status: "ok",
      version: "0.2.0",
    },
  );

  await writeFile(
    path.join(configHome, "opencode/skills/project-agent-relay/SKILL.md"),
    "stale\n",
  );
  await assert.rejects(
    execFileAsync(process.execPath, [cliPath, "doctor-opencode"], {
      env: { ...process.env, XDG_CONFIG_HOME: configHome },
    }),
    (error: unknown) => {
      const failure = error as { code?: number; stdout?: string };
      return (
        failure.code === 1 &&
        JSON.parse(failure.stdout || "{}").status === "warning"
      );
    },
  );
});

test("parses a resumed follow-up with a newly selected profile", () => {
  const options = parseResumeArguments([
    "resume",
    "--follow",
    "--run",
    "00000000-0000-4000-8000-000000000000",
    "--profile",
    "answer",
    "--question",
    "Is an external provider used?",
  ]);
  assert.equal(options.profile, "answer");
  assert.equal(options.follow, "compact");
});

test("recovers from oversized output twice in the captured session", async () => {
  const requests: RunnerRequest[] = [];
  let sessionId: string | undefined;
  const runner: Runner = {
    type: "opencode",
    async run(request) {
      requests.push(request);
      if (requests.length === 1) {
        sessionId = "ses_recovery";
        throw runnerOutputLimitError("too large", request.maxOutputBytes);
      }
      if (requests.length === 2)
        throw runnerOutputLimitError("still too large", request.maxOutputBytes);
      return "recovered";
    },
  };
  const attempts: number[] = [];
  const run = createOutputRecoveringRun(
    runner,
    () => sessionId,
    (attempt) => attempts.push(attempt),
  );

  assert.equal(await run(recoveryRequest()), "recovered");
  assert.deepEqual(attempts, [1, 2]);
  assert.equal(requests.length, 3);
  assert.equal(requests[1]?.sessionId, "ses_recovery");
  assert.equal(requests[2]?.sessionId, "ses_recovery");
  assert.equal(requests[1]?.maxSteps, 2);
  assert.equal(requests[1]?.disableTools, true);
  assert.equal(requests[2]?.disableTools, true);
  assert.match(requests[1]?.prompt || "", /at most 3 essential items/);
  assert.match(requests[2]?.prompt || "", /at most 1 indispensable item/);
});

test("does not retry generic runner errors", async () => {
  let calls = 0;
  const failure = runnerError("runner exited");
  const runner: Runner = {
    type: "opencode",
    async run() {
      calls += 1;
      throw failure;
    },
  };
  const run = createOutputRecoveringRun(runner, () => "ses_existing");

  await assert.rejects(run(recoveryRequest()), (error) => error === failure);
  assert.equal(calls, 1);
});

test("stops after two oversized-output recovery attempts", async () => {
  let calls = 0;
  const runner: Runner = {
    type: "opencode",
    async run(request) {
      calls += 1;
      throw runnerOutputLimitError("too large", request.maxOutputBytes);
    },
  };
  const run = createOutputRecoveringRun(runner, () => "ses_existing");

  await assert.rejects(run(recoveryRequest()), /too large/);
  assert.equal(calls, 3);
});

test("shares the two-attempt budget across separate runner phases", async () => {
  let calls = 0;
  const runner: Runner = {
    type: "opencode",
    async run(request) {
      calls += 1;
      if (calls === 1 || calls === 3 || calls === 5)
        throw runnerOutputLimitError("too large", request.maxOutputBytes);
      return `recovered-${calls}`;
    },
  };
  const run = createOutputRecoveringRun(runner, () => "ses_existing");

  assert.equal(await run(recoveryRequest()), "recovered-2");
  assert.equal(await run(recoveryRequest()), "recovered-4");
  await assert.rejects(run(recoveryRequest()), /too large/);
  assert.equal(calls, 5);
});
