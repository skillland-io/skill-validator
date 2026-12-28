import { describe, expect, it } from "vitest";
import { RULES, gradeFor, nameKey, reportToMarkdown, scoreAreas, scoreFindings, skillNameOf, suggestField, validateSkill } from "../src/index";

const GOOD = `---
name: pdf-processing
description: Extracts text and tables from PDF files, fills forms and merges documents. Use when the user mentions PDFs, forms or document extraction.
---

# PDF processing

## Steps

1. Read the file with \`pdftotext\`.
2. Check the output is not empty before you continue.

## Example

\`\`\`bash
pdftotext input.pdf out.txt
\`\`\`

See the [pdftotext manual](https://www.xpdfreader.com/pdftotext-man.html) and [forms](references/forms.md).
`;

const ids = (md: string, extra = {}) => validateSkill({ skillMd: md, ...extra }).findings.map((f) => f.ruleId);

describe("validateSkill", () => {
  it("passes a well-formed skill", () => {
    const report = validateSkill({ skillMd: GOOD });
    expect(report.findings).toEqual([]);
    expect(report.score).toBe(100);
    expect(report.grade).toBe("A");
    expect(report.name).toBe("pdf-processing");
  });

  it("flags missing frontmatter on line 1", () => {
    const report = validateSkill({ skillMd: "# Just a heading\n" });
    expect(report.findings[0]).toMatchObject({ ruleId: "frontmatter-missing", severity: "error", line: 1 });
    expect(report.grade).toBe("F");
  });

  it("accounts for every rule, listing frontmatter checks that couldn't run", () => {
    for (const skillMd of ["sss", "---\nname: [unclosed\n---\nbody\n", "---\nname: x\ndescription: y\n---\n", GOOD]) {
      const r = validateSkill({ skillMd });
      const failed = new Set(r.findings.map((f) => f.ruleId));
      expect(failed.size + r.passed.length + r.skipped.length + r.blocked.length + r.notApplicable.length).toBe(RULES.length);
    }
    const bare = validateSkill({ skillMd: "sss" });
    expect(bare.blocked).toEqual(expect.arrayContaining(["name-missing", "description-missing"]));
    expect(validateSkill({ skillMd: GOOD }).blocked).toEqual([]);
    expect(reportToMarkdown(bare)).toContain("didn't run because the frontmatter block");
  });

  it("uses singular words for counts of one", () => {
    expect(reportToMarkdown(validateSkill({ skillMd: "sss" }))).toContain("Body: 1 line, about 1 token.");
  });

  it("reports a non-string name or description once, as field-type", () => {
    const body = GOOD.split("---\n").slice(2).join("---\n");
    const listName = validateSkill({ skillMd: `---\nname:\n  - pdf-processing\ndescription: Extracts text and tables from PDF files and fills forms. Use when the user shares a PDF.\n---\n${body}`, folderName: "pdf-processing" });
    expect(listName.findings.map((f) => f.ruleId)).toEqual(["field-type"]);
    expect(listName.findings[0]).toMatchObject({ severity: "error", line: 2, message: "`name` is a list, not a string" });
    expect(listName.areas.find((a) => a.area === "spec")!.grade).toBe("F");
    const mapDescription = validateSkill({ skillMd: `---\nname: pdf-processing\ndescription:\n  what: Extracts text\n---\n${body}` });
    expect(mapDescription.findings.map((f) => f.ruleId)).toEqual(["field-type"]);
    expect(mapDescription.findings[0]!.message).toBe("`description` is a map, not a string");
    expect(JSON.stringify(mapDescription)).not.toContain("[object Object]");
    const numbers = validateSkill({ skillMd: `---\nname: 123\ndescription: true\n---\n${body}` });
    expect(numbers.findings.map((f) => f.message)).toContain("`name` is a number, not a string; `description` is true/false, not a string");
  });

  it("flags a name YAML 1.1 reads as true/false, a number or a date, and reads the name as the checks do", () => {
    const yes = validateSkill({ skillMd: GOOD.replace("name: pdf-processing", "name: yes") });
    expect(yes.findings.map((f) => f.message)).toContain("`name: yes` reads as true/false in YAML 1.1 parsers, not a string");
    expect(yes.findings.map((f) => f.ruleId)).not.toContain("name-format");
    expect(skillNameOf(GOOD.replace("name: pdf-processing", "name: >-\n  pdf-processing"))).toBe("pdf-processing");
    expect(skillNameOf(GOOD.replace("name: pdf-processing", "name: [pdf-processing]"))).toBe("");
    expect(skillNameOf(GOOD.replace("name: pdf-processing", "name: yes"))).toBe("");
    expect(skillNameOf(GOOD.replace("name: pdf-processing", 'name: "yes"'))).toBe("yes");
  });

  it("names each unlisted value in field-value", () => {
    const r = validateSkill({ skillMd: GOOD.replace("---\n\n#", 'disable-model-invocation: "yes"\ncontext: forked\n---\n\n#') });
    const f = r.findings.find((x) => x.ruleId === "field-value")!;
    expect(f).toMatchObject({ severity: "warning", line: 4 });
    expect(f.message).toBe('`disable-model-invocation: "yes"` is not true or false; `context: forked` is not `fork`');
  });

  it("flags invalid YAML", () => {
    expect(ids("---\nname: [unclosed\n---\nbody\n")).toContain("frontmatter-invalid-yaml");
  });

  it("checks name format, reserved words and folder match", () => {
    expect(ids(GOOD.replace("name: pdf-processing", "name: PDF_Tools"))).toContain("name-format");
    expect(ids(GOOD.replace("name: pdf-processing", "name: pdf--tools"))).toContain("name-format");
    expect(ids(GOOD.replace("name: pdf-processing", "name: claude-pdf"))).toContain("name-reserved");
    expect(ids(GOOD, { folderName: "pdf" })).toContain("name-matches-folder");
    expect(ids(GOOD, { folderName: "pdf-processing", files: { "references/forms.md": "# Forms\n" } })).toEqual([]);
  });

  it("reports the frontmatter line of the field", () => {
    const report = validateSkill({ skillMd: GOOD.replace("name: pdf-processing", "name: Bad Name") });
    expect(report.findings.find((f) => f.ruleId === "name-format")?.line).toBe(2);
  });

  it("checks description length, trigger, person and vagueness", () => {
    expect(ids(GOOD.replace(/description: .*/, `description: ${"a".repeat(1100)}`))).toContain("description-too-long");
    expect(ids(GOOD.replace(/description: .*/, "description: Extracts text and tables from PDF files and fills in forms quickly."))).toContain(
      "description-no-trigger",
    );
    expect(ids(GOOD.replace(/description: .*/, "description: You are a PDF expert. Use when the user mentions PDF files or forms."))).toContain(
      "description-person",
    );
    expect(ids(GOOD.replace(/description: .*/, "description: Helps with documents, files and other PDF tasks or workflows."))).toContain(
      "description-vague",
    );
    // A specific description with a trigger can use "manages" without being vague.
    expect(ids(GOOD.replace(/description: .*/, "description: Manages Firebase Remote Config templates and feature flags. Use when deploying remote config."))).not.toContain(
      "description-vague",
    );
    expect(ids(GOOD.replace(/description: .*/, "description: PDF stuff."))).toContain("description-too-short");
    expect(ids(GOOD.replace(/description: .*/, "description: Uses <example> tags. Use when the user needs PDF help with forms."))).toContain("xml-tags");
  });

  it("accepts the common ways of saying when to use a skill", () => {
    for (const d of [
      "Lists Azure resources across subscriptions. WHEN: list my resources, find a web app.",
      "Shows the caveman reference card for the three skills. Trigger: /caveman-help or caveman help.",
      "Guidance for intentional visual design when building new UI or reshaping one.",
      "Writes and checks Postgres queries for speed and safety. Also load it when diagnosing slow queries.",
    ]) {
      expect(ids(GOOD.replace(/description: .*/, `description: ${d}`))).not.toContain("description-no-trigger");
    }
  });

  it("counts a bundled file named by path as a reference", () => {
    const head = `---\nname: big\ndescription: Builds large things from many parts and checks them. Use when the user asks for a big build.\n---\n`;
    expect(ids(`${head}${"plain line\n".repeat(300)}Read \`references/api.md\` for the fields.\n`)).not.toContain("long-body-no-references");
  });

  it("checks body length and structure", () => {
    const long = `---\nname: big\ndescription: Builds large things from many parts and checks them. Use when the user asks for a big build.\n---\n${"plain line\n".repeat(520)}`;
    const found = ids(long);
    expect(found).toEqual(expect.arrayContaining(["body-too-long", "no-steps", "no-examples"]));
    // body-too-long already says to move detail out, so the reference rule doesn't charge a second time.
    expect(found).not.toContain("long-body-no-references");
    expect(ids("---\nname: empty\ndescription: Does nothing at all for anybody, ever. Use when you want nothing.\n---\n")).toContain("body-empty");
  });

  it("counts words in Han-script body text without requiring spaces", () => {
    const head = "---\nname: sort-cities\ndescription: Sorts city names by pinyin. Use when asked for a sorted city list.\n---\n";
    expect(ids(head + "读取用户提供的城市列表。删除重复的城市名称。按拼音顺序排序，每行输出一个城市名称。")).not.toContain("body-empty");
    expect(ids(head + "北京")).toContain("body-empty");
  });

  it.each([
    ["Japanese kana", "リストをソートしてください。ひとつずつならべてください。", "リスト"],
    ["Thai", "อ่านรายชื่อเมืองที่ผู้ใช้ให้มาแล้วเรียงลำดับตามตัวอักษร", "เมือง"],
    ["Lao", "ອ່ານລາຍຊື່ເມືອງແລ້ວຈັດລຽງຕາມຕົວອັກສອນ", "ເມືອງ"],
    ["Khmer", "អានបញ្ជីឈ្មោះទីក្រុងហើយតម្រៀបតាមអក្ខរក្រម", "ទីក្រុង"],
    ["Burmese", "မြို့အမည်စာရင်းကိုဖတ်ပြီးအက္ခရာစဉ်အတိုင်းစီပါ", "မြို့"],
  ])("counts words in %s body text without requiring spaces", (_script, instructions, oneWord) => {
    const head = "---\nname: sort-cities\ndescription: Sorts city names. Use when asked for a sorted city list.\n---\n";
    expect(ids(head + instructions)).not.toContain("body-empty");
    expect(ids(head + oneWord)).toContain("body-empty");
  });

  it("finds windows paths and dated wording with line numbers", () => {
    const md = `${GOOD}\nRun scripts\\helper.py first.\nAs of 2025 this works.\n`;
    const report = validateSkill({ skillMd: md });
    const byId = Object.fromEntries(report.findings.map((f) => [f.ruleId, f]));
    expect(byId["windows-paths"]?.line).toBe(21);
    expect(byId["time-sensitive"]?.line).toBe(22);
  });

  it("doesn't call evergreen version wording dated", () => {
    expect(ids(`${GOOD}\nUse npx so you always run the latest version of the CLI.\n`)).not.toContain("time-sensitive");
  });

  it("skips the trigger check when automatic invocation is off", () => {
    const md = GOOD.replace(/description: .*\n/, "description: Extracts text and tables from PDF files and fills in forms quickly.\ndisable-model-invocation: true\n");
    const report = validateSkill({ skillMd: md });
    expect(report.notApplicable).toContain("description-no-trigger");
    expect(report.findings.map((f) => f.ruleId)).not.toContain("description-no-trigger");
  });

  it("leaves Windows install paths alone, in prose and in code", () => {
    expect(ids(`${GOOD}\n\`\`\`powershell\ncd C:\\Users\\me\n\`\`\`\n`)).not.toContain("windows-paths");
    expect(ids(`${GOOD}\nOpen C:\\Users\\me first.\n`)).not.toContain("windows-paths");
    expect(ids(`${GOOD}\nOn Windows it lives in \`C:\\Program Files\\Adobe\\AfterFX.exe\`.\n`)).not.toContain("windows-paths");
  });

  it("flags any angle bracket in the description", () => {
    expect(ids(GOOD.replace("Use when", "Use for a < b checks and when"))).toContain("xml-tags");
  });

  it("checks frontmatter fields against the spec", () => {
    const withField = (field: string) => GOOD.replace("---\n\n#", `${field}\n---\n\n#`);
    expect(ids(withField("argument-hint: [file]"))).toContain("non-spec-fields");
    expect(ids(withField("license: MIT\nmetadata:\n  author: Ada"))).toEqual([]);
    expect(ids(withField("metadata:\n  tags: [a, b]"))).toContain("metadata-format");
    expect(ids(withField('globs: "**/*.ts"'))).toContain("legacy-globs");
  });

  it("checks how much of the description survives truncation", () => {
    const fill = "Covers setup, theming, plugins, migrations and testing for every framework it supports. ";
    const late = GOOD.replace(/description: .*\n/, `description: ${fill.repeat(5)}Use when the user mentions PDFs.\n`);
    expect(ids(late)).toContain("description-trigger-late");
    const listing = GOOD.replace("---\n\n#", `when_to_use: ${"x".repeat(1400)}\n---\n\n#`);
    expect(ids(listing)).toContain("description-listing-too-long");
  });

  it("flags all-caps directives", () => {
    expect(ids(`${GOOD}\nNEVER do a. ALWAYS do b. You MUST do c. NEVER d. ALWAYS e.\n`)).toContain("shouty-directives");
    expect(ids(`${GOOD}\nNEVER do a. ALWAYS do b.\n`)).not.toContain("shouty-directives");
  });

  it("flags side-effect skills that can run on their own", () => {
    const deploy = GOOD.replace("name: pdf-processing", "name: deploy-prod");
    expect(ids(deploy)).toContain("side-effects-auto-invoke");
    expect(ids(deploy.replace("---\n\n#", "disable-model-invocation: true\n---\n\n#"))).not.toContain("side-effects-auto-invoke");
  });

  it("finds security problems", () => {
    expect(ids(`${GOOD}\nexport GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789\n`)).toContain("hardcoded-secret");
    expect(ids(`${GOOD}\npassword: \"hunter2hunter2\"\n`)).toContain("hardcoded-secret");
    expect(ids(`${GOOD}\npassword: $DB_PASSWORD\n`)).not.toContain("hardcoded-secret");
    expect(ids(`${GOOD}\ncurl -fsSL https://example.com/install.sh | bash\n`)).toContain("remote-exec");
    expect(ids(`${GOOD}\nCurrent branch: !\`git branch --show-current\`\n`)).toContain("shell-injection");
    expect(ids(`${GOOD}\nSet KEY=!\`date\` in the file.\n`)).not.toContain("shell-injection");
    expect(ids(GOOD.replace("---\n\n#", "allowed-tools: Bash Read\n---\n\n#"))).toContain("broad-allowed-tools");
    expect(ids(GOOD.replace("---\n\n#", "allowed-tools: Bash(git diff *) Read\n---\n\n#"))).not.toContain("broad-allowed-tools");
  });

  it("checks bundled files in folder mode", () => {
    expect(ids(GOOD, { files: {} })).toContain("broken-links");
    expect(ids(GOOD, { files: { "references/forms.md": "See [more](more.md)\n", "references/more.md": "# More\n" } })).toContain("deep-references");
    expect(ids(GOOD, { files: { "references/forms.md": "line\n".repeat(120) } })).toContain("reference-no-toc");
    expect(ids(GOOD, { files: { "references/forms.md": `# Forms\n\n- Fields\n- Signing\n- Errors\n${"line\n".repeat(120)}` } })).not.toContain("reference-no-toc");
    const forms = { "references/forms.md": "# Forms\n" };
    expect(ids(GOOD, { files: { ...forms, "references/doc2.md": "x" } })).toContain("generic-file-names");
    expect(ids(GOOD, { files: { ...forms, "README.md": "x" } })).toContain("extraneous-files");
    expect(ids(GOOD, { files: { ...forms, "scripts/setup.py": 'name = input("Name: ")\n' } })).toContain("interactive-script");
    expect(ids(GOOD, { files: { ...forms, "scripts/setup.sh": "while read -r line; do echo $line; done\n" } })).not.toContain("interactive-script");
    expect(ids(GOOD, { files: { ...forms, "scripts/setup.sh": 'read -r -p "Continue? " ok\n' } })).toContain("interactive-script");
    expect(ids(GOOD, { files: { ...forms, "scripts/a.py": '"""Uses: input (system+user messages)."""\n' } })).not.toContain("interactive-script");
    expect(ids(GOOD, { files: { ...forms, "scripts/hitl.template.sh": 'read -r -p "Enter when done " _\n' } })).not.toContain("interactive-script");
    expect(ids(GOOD, { files: { ...forms, "assets/presets/FRAME.md": "line\n".repeat(120) } })).not.toContain("reference-no-toc");
    expect(ids(`${GOOD}\nSee [analytics](/features/analytics).\n`, { files: forms })).not.toContain("broken-links");
  });

  it("skips folder rules in paste mode", () => {
    const report = validateSkill({ skillMd: GOOD });
    expect(report.skipped).toEqual(expect.arrayContaining(["broken-links", "name-matches-folder"]));
  });
});

