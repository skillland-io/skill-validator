import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { failsAreaGrade, parseAreaGrade, toAnnotations, toSummary } from "./github";
import { RULES, reportToMarkdown, skillNameOf, validateSkill } from "./index";
import type { Report } from "./types";

const HELP = `Usage: skillland check <path> [options]
       skillland check --installed [options]

Lints an agent skill against the Skillland rules (https://skillland.io/validate/rules).
<path> is a skill folder that holds SKILL.md, or a SKILL.md file. Folders are searched
for every SKILL.md below them. A main file named skill.md or Skill.md is checked too, and
fails the skill-file-name rule. Skills checked together are compared by name.

Options:
  --installed             Check every skill installed on this machine and in the current project:
                          ~/.claude/skills, ~/.agents/skills, ~/.codex/skills, ~/.cursor/skills,
                          ~/.grok/skills and the same folders without ~ from the current
                          folder up to the repository root. Plugin skills are not included.
  --format <f>            text (default), json, or github: annotations on each finding's line
                          in the pull request, plus a job summary when GITHUB_STEP_SUMMARY is set
                          and the outputs score, grade (lowest skill), skills and failed when
                          GITHUB_OUTPUT is set
  --json                  Same as --format json
  --min-score <n>         Exit with code 1 when any skill scores below n (default: fail only on errors)
  --min-area-grade <g>    Exit with code 1 when an area grades below g. "B" applies to every area,
                          "security=A" to one (spec, description, structure, security). Repeatable.
  -h, --help              Show this help

Exit codes: 0 all skills pass, 1 a skill has an error or misses a --min-score or --min-area-grade
limit, 2 bad usage.`;

const MAX_FILE_BYTES = 200_000;
const TEXT_EXT = /\.(md|mdx|markdown|txt|ya?ml|json|py|sh|bash|zsh|js|mjs|cjs|ts|ps1|rb)$/i;
const SKIP_DIRS = new Set(["node_modules", ".git"]);

function walk(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...walk(dir, p));
    } else if (entry.isFile()) out.push(p);
  }
  return out;
}

const MAIN_FILE_RE = /^skill\.md$/i;

/**
 * A file named in the wrong case counts as a skill only when it opens with frontmatter that has a name or
 * description, so a `skill.md` template or doc page in a repo is not checked as a skill.
 */
function looksLikeSkill(file: string): boolean {
  if (path.basename(file) === "SKILL.md") return true;
  try {
    const head = fs.readFileSync(file, "utf8").slice(0, 4000);
    return /^\uFEFF?---\r?\n(?:(?!---)[^\n]*\n)*?(name|description)\s*:/.test(head);
  } catch {
    return false;
  }
}

/** The main file's name as it is on disk (`SKILL.md`, or a wrong case such as `skill.md`), or undefined. */
function mainFile(dir: string): string | undefined {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return undefined;
  }
  if (names.includes("SKILL.md")) return "SKILL.md";
  return names.find((n) => MAIN_FILE_RE.test(n) && fs.statSync(path.join(dir, n)).isFile() && looksLikeSkill(path.join(dir, n)));
}

interface Skill {
  dir: string;
  fileName: string;
  /** Path shown in the output. */
  label: string;
}

function readSkill(skill: Skill, others: { name: string; path: string }[] | undefined): Report {
  const files: Record<string, string> = {};
  for (const rel of walk(skill.dir)) {
    if (rel === skill.fileName || /(^|\/)SKILL\.md$/i.test(rel)) continue;
    const full = path.join(skill.dir, rel);
    const readable = TEXT_EXT.test(rel) && fs.statSync(full).size <= MAX_FILE_BYTES;
    files[rel] = readable ? fs.readFileSync(full, "utf8") : "";
  }
  return validateSkill({
    skillMd: fs.readFileSync(path.join(skill.dir, skill.fileName), "utf8"),
    folderName: path.basename(path.resolve(skill.dir)),
    // Only a name like SKILL.md is judged; any other file passed on purpose is read as the main file.
    fileName: MAIN_FILE_RE.test(skill.fileName) ? skill.fileName : undefined,
    files,
    otherSkills: others,
  });
}

/** The name an agent lists a skill under: frontmatter `name`, else the folder name. */
function skillName(skill: Skill): string {
  // The same parsed name the skill's own checks use, so a list or a block scalar compares the same both ways.
  const name = skillNameOf(fs.readFileSync(path.join(skill.dir, skill.fileName), "utf8"));
  return name || path.basename(path.resolve(skill.dir));
}

const label = (dir: string) => {
  const rel = path.relative(process.cwd(), dir);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) return rel || ".";
  const home = os.homedir();
  return dir.startsWith(home + path.sep) ? `~${dir.slice(home.length)}` : dir;
};

function findSkills(target: string): Skill[] {
  if (fs.statSync(target).isFile()) return [{ dir: path.dirname(target), fileName: path.basename(target), label: label(path.dirname(target)) }];
  const own = mainFile(target);
  if (own) return [{ dir: target, fileName: own, label: label(target) }];
  return walk(target)
    .filter((p) => MAIN_FILE_RE.test(path.posix.basename(p)) && looksLikeSkill(path.join(target, p)))
    .map((p) => ({ dir: path.join(target, path.dirname(p)), fileName: path.posix.basename(p), label: label(path.join(target, path.dirname(p))) }));
}

/** Grok Build (formerly Cursor) reads `.cursor/skills` in its Agents Window and `.grok/skills` in its Terminal UI. */
const SKILL_DIRS = [".claude/skills", ".agents/skills", ".codex/skills", ".cursor/skills", ".grok/skills"];

