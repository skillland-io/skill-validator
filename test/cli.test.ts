import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const CLI = path.resolve(__dirname, "../src/cli.ts");
const TSX = path.resolve(__dirname, "../node_modules/tsx/dist/cli.mjs");
const SKILL = (name: string) => `---
name: ${name}
description: Extracts text and tables from PDF files. Use when the user mentions PDFs or document extraction.
---

# ${name}

## Steps

1. Read the file with \`pdftotext\`.
2. Check the output is not empty.

## Example

\`\`\`bash
pdftotext input.pdf out.txt
\`\`\`
`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "skillland-cli-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function write(rel: string, text: string) {
  const full = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
}

type Result = { path: string; report: { findings: { ruleId: string; message: string }[] } };

function run(args: string[], opts: { cwd?: string; home?: string } = {}): { code: number; results: Result[]; stderr: string } {
  try {
    const out = execFileSync(process.execPath, [TSX, CLI, ...args, "--json"], {
      cwd: opts.cwd ?? tmp,
      env: { ...process.env, HOME: opts.home ?? path.join(tmp, "nohome"), USERPROFILE: opts.home ?? path.join(tmp, "nohome") },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, results: JSON.parse(out), stderr: "" };
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string };
    return { code: err.status, results: err.stdout ? JSON.parse(err.stdout) : [], stderr: err.stderr };
  }
}

const rules = (r: Result) => r.report.findings.map((f) => f.ruleId);

describe("CLI", () => {
  it("checks a lowercase skill.md and fails it, but skips a skill.md that is not a skill", () => {
    write("repo/skills/pdf-tools/skill.md", SKILL("pdf-tools"));
    write("repo/skills/ok-tool/SKILL.md", SKILL("ok-tool"));
    write("repo/docs/skill.md", "# How to write a skill\n");
    const { code, results } = run(["check", "repo"]);
    expect(code).toBe(1);
    expect(results.map((r) => r.path).sort()).toEqual([path.join("repo", "skills", "ok-tool"), path.join("repo", "skills", "pdf-tools")]);
    const lower = results.find((r) => r.path.endsWith("pdf-tools"))!;
    expect(rules(lower)).toContain("skill-file-name");
    expect(rules(results.find((r) => r.path.endsWith("ok-tool"))!)).not.toContain("skill-file-name");
  });

  it("flags two skills with the same name in one run", () => {
    write("dups/a/deploy/SKILL.md", SKILL("deploy"));
    write("dups/b/deploy/SKILL.md", SKILL("Deploy").replace("name: Deploy", "name: deploy"));
    const { results } = run(["check", "dups"]);
    for (const r of results) expect(rules(r)).toContain("duplicate-name");
  });

  it("compares the parsed name both ways for duplicate-name", () => {
    write("folded/a/deploy/SKILL.md", SKILL("deploy").replace("name: deploy", "name: >-\n  deploy"));
    write("folded/b/deploy/SKILL.md", SKILL("deploy"));
    const { results } = run(["check", "folded"]);
    for (const r of results) expect(rules(r)).toContain("duplicate-name");
    write("listed/a/deploy/SKILL.md", SKILL("deploy").replace("name: deploy", "name: [deploy]"));
    write("listed/b/other/SKILL.md", SKILL("other").replace("name: other", "name: deploy"));
    const listed = run(["check", "listed"]).results;
    // The list name fails field-type and falls back to its folder, deploy, on both sides.
    for (const r of listed) expect(rules(r)).toContain("duplicate-name");
  });

  it("--installed finds personal and project skills, follows symlinks and counts each folder once", () => {
    const home = path.join(tmp, "home");
    write("home/.claude/skills/deploy/SKILL.md", SKILL("deploy"));
    write("home/.agents/skills/notes/SKILL.md", SKILL("notes"));
    write("proj/.git/HEAD", "ref: refs/heads/main\n");
    write("proj/.claude/skills/deploy/SKILL.md", SKILL("deploy"));
    fs.mkdirSync(path.join(tmp, "proj/sub"), { recursive: true });
    fs.symlinkSync(path.join(home, ".agents/skills/notes"), path.join(tmp, "proj/.claude/skills/notes"), "dir");
    const { results } = run(["check", "--installed"], { cwd: path.join(tmp, "proj/sub"), home });
    expect(results).toHaveLength(3);
    const deploys = results.filter((r) => r.path.endsWith("deploy"));
    expect(deploys).toHaveLength(2);
    for (const r of deploys) expect(rules(r)).toContain("duplicate-name");
    expect(results.some((r) => r.path.startsWith("~"))).toBe(true);
  });

  it("--installed with nothing installed exits 2", () => {
    fs.mkdirSync(path.join(tmp, "empty"), { recursive: true });
    const { code, stderr } = run(["check", "--installed"], { cwd: path.join(tmp, "empty"), home: path.join(tmp, "empty") });
    expect(code).toBe(2);
    expect(stderr).toContain("No installed skills found.");
  });
});