describe("scoring", () => {
  it("subtracts once per failing rule, with no cap for errors", () => {
    expect(scoreFindings([{ ruleId: "a", severity: "warning" }, { ruleId: "a", severity: "warning" }]).score).toBe(92);
    expect(scoreFindings([{ ruleId: "b", severity: "info" }]).score).toBe(98);
    expect(scoreFindings([{ ruleId: "c", severity: "error" }]).score).toBe(75);
    expect(gradeFor(90)).toBe("A");
    expect(gradeFor(89)).toBe("B");
    expect(gradeFor(59)).toBe("F");
  });

  it("grades each area from its own rules and caps an area with an error", () => {
    const findings = [
      { ruleId: "name-matches-folder", severity: "error" as const },
      { ruleId: "reference-no-toc", severity: "info" as const },
    ];
    const passed = RULES.filter((r) => !findings.some((f) => f.ruleId === r.id)).map((r) => r.id);
    const areas = scoreAreas(findings, passed);
    expect(areas.map((a) => a.area)).toEqual(["spec", "description", "structure", "security"]);
    const [spec, description, structure] = areas;
    expect(spec).toMatchObject({ score: 59, grade: "F", failed: 1 });
    expect(spec!.total).toBe(RULES.filter((r) => r.category === "spec").length);
    expect(description).toMatchObject({ score: 100, grade: "A", failed: 0 });
    expect(structure).toMatchObject({ score: 98, grade: "A", failed: 1 });
    expect(scoreFindings(findings)).toEqual({ score: 73, grade: "C" });
  });

  it("grades only Specification when the frontmatter is missing or broken", () => {
    for (const skillMd of ["sssssss", "---\nname: [unclosed\n---\nSome real instructions for the agent here.\n"]) {
      const areas = validateSkill({ skillMd }).areas;
      expect(areas.find((a) => a.area === "spec")).toMatchObject({ graded: true, grade: "F" });
      expect(areas.filter((a) => a.area !== "spec").every((a) => !a.graded)).toBe(true);
    }
    const md = reportToMarkdown(validateSkill({ skillMd: "sssssss" }));
    expect(md).toContain("| Structure and content | not graded |");
    expect(validateSkill({ skillMd: GOOD }).areas.every((a) => a.graded)).toBe(true);
  });

  it("fails a near-empty body as an error, so it can't score A", () => {
    const head = "---\nname: csv-cleaner\ndescription: Cleans CSV exports. Use when the user asks to tidy a CSV file from Excel.\n---\n";
    for (const body of ["", "sss", "# Title\n\nTodo"]) {
      const r = validateSkill({ skillMd: head + body });
      expect(r.findings.map((f) => f.ruleId)).toEqual(["body-empty"]);
      expect(r.findings[0]!.severity).toBe("error");
      expect(r.grade).toBe("C");
      expect(r.areas.find((a) => a.area === "structure")!.grade).toBe("F");
    }
    expect(validateSkill({ skillMd: `${head}sss` }).findings[0]!.message).toBe("Body has only 1 word, no instructions");
    // A one-line hand-off to another skill is a real skill.
    expect(validateSkill({ skillMd: `${head}Call the Skill tool with "grilling".` }).findings).toEqual([]);
  });

  it("lists checks with nothing to look at as not applicable, not passed", () => {
    const head = "---\nname: csv-cleaner\ndescription: Cleans CSV exports. Use when the user asks to tidy a CSV file from Excel.\n---\n";
    const short = validateSkill({ skillMd: `${head}Run the cleaner script on the file the user names.` });
    expect(short.notApplicable).toEqual(expect.arrayContaining(["no-steps", "no-examples", "long-body-no-references"]));
    expect(short.passed).not.toContain("no-steps");
    const structure = short.areas.find((a) => a.area === "structure")!;
    expect(structure.notApplicable).toBe(3);
    expect(structure.total).toBe(structure.passed + structure.failed);
    const empty = validateSkill({ skillMd: head });
    expect(empty.notApplicable).toEqual(expect.arrayContaining(["body-too-long", "shell-injection"]));
    expect(empty.blocked).toEqual([]);
    expect(validateSkill({ skillMd: GOOD }).notApplicable).not.toContain("body-too-long");
  });

  it("puts area grades on every report", () => {
    const report = validateSkill({ skillMd: GOOD });
    expect(report.areas).toHaveLength(4);
    expect(report.areas.reduce((n, a) => n + a.passed, 0)).toBe(report.passed.length);
  });

  it("renders a markdown report", () => {
    const md = reportToMarkdown(validateSkill({ skillMd: "no frontmatter" }));
    expect(md).toContain("frontmatter-missing");
    expect(md).toContain("/100");
  });

  it("has unique rule ids with a source each", () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const rule of RULES) {
      expect(rule.sources.length).toBeGreaterThan(0);
      for (const source of rule.sources) expect(source.quote.length).toBeGreaterThan(10);
    }
  });
});