/** Project folders from the current one up to the repository root (or only the current one outside a repository). */
function projectDirs(): string[] {
  const dirs: string[] = [];
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    dirs.push(dir);
    if (fs.existsSync(path.join(dir, ".git")) || path.dirname(dir) === dir) break;
  }
  return fs.existsSync(path.join(dirs[dirs.length - 1]!, ".git")) ? dirs : [process.cwd()];
}

/** Every skill folder directly inside the skill locations, following symlinks, each real folder once. */
function installedSkills(): Skill[] {
  const roots = [os.homedir(), ...projectDirs().filter((d) => d !== os.homedir())].flatMap((base) => SKILL_DIRS.map((d) => path.join(base, d)));
  const seen = new Set<string>();
  const skills: Skill[] = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root).sort()) {
      const dir = path.join(root, entry);
      let real: string;
      try {
        if (!fs.statSync(dir).isDirectory()) continue;
        real = fs.realpathSync(dir);
      } catch {
        continue;
      }
      const fileName = mainFile(dir);
      if (!fileName || seen.has(real)) continue;
      seen.add(real);
      skills.push({ dir, fileName, label: label(dir) });
    }
  }
  return skills;
}

/** "owner/name" when the workflow runs in a public repo, so the summary can link its skills on skillland.io/check. */
function publicRepo(): string | undefined {
  const repo = process.env.GITHUB_REPOSITORY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!repo || !eventPath || !fs.existsSync(eventPath)) return undefined;
  try {
    const event = JSON.parse(fs.readFileSync(eventPath, "utf8"));
    return event?.repository?.private === false ? repo : undefined;
  } catch {
    return undefined;
  }
}

function main(argv: string[]): number {
  if (argv.includes("-h") || argv.includes("--help") || argv.length === 0) {
    console.log(HELP);
    return argv.length === 0 ? 2 : 0;
  }
  const installed = argv.includes("--installed");
  const [command, ...args] = argv.filter((a) => a !== "--installed");
  const target = installed ? undefined : args[0];
  const rest = installed ? args : args.slice(1);
  if (command !== "check" || (!target && !installed) || (installed && args[0] !== undefined && !args[0].startsWith("-"))) {
    console.error(`Unknown command. Run "skillland --help".`);
    return 2;
  }
  const formatAt = rest.indexOf("--format");
  const format = rest.includes("--json") ? "json" : formatAt === -1 ? "text" : (rest[formatAt + 1] ?? "");
  if (!["text", "json", "github"].includes(format)) {
    console.error("--format needs text, json or github.");
    return 2;
  }
  const areaLimits: NonNullable<ReturnType<typeof parseAreaGrade>>[] = [];
  for (let i = rest.indexOf("--min-area-grade"); i !== -1; i = rest.indexOf("--min-area-grade", i + 1)) {
    const limit = parseAreaGrade(rest[i + 1] ?? "");
    if (!limit) {
      console.error('--min-area-grade needs a grade from A to F, such as "B" or "security=A".');
      return 2;
    }
    areaLimits.push(limit);
  }
  const minAt = rest.indexOf("--min-score");
  const minScore = minAt === -1 ? undefined : Number(rest[minAt + 1]);
  if (minScore !== undefined && !(minScore >= 0 && minScore <= 100)) {
    console.error("--min-score needs a number from 0 to 100.");
    return 2;
  }
  if (target && !fs.existsSync(target)) {
    console.error(`Not found: ${target}`);
    return 2;
  }
  const skills = target ? findSkills(target) : installedSkills();
  if (skills.length === 0) {
    console.error(target ? `No SKILL.md found under ${target}.` : "No installed skills found.");
    return 2;
  }

  const names = skills.map((s) => ({ name: skillName(s), path: s.label }));
  const results = skills.map((s, i) => ({
    path: s.label,
    report: readSkill(s, skills.length > 1 ? names.filter((_, j) => j !== i) : undefined),
  }));
  const failed = results.filter(
    ({ report }) =>
      report.findings.some((f) => f.severity === "error") ||
      (minScore !== undefined && report.score < minScore) ||
      failsAreaGrade(report, areaLimits),
  );

  if (format === "json") console.log(JSON.stringify(results, null, 2));
  else if (format === "github") {
    for (const line of toAnnotations(results)) console.log(line);
    for (const { path: p, report } of results) {
      const mark = failed.some((f) => f.path === p) ? "fail" : "pass";
      console.log(`${mark}  ${report.score} (${report.grade})  ${report.name ?? "SKILL.md"} (${p})`);
    }
    console.log(`${results.length} skill(s) checked against ${RULES.length} rules, ${failed.length} failed.`);
    const outputFile = process.env.GITHUB_OUTPUT;
    if (outputFile) {
      const lowest = results.reduce((a, b) => (b.report.score < a.report.score ? b : a));
      fs.appendFileSync(outputFile, `score=${lowest.report.score}\ngrade=${lowest.report.grade}\nskills=${results.length}\nfailed=${failed.length}\n`);
    }
    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (summaryFile) {
      const repo = publicRepo();
      fs.appendFileSync(summaryFile, toSummary(results, { repo, failed: new Set(failed.map((f) => f.path)) }));
    }
  } else {
    for (const { path: p, report } of results) console.log(`${reportToMarkdown(report, `${report.name ?? "SKILL.md"} (${p})`)}\n`);
    console.log(`${results.length} skill(s) checked against ${RULES.length} rules, ${failed.length} failed.`);
  }
  return failed.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
