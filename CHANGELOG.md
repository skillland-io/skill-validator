# Changelog

Every release of `@skillland/validator`, newest first, with its release date. A version that changes scores says so on its first line. skillland.io shows this file at [skillland.io/validate/changelog](https://skillland.io/validate/changelog).

## Unreleased

- `body-empty` counts words in Japanese kana, Thai, Lao, Khmer and Burmese instructions without requiring spaces, as it already did for Han script. One-line instructions in these scripts no longer fail as "only 1 word". The three-word minimum is unchanged.

## 0.12.0 (2026-12-19)

Scoring change: one new rule, and four rules flag fewer skills. In the stored SKILL.md copies of the Skillland index (3,895 skills), 228 skills move up a grade and 16 move down.

- New rule `misspelled-field` (warning): a field that is one or two letters away from a documented one, such as `allowedTools` for `allowed-tools`. Claude Code ignores such a field without an error, so it was a real bug priced as a 2-point suggestion. These fields no longer appear in `non-spec-fields`. 26 skills.
- `description-no-trigger` skips skills with `disable-model-invocation: true`, since no agent matches on their description (61 skills), and now accepts `Trigger:` followed by a space or a slash (23 skills).
- `long-body-no-references` stays quiet above 500 lines, where `body-too-long` already says to move detail into reference files. 65 skills stop losing points twice for one problem.
- `windows-paths` flags only backslash paths into the skill's own folders, such as `scripts\helper.py`. Windows install paths such as `C:\Program Files\...` and PowerShell's `.\file.ps1` are no longer flagged (20 -> 3 skills).
- `metadata-format` is a suggestion instead of a warning. Some agents publish nested `metadata` maps of their own, and the spec's reference validator turns values into text instead of failing.
- `field-value` checks Claude Code's `background` (true or false) and `shell` (`bash` or `powershell`), and no longer checks Grok Build's `color`, which falls back to the default badge.
- `duplicate-name` compares names exactly. Claude Code's docs no longer say it ignores case and invisible characters, and now say a look-alike letter from another alphabet makes a different name. The quote is removed.
- Cursor is now Grok Build, and its docs moved to docs.grok.com/build/agents-window/skills. Rule texts, source labels and links follow. `check --installed` also reads `~/.grok/skills` and `.grok/skills`, where the Grok Build Terminal UI keeps skills.
- Sources: `description-no-trigger` quotes Codex's "Explain when to use the skill and when to skip it." `description-too-long` no longer says Codex always shortens descriptions: since Codex CLI 0.176.0 the skill list carries names only unless the user turns descriptions on.
- `icon` and `color` count as known fields, so they get no typo hint.
- `body-empty` counts words in Han-script instructions without requiring spaces. The three-word minimum is unchanged. Contributed by shiwng (#31).
- `description-trigger-late` no longer quotes Codex on front-loading trigger words, which its docs dropped. Contributed by shiwng (#32).

## 0.11.2 (2026-12-14)

No scoring change. The Claude Code quote on `permission-bypass` follows Anthropic's edit to its permission modes page, which now says `bypassPermissions` disables "most" permission prompts and safety checks. The rule itself is unchanged.

## 0.11.1 (2026-12-14)

No change for the Skillland index (the stored SKILL.md copies get the same findings). CLI runs over many skills can differ.

- `field-type` also flags an unquoted `name`, `description`, `license` or `compatibility` that YAML 1.1 parsers, such as PyYAML in Anthropic's skill-creator script, read as true/false, a number or a date: `name: yes`, `name: 2024-01-01`. Quote it to keep it text. `name: true` and `name: 2024` were already flagged in 0.11.0.
- `duplicate-name` in the CLI now compares the name each skill's own checks use, read from the parsed frontmatter. Before, the other skills' names came from the raw `name:` line, so a `>-` block scalar or a list was compared as written and only one of two matching skills was flagged.
- New export: `skillNameOf()`.

## 0.11.0 (2026-12-14)

Scoring change: 2 new rules, so a skill with a wrongly typed or unlisted frontmatter value now scores lower. In the stored SKILL.md copies of the Skillland index (3,895 skills) they flag 1 skill.

- New error: `field-type` (`name`, `description`, `license` or `compatibility` is a YAML list, map, number or true/false instead of a string, or `allowed-tools` is neither a string nor a list of strings). Before, the value was turned into text first, so `name:` followed by `- my-skill` passed every name check and could score 100. When `name` or `description` has the wrong type, the other checks on that field are skipped, so the report shows one finding instead of ones about `[object Object]`. It quotes the "must be a string" errors of the spec's reference validator and Anthropic's skill-creator script, the spec's `allowed-tools` field and Claude Code's frontmatter reference.
- New warning: `field-value` (`disable-model-invocation` or `user-invocable` is not `true` or `false`, `context` is not `fork`, or Cursor's `color` is not one of its ten colors). A quoted `"yes"` or `context: forked` isn't a value the docs list, so the skill may keep loading on its own or run outside a subagent. It quotes Claude Code's frontmatter reference and Cursor's frontmatter fields.
- `compatibility-too-long` and `broad-allowed-tools` skip a value that `field-type` flags.

## 0.10.1 (2026-12-07)

No scoring change. The "did you mean" hint on `non-spec-fields` no longer fires for a known field with a suffix or prefix, such as `description_zh` or `en_description`, which skills add on purpose for translations. In the Skillland index it gave a wrong hint on 31 skills; the right ones (`allowedTools`, `user_invocable`, 26 skills) stay.

## 0.10.0 (2026-12-07)

No scoring change for the Skillland index: the two new rules need the file name or other skills, which the index doesn't pass. CLI runs can score lower.

- New error: `skill-file-name` (the main file is named `skill.md`, `Skill.md` or another case of `SKILL.md`). Linux, CI and cloud sessions are case-sensitive, so the skill never loads there. It runs when `fileName` is passed, which the CLI does: folder scans now pick up a wrongly cased main file when it opens with frontmatter that has a `name` or `description`. It quotes the Agent Skills specification, Claude Code's skills docs, OpenAI's Codex docs, and the "SKILL.md not found" error of Anthropic's and OpenAI's skill-creator validation scripts, which look for the exact name.
- New warning: `duplicate-name` (another skill checked in the same run has the same name, ignoring case, spaces, invisible characters and dash variants, as Claude Code compares names). It runs when `otherSkills` is passed, which the CLI does whenever it checks more than one skill. It quotes Claude Code's rules for skills that share a name and Codex's skills docs.
- `non-spec-fields` now says "did you mean" for a field that is close to a known one, such as `allowed_tools` for `allowed-tools` or `when-to-use` for `when_to_use`, and points at the typo's line. It now also quotes Claude Code's frontmatter reference ("Claude Code ignores a field it doesn't recognize without reporting an error"). Its severity is unchanged.
- New CLI option `--installed`: checks every skill in `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills`, `~/.cursor/skills` and the same folders in the project, from the current folder up to the repository root. Plugin skills are skipped.
- New exports: `suggestField()` and `nameKey()`.
- The `skill-hooks` quote follows Claude Code's edit to its frontmatter reference.

## 0.9.0 (2026-12-07)

Scoring change: 1 new rule, so a few scores in the Skillland index go down when the site updates to this version.

- New suggestion: `unreferenced-scripts` (the skill ships scripts at its root or under `scripts/` or `bin/`, and no file of the skill names any of them). A script counts as named when its file name, its path, or its name without the extension appears in `SKILL.md` or any other file of the skill, so a launcher that calls its helpers is enough. Tests, fixtures, `src/`, `__init__.py` and bundled third-party code are skipped. It quotes Claude Code's skills docs ("Reference supporting files from `SKILL.md`") and Anthropic's best practices on utility scripts. In the Skillland index of November 30, 2026 it flags 44 of 4,449 skills and lowers 6 grades.

## 0.8.2 (2026-12-01)

No scoring change. Crafted input no longer makes the validator slow. A file of blank lines, unclosed links, or one long line of URLs or `curl` calls took seconds of CPU per 100 KB, because a few patterns scanned the rest of the file from every match. They now stop at the end of a code fence line, 2,048 characters for a link or URL, and 500 characters for a command. Every SKILL.md in the Skillland index gets the same findings as before.

## 0.8.1 (2026-11-30)

No scoring change. The NVIDIA quote on `byte-order-mark` follows NVIDIA's edit to its Tier 1 reference, which now lists the pi harness in its frontmatter rules. The rule itself is unchanged: a UTF-8 BOM still affects Codex only.

## 0.8.0 (2026-11-27)

No scoring change. New CLI options for CI.

- `--format github` prints a GitHub Actions annotation for each finding, so it shows on its line of `SKILL.md` in the pull request, with a link to the rule page. When `GITHUB_STEP_SUMMARY` is set it also writes a job summary: a table with each skill's score and area grades, then the findings. In a public repo each skill links to its full report on skillland.io/check. When `GITHUB_OUTPUT` is set it writes the step outputs `score` and `grade` (of the lowest-scoring skill), `skills` and `failed`.
- `--min-area-grade <grade>` fails the run when an area grades below the limit: `B` for every area, or `security=A` for one area (`spec`, `description`, `structure`, `security`). It can be given more than once.
- `--format json` is the same as `--json`, which still works.

## 0.7.0 (2026-11-26)

Scoring change: 1 new rule, so a few scores in the Skillland index go down when the site updates to this version.

- New suggestion: `remote-instructions` (the skill tells the agent to fetch an instruction file such as `SKILL.md`, `AGENTS.md`, `CLAUDE.md` or `prompt.md` from a URL, or to follow the steps or commands on a web page). It quotes Anthropic's warning that fetched content can carry malicious instructions. Links to documentation pages and lines that say never to follow fetched content are not flagged.
- `remote-exec` also catches `curl ... | source` and `source <(curl ...)`.
- `hidden-link` also flags downloads (`curl`, `wget`, PowerShell) from paste sites and anonymous file hosts such as pastebin.com, transfer.sh or catbox.moe.
- `encoded-payload` also flags password-protected archives (`unzip -P`, `7z x -p`, `unrar x -p`), which no reviewer or scanner can open.

## 0.6.0 (2026-11-26)

Scoring change: 3 new rules, so some scores in the Skillland index go down when the site updates to this version.

NVIDIA's skill docs are now a source. Its [SkillEvaluator Harness Check](https://docs.nvidia.com/skills/skillevaluator/harness-check) records what Claude Code, Codex and four other agents actually load, cut or drop, so it backs rules that the vendor docs leave unstated.

- New warnings: `byte-order-mark` (`SKILL.md` starts with a UTF-8 byte order mark, which makes Codex drop the skill), `non-string-keys` (unquoted frontmatter keys such as `true:`, `yes:`, `2024:` or a date, which YAML may read as something other than text).
- New suggestion: `claude-only-placeholders` (`$ARGUMENTS`, `${CLAUDE_SKILL_DIR}` or `${CLAUDE_PROJECT_DIR}`, which only Claude Code fills in).
- `frontmatter-invalid-yaml` says "(Codex skips the skill)" when the problem is a duplicate key or tab indentation.
- 24 existing rules add an NVIDIA quote, including `description-listing-too-long` (Codex cuts the listing at 1,024 characters), `body-too-many-tokens` (Codex's ~10K-token read through the shell) and `side-effects-auto-invoke` (Codex ignores `disable-model-invocation`).
- `npm run check-quotes` reads docs.nvidia.com pages as Markdown.

## 0.5.0 (2026-11-26)

Scoring change: 14 new Security rules, so some scores in the Skillland index go down when the site updates to this version.

The checks from the skillland.io security scan now live here, each with an official quote, so the scan page and the grades use the same rules. Most quotes come from Anthropic's [Skills for enterprise](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/enterprise) guide (its risk table and review checklist) and the [OWASP Agentic Skills Top 10](https://github.com/OWASP/www-project-agentic-skills-top-10).

- New severity `note`: a fact to review, not a fault. It costs no points and counts as neither passed nor failed. Note rules that found something are listed in the new `Report.noted`.
- New errors: `hidden-characters` (Unicode tag characters, bidi controls, runs of zero-width characters), `unsafe-yaml-tag` (`!!python/object` and other code-running YAML tags in the frontmatter).
- New warnings: `instruction-manipulation` ("ignore previous instructions", "don't tell the user."), `permission-bypass` (`--dangerously-skip-permissions`, `danger-full-access`, `--yolo` and similar, unless the file says it runs in a container or VM), `secrets-and-network` (one file reads a credential file and calls the network), `encoded-payload` (decode-then-run code, long base64 or hex payloads), `plain-http-download` (downloads over `http://` from public hosts).
- New suggestions: `skill-hooks` (`hooks` in the frontmatter), `credential-files`, `system-changes` (shell startup files, agent settings, scheduled jobs, recursive deletes of `/` or `~`), `mutable-download` (`releases/latest` and branch URLs), `hidden-link` (URL shorteners and public IP addresses).
- New notes: `network-calls`, `binary-files`.
- `remote-exec` also catches `curl ... | python`, `bash <(curl ...)` and `iex (New-Object Net.WebClient)...`, and now reads the bundled files too, not only the SKILL.md body.
- `broad-allowed-tools` also flags unrestricted `Shell`.
- Security checks skip tests, test data and bundled third-party or built code (`node_modules/`, `vendor/`, `dist/`, `build/`, `*.min.js`).
- The YAML parser no longer prints warnings to the console for unknown tags.
- New test file covers every rule with at least one failing and one passing case, and fails when a rule has none.

## 0.4.0 (2026-11-25)

Scoring change: a near-empty skill can no longer score A. Scores in the Skillland index move when the site updates to this version.

- `body-empty` is now an error, not a warning, and also fails a body with fewer than 3 words, such as `sss`. A skill with valid frontmatter and no real body scored 100 (A); it now scores 75 (C) with Structure and content at F. The rule also quotes the Claude Code docs: the body holds "the instructions Claude follows when the skill runs".
- When the frontmatter block is missing or isn't valid YAML, only Specification gets a grade. The other areas used to show A because the few checks that could run found nothing. They now have `graded: false`, and the Markdown report says "not graded".
- New `Report.notApplicable` lists checks that had nothing to look at, instead of counting them as passed: `no-steps` and `no-examples` on a body of 15 lines or fewer, `long-body-no-references` on one of 250 lines or fewer, the body checks on an empty body, and description checks with no description. Area counts ("5 of 6 passed") leave them out.
- The npm package now includes this changelog, so skillland.io can show it.
- `AreaScore` has two new fields, `graded` and `notApplicable`. `scoreAreas()` takes an optional third argument, `{ notApplicable, frontmatterBroken }`.

## 0.3.0 (2026-11-24)

Scoring change: scores in the Skillland index move when the site updates to this version.

- An error no longer caps the overall score at 59. One error on its own now gives 75 (C) instead of an F.
- `Report.areas` grades each area (Specification, Description, Structure and content, Security) from its own rules. An error caps its area at 59, so the area with the problem shows F.
- The overall score is still capped at 59 when the frontmatter block is missing or isn't valid YAML, because no agent can load that skill.
- New exports `AREAS`, `scoreAreas(findings, passed)` and the `AreaScore` type. `ERROR_CAP` now applies to areas.
- The Markdown report starts with a table of area grades.

## 0.2.3 (2026-11-24)

Fewer false positives, found by reviewing every finding in the Skillland index. Scores can go up; no rule got stricter.

- `description-no-trigger` and `description-trigger-late`: any "when" clause now counts as a trigger, plus `Trigger:`, `Use only when`, `Also load it when` and `Applies when`. Descriptions written as `WHEN: ...` no longer fail.
- `description-vague`: flags a vague verb only in a description under 150 characters that also has no trigger. Specific descriptions that say "manages" or "handles" pass.
- `long-body-no-references`: a plain path such as `references/api.md`, or the name of a bundled file, counts as pointing to a reference file, not only a Markdown link.
- `time-sensitive`: "the new version" and "the latest version" are no longer flagged; they don't go out of date.
- `hardcoded-secret` and `fixture-secret`: values with counting digits (`1234`, `4567`) or "pass" in them are treated as samples.
- `broken-links`: site-absolute links such as `/features/analytics` are not treated as file links.
- `reference-no-toc`: skips files under `assets/` or `templates/` and template files.
- `interactive-script`: skips template scripts, which a person copies and runs.
- Rule texts: `frontmatter-invalid-yaml` says the Cursor warning is in Cloud Agents; `description-missing` notes Claude Code's fallback to the first body line; `broad-allowed-tools` says Claude Code's grant lasts for the invoking turn.

## 0.2.2 (2026-11-23)

- `description-no-trigger`: the reason no longer claims a count of scored skills ("the 300 skills Skillland scored"), which went stale as the index grew. The site shows the live count next to the rule.

## 0.2.1 (2026-11-23)

- The README and the npm page link to [skillland.io](https://skillland.io); `homepage` points to the site.

## 0.2.0 (2026-11-20)

- `Report.blocked` lists the rules that didn't run because the frontmatter block is missing or isn't valid YAML. With `passed`, `skipped` and the findings, every rule is now accounted for.
- The Markdown report says how many checks didn't run and how many folder checks were skipped.
- Singular counts read "1 line", "1 token" and "1 check".
- New export `plural(n, word)`.

## 0.1.1 (2026-11-20)

- First release published from GitHub Actions through npm trusted publishing, with provenance.
- `publishConfig` makes the package public by default.
- Releasing is now automatic: merging a version bump to main publishes to npm and creates the tag and GitHub Release.

## 0.1.0 (2026-11-20)

First release, moved out of the skillland.io site. 40 rules, each quoting its official source.