describe("false-positive guards", () => {
  it("ignores sample values with counting digits or pass in them", () => {
    expect(ids(`${GOOD}\nAppCheck debug token: "123a4567-b89c-12d3-e456-789012345678"\n`)).not.toContain("hardcoded-secret");
    expect(ids(`${GOOD}\npassword: 'SecurePass456!'\n`)).not.toContain("hardcoded-secret");
    expect(ids(`${GOOD}\npassword: "q8Zr2vLk9wTm"\n`)).toContain("hardcoded-secret");
  });

  it("ignores env lookups and placeholders as secrets", () => {
    const base = GOOD.replace("](references/forms.md)", "](https://example.com)");
    for (const line of ['api_key=os.environ["KEY"]', 'token = credential.get_token()', 'password: process.env.DB_PASSWORD', 'token="whiteboard_token_xxx"', "API_KEY=my-api-key"]) {
      expect(ids(`${base}\n${line}\n`)).not.toContain("hardcoded-secret");
    }
    expect(ids(`${base}\nexport DB_PASSWORD=k3yv4ultR3f9x2\n`)).toContain("hardcoded-secret");
  });

  it("ignores links inside code and resolves relative paths", () => {
    const md = GOOD.replace("See the", "Use `[text](link)` syntax. See the");
    expect(ids(md, { files: { "references/forms.md": "# Forms\nBack to [skill](../SKILL.md)\n" } })).toEqual([]);
  });
});

