import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import {
  isMainModule,
  parseArguments,
  parseRegisterArguments,
  parseResumeArguments,
  resolveCliProfileRecommendation,
} from "../src/cli.js";
import { installOpenCodeSkill } from "../src/opencode-skill.js";

const execFileAsync = promisify(execFile);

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
      version: "0.1.0",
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