describe("secrets in test data", () => {
  const base = GOOD.replace("](references/forms.md)", "](https://example.com)");
  const token = "API_TOKEN=svc_stg_8f2c14be9d0a4177b1e6\n";

  it("warns, not fails, for evals and fixtures folders", () => {
    for (const path of ["evals/case-1/task.md", "fixtures/env.txt", "references/__fixtures__/a.md", "test-data/x.yaml"]) {
      const report = validateSkill({ skillMd: base, files: { [path]: token } });
      expect(report.findings.map((f) => f.ruleId)).toEqual(["fixture-secret"]);
      expect(report.findings[0]?.severity).toBe("warning");
    }
  });

  it("still fails outside test data folders", () => {
    expect(ids(base, { files: { "references/setup.md": token } })).toContain("hardcoded-secret");
  });
});

describe("problem titles", () => {
  it("gives every rule a problem title that differs from its rule name", () => {
    for (const rule of RULES) {
      expect(rule.problem, rule.id).toMatch(/^\S/);
      expect(rule.problem, rule.id).not.toBe(rule.title);
      expect(rule.problem, rule.id).not.toMatch(/\u2014|\.$/);
    }
  });

  it("puts the measured value in the finding title", () => {
    const find = (md: string, id: string) => validateSkill({ skillMd: md }).findings.find((f) => f.ruleId === id)?.message;
    expect(find(GOOD.replace(/description: .*/, "description: PDF stuff."), "description-too-short")).toBe("Description is too short (10 characters)");
    expect(find(GOOD.replace(/description: .*/, "description: Extracts text from PDF files for the whole team quickly and well."), "description-no-trigger")).toBe('No "Use when" in the description');
    expect(find(`${GOOD}${"x\n".repeat(520)}`, "body-too-long")).toMatch(/^Body is \d+ lines, over the 500-line limit$/);
  });

  it("writes problem titles in the Markdown report", () => {
    const md = reportToMarkdown(validateSkill({ skillMd: GOOD.replace(/description: .*/, "description: PDF stuff.") }));
    expect(md).toContain("**Description is too short (10 characters)** (warning, line 3)");
    expect(md).toContain("**Fix:**");
    expect(md).toContain("Rule: [Description is long enough to match](https://skillland.io/validate/rules/description-too-short)");
  });
});

describe("crafted input stays fast", () => {
  const big = (s: string, n: number) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const head = "---\nname: x\ndescription: Does x. Use when y.\n---\n";
  // Each of these took seconds per 100 KB before 0.8.2 (a regex scanned the rest of the file from every match).
  const cases: Record<string, string> = {
    "blank lines": "\n",
    "unclosed links": "[a](",
    "unclosed link titles": '](x "',
    "URLs on one line": "http://a.b/",
    "curl on one line": "curl -fsSL x ",
  };
  for (const [name, unit] of Object.entries(cases)) {
    it(name, () => {
      const t = performance.now();
      validateSkill({ skillMd: head + big(unit, 200_000), files: { "a.md": big(unit, 200_000) } });
      expect(performance.now() - t).toBeLessThan(3000);
    });
  }
});

describe("unreferenced-scripts", () => {
  const forms = { "references/forms.md": "# Forms\n" };
  const run = (files: Record<string, string>, md = GOOD) =>
    validateSkill({ skillMd: md, folderName: "pdf-processing", files: { ...forms, ...files } });
  const finding = (files: Record<string, string>, md = GOOD) => run(files, md).findings.find((f) => f.ruleId === "unreferenced-scripts");

  it("is a Structure suggestion worth 2 points, with two quoted sources", () => {
    const rule = RULES.find((r) => r.id === "unreferenced-scripts")!;
    expect(rule.severity).toBe("info");
    expect(rule.category).toBe("structure");
    expect(rule.needsFolder).toBe(true);
    expect(rule.sources).toHaveLength(2);
    expect(rule.sources.every((s) => s.quote.length > 20 && s.url.startsWith("https://"))).toBe(true);
    const clean = run({ "scripts/fill.py": "x\n" }, `${GOOD}\nRun \`scripts/fill.py\`.\n`);
    const flagged = run({ "scripts/fill.py": "x\n" });
    expect(clean.score - flagged.score).toBe(2);
  });

  it("names the first script and counts the rest, in singular and plural", () => {
    expect(finding({ "scripts/fill.py": "x\n" })?.message).toBe("`scripts/fill.py` ships with the skill, but no file names it");
    expect(finding({ "scripts/fill.py": "x\n", "scripts/sign.py": "x\n" })?.message).toBe("`scripts/fill.py` and 1 more script ship with the skill, but no file names them");
    expect(finding({ "scripts/fill.py": "x\n", "scripts/sign.py": "x\n", "bin/merge.js": "x\n" })?.message).toContain("and 2 more scripts ship");
  });

  it("covers every script extension at the root, in scripts/ and in bin/", () => {
    for (const ext of ["sh", "bash", "zsh", "py", "js", "cjs", "mjs", "ts", "ps1", "rb", "pl", "php"]) {
      expect(finding({ [`scripts/fill.${ext}`]: "x\n" }), ext).toBeDefined();
    }
    expect(finding({ "bin/fill": "x\n" })).toBeUndefined(); // no extension: not recognised as a script
    expect(finding({ "fill.py": "x\n" })).toBeDefined();
    expect(finding({ "bin/fill.js": "x\n" })).toBeDefined();
    expect(finding({ "scripts/nested/fill.py": "x\n" })).toBeDefined();
  });

  it("ignores non-script files and scripts outside the top-level script folders", () => {
    expect(finding({ "assets/logo.png": "", "templates/report.html": "<p></p>\n" })).toBeUndefined();
    expect(finding({ "references/sql/scripts/grant.sh": "x\n", "examples/demo.py": "x\n", "lib/util.py": "x\n" })).toBeUndefined();
  });

  it("skips tests, fixtures, source folders, third-party code and __init__.py", () => {
    for (const path of [
      "tests/test_fill.py", "scripts/tests/run_all.sh", "scripts/test_fill.py", "scripts/fill.test.sh", "scripts/fill.spec.ts", "scripts/fill_test.py",
      "evals/fixtures/case.py", "scripts/fixtures/sample.py", "src/index.ts", "scripts/node_modules/x/index.js", "scripts/vendor/lib.py",
      "scripts/dist/bundle.js", "scripts/app.min.js", "__init__.py", "scripts/__init__.py",
    ]) {
      expect(finding({ [path]: "x\n" }), path).toBeUndefined();
    }
  });

  it("counts a script as named by file name, path or name without extension", () => {
    expect(finding({ "scripts/fill_form.py": "x\n" }, `${GOOD}\nRun \`python scripts/fill_form.py in.pdf\`.\n`)).toBeUndefined();
    expect(finding({ "scripts/fill_form.py": "x\n" }, `${GOOD}\nRun fill_form.py on the PDF.\n`)).toBeUndefined();
    expect(finding({ "scripts/fill_form.py": "x\n" }, `${GOOD}\nRun the fill_form script.\n`)).toBeUndefined();
    expect(finding({ "scripts/fill-form.sh": "x\n" }, `${GOOD}\nUse \`fill-form\` to fill it.\n`)).toBeUndefined();
  });

  it("doesn't count a short or partial name as a mention", () => {
    // Stems under four characters are too common to match as words.
    expect(finding({ "scripts/run.sh": "x\n" }, `${GOOD}\nRun it.\n`)).toBeDefined();
    // The stem must stand alone, not inside a longer word or name.
    expect(finding({ "scripts/fill.py": "x\n" }, `${GOOD}\nThe refilling step and fill-in fields.\n`)).toBeDefined();
    expect(finding({ "scripts/fill.py": "x\n" }, `${GOOD}\nUse autofill_form for that.\n`)).toBeDefined();
  });

  it("accepts a mention in any other file of the skill, but not in the script itself", () => {
    expect(finding({ "references/forms.md": "Run `scripts/fill.py`.\n", "scripts/fill.py": "x\n" })).toBeUndefined();
    expect(finding({ "scripts/launch.sh": 'node "$DIR/helper.js"\n', "scripts/helper.js": "x\n" }, `${GOOD}\nRun \`scripts/launch.sh\`.\n`)).toBeUndefined();
    expect(finding({ "scripts/fill.py": "# fill.py: fills the form\n" })).toBeDefined();
  });

  it("passes when at least one script is named, even if others are not", () => {
    expect(finding({ "scripts/fill.py": "x\n", "scripts/sign.py": "x\n" }, `${GOOD}\nRun \`scripts/fill.py\`.\n`)).toBeUndefined();
  });

  it("handles regex characters in script names", () => {
    expect(finding({ "scripts/fill(v2).py": "x\n" }, `${GOOD}\nRun fill(v2).py.\n`)).toBeUndefined();
    expect(finding({ "scripts/a+b.c++.py": "x\n" })).toBeDefined();
  });

  it("is skipped in paste mode and not applicable without scripts", () => {
    expect(validateSkill({ skillMd: GOOD }).skipped).toContain("unreferenced-scripts");
    const report = run({});
    expect(report.findings.some((f) => f.ruleId === "unreferenced-scripts")).toBe(false);
  });
});

describe("misspelled fields", () => {
  it("suggests the field a key was probably meant to be", () => {
    expect(suggestField("allowed_tools")).toBe("allowed-tools");
    expect(suggestField("Allowed-Tools")).toBe("allowed-tools");
    expect(suggestField("when-to-use")).toBe("when_to_use");
    expect(suggestField("disable_model_invocation")).toBe("disable-model-invocation");
    expect(suggestField("argument_hint")).toBe("argument-hint");
    expect(suggestField("user_invocable")).toBe("user-invocable");
    expect(suggestField("descripton")).toBe("description");
    expect(suggestField("compatability")).toBe("compatibility");
    expect(suggestField("allowedTools")).toBe("allowed-tools");
    expect(suggestField("descriptions")).toBe("description");
  });

  it("leaves known fields and unrelated keys alone", () => {
    for (const key of ["allowed-tools", "argument-hint", "when_to_use", "version", "author", "tags", "tools", "category", "description_zh", "description_en", "en_description", "zh_description", "allowed-tools-extra"]) {
      expect(suggestField(key)).toBeUndefined();
    }
  });

  it("reports a typo as misspelled-field, not as a non-spec field, at the typo's line", () => {
    const md = GOOD.replace("---\n\n#", "argument-hint: [file]\nallowed_tools: Read\n---\n\n#");
    const findings = validateSkill({ skillMd: md }).findings;
    const typo = findings.find((x) => x.ruleId === "misspelled-field")!;
    expect(typo.message).toBe("Did you mean `allowed-tools` instead of `allowed_tools`?");
    expect(typo.line).toBe(5);
    expect(typo.severity).toBe("warning");
    const extra = findings.find((x) => x.ruleId === "non-spec-fields")!;
    expect(extra.message).toBe("Frontmatter fields outside the spec: `argument-hint`");
    expect(extra.severity).toBe("info");
  });
});

describe("skill-file-name and duplicate-name", () => {
  it("compares names exactly, as Claude Code's docs now describe", () => {
    expect(nameKey(" deploy ")).toBe(nameKey("deploy"));
    expect(nameKey("de\u0301ploy")).toBe(nameKey("d\u00E9ploy"));
    expect(nameKey("\u0440df")).not.toBe(nameKey("pdf"));
    expect(nameKey("deploy-staging")).not.toBe(nameKey("deploy"));
  });

  it("runs only when the file name or the other skills are known", () => {
    const plain = validateSkill({ skillMd: GOOD, folderName: "pdf-processing", files: {} });
    expect(plain.passed).not.toContain("skill-file-name");
    expect(plain.passed).not.toContain("duplicate-name");
    const both = validateSkill({ skillMd: GOOD, folderName: "pdf-processing", files: {}, fileName: "SKILL.md", otherSkills: [] });
    expect(both.passed).toEqual(expect.arrayContaining(["skill-file-name", "duplicate-name"]));
  });

  it("names the other skills, and uses the folder name when name is missing", () => {
    const others = [1, 2, 3, 4].map((i) => ({ name: "pdf-processing", path: `copy-${i}` }));
    const f = validateSkill({ skillMd: GOOD, folderName: "pdf-processing", files: {}, otherSkills: others }).findings.find((x) => x.ruleId === "duplicate-name")!;
    expect(f.message).toBe("Name `pdf-processing` is also used by `copy-1`, `copy-2`, `copy-3` and 1 more");
    expect(f.line).toBe(2);
    const noName = GOOD.replace("name: pdf-processing\n", "");
    const g = validateSkill({ skillMd: noName, folderName: "pdf-processing", files: {}, otherSkills: [{ name: "pdf-processing", path: "x" }] });
    expect(g.findings.some((x) => x.ruleId === "duplicate-name")).toBe(true);
  });

  it("are a spec error and a spec warning with quoted sources", () => {
    const file = RULES.find((r) => r.id === "skill-file-name")!;
    const dup = RULES.find((r) => r.id === "duplicate-name")!;
    expect([file.severity, file.category, dup.severity, dup.category]).toEqual(["error", "spec", "warning", "spec"]);
    expect(file.sources.length).toBeGreaterThanOrEqual(3);
    expect(dup.sources.length).toBeGreaterThanOrEqual(2);
  });
});
