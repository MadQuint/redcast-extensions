import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(new URL(import.meta.url).pathname);
const proj = path.resolve(here, "..");
const out = path.join(proj, "dist-test", "lib.cjs");
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(path.join(proj, "node_modules/.bin/esbuild"), [
  path.join(proj, "src/lib.ts"), "--bundle", "--platform=node", "--format=cjs",
  "--alias:@raycast/api=" + path.join(here, "raycast-stub.js"), "--outfile=" + out,
], { stdio: "inherit" });
const lib = createRequire(import.meta.url)(out);

let passed = 0, failed = 0;
function ok(cond, name, extra = "") {
  if (cond) { passed++; console.log("  ok   " + name); }
  else { failed++; console.log("  FAIL " + name + (extra ? " — " + extra : "")); }
}
function eq(a, b, name) { ok(a === b, name, "got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "workbench-"));
const repo = path.join(tmp, "repo-yz");
fs.mkdirSync(repo);

function ctx(key, title, section, stage, next, extra = "") {
  return ["---", "key: " + key, "title: " + title, "section: " + section, "stage: " + stage,
    "next_step: " + next, "repo_path: " + repo, "updated_at: 2026-12-21T12:00:00+01:00", extra, "---", "",
    "# " + key + " — " + title, "", "## Goal", "Ship " + title + ".", "", "## Acceptance criteria", "- [ ] done", ""].filter((l) => l !== "").join("\n") + "\n";
}
function handoff(key, stage, next) {
  return ["# Handoff: " + key, "", "- **Stage:** " + stage, "- **Next concrete step:** " + next, "- **Updated:** 2026-12-21T12:00:00+01:00", "", "## Notes & decisions", "- none", ""].join("\n");
}
function mk(dir, files) {
  fs.mkdirSync(path.join(dir, "output"), { recursive: true });
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), c);
}

try {
  // Root A: Palladio record-library layout
  const A = path.join(tmp, "rootA");
  mk(path.join(A, "sections/yourzone/active/YZ-001-login-timeout"), {
    "CONTEXT.md": ctx("YZ-001", "Fix login timeout", "yourzone", "Build", "Write regression test", "progress: 2/4\nagent: Michelangelo"),
    "handoff.md": handoff("YZ-001", "Build", "Add regression test for token refresh"),
    "check.md": "pass\n- Plan saved.\n",
    "output/notes.md": "x", "output/plan.txt": "y",
  });
  mk(path.join(A, "sections/yourzone/active/YZ-010-other"), {
    "CONTEXT.md": ctx("YZ-010", "Other", "yourzone", "Context", "Confirm acceptance criteria"),
    "check.md": "fail: acceptance criteria missing\n",
  });
  mk(path.join(A, "sections/personal/active/PR-002-dotfiles"), {
    "CONTEXT.md": ctx("PR-002", "Dotfiles", "personal", "Review", "Run doctor.sh"),
    "check.md": "pass\n",
  });
  mk(path.join(A, "sections/personal/archive/PR-001-old"), {
    "CONTEXT.md": ctx("PR-001", "Old", "personal", "MR", "Merge"),
    "check.md": "pass\n",
  });

  console.log("Record-library layout (root/sections/<section>/active)");
  let ts = lib.scanTickets(A, true).tickets;
  eq(ts.length, 4, "discovers 3 active + 1 archived");
  const yz1 = ts.find((t) => t.key === "YZ-001");
  eq(yz1.layout, "record-library", "layout = record-library");
  eq(yz1.title, "Fix login timeout", "title from front matter");
  eq(yz1.section, "yourzone", "section");
  eq(yz1.stage, "Build", "stage");
  eq(yz1.progress, "2/4", "optional progress");
  eq(yz1.agent, "@Michelangelo", "optional agent, @-prefixed");
  eq(yz1.nextStep, "Add regression test for token refresh", "next step prefers handoff.md");
  eq(yz1.goal, "Ship Fix login timeout.", "goal from ## Goal");
  eq(yz1.repoPath, repo, "repo_path");
  eq(yz1.updatedAt, "2026-12-21T12:00:00+01:00", "updated_at");
  eq(yz1.check.status, "pass", "check pass");
  eq(yz1.outputs.join(","), "notes.md,plan.txt", "output/ listing");
  eq(lib.workDir(yz1), repo, "workDir uses repo_path when it exists");
  const yz10 = ts.find((t) => t.key === "YZ-010");
  eq(yz10.check.status, "fail", "check fail");
  eq(yz10.check.reason, "acceptance criteria missing", "fail reason");
  eq(yz10.nextStep, "Confirm acceptance criteria", "next step falls back to CONTEXT.md next_step");
  ok(ts.find((t) => t.key === "PR-001").archived, "archive/ beside active/ is read as archived");
  eq(lib.scanTickets(A, false).tickets.length, 3, "archived excluded by default");

  console.log("Exact ^<KEY>- matching");
  ok(lib.folderMatchesKey("YZ-001-login-timeout", "YZ-001"), "YZ-001 matches YZ-001-login-timeout");
  ok(!lib.folderMatchesKey("YZ-010-other", "YZ-01"), "YZ-01 does not match YZ-010");
  ok(!lib.folderMatchesKey("YZ-10-other", "YZ-1"), "YZ-1 does not match YZ-10");
  eq(lib.findByKey("YZ-001", ts).name, "YZ-001-login-timeout", "findByKey exact");

  console.log("Stage advancement");
  eq(lib.advanceStage(yz1), "Review", "Build -> Review");
  let c = fs.readFileSync(path.join(yz1.dir, "CONTEXT.md"), "utf8");
  ok(/^stage: Review$/m.test(c), "CONTEXT.md stage updated");
  ok(/^updated_at: 20\d\d-.*[+-]\d\d:\d\d$/m.test(c) && !/updated_at: 2026-12-21T12:00/.test(c), "updated_at refreshed with offset");
  for (const f of ["key: YZ-001", "title: Fix login timeout", "section: yourzone", "next_step: Write regression test", "repo_path: " + repo, "progress: 2/4", "## Acceptance criteria"]) ok(c.includes(f), "preserved " + f);
  ok(/- \*\*Stage:\*\* Review/.test(fs.readFileSync(path.join(yz1.dir, "handoff.md"), "utf8")), "handoff.md Stage bullet updated");
  let threw = "";
  try { lib.advanceStage(yz10); } catch (e) { threw = e.message; }
  ok(/fail: acceptance criteria missing/.test(threw), "advance refused when check.md is fail", threw);
  ok(/^stage: Context$/m.test(fs.readFileSync(path.join(yz10.dir, "CONTEXT.md"), "utf8")), "failed ticket stage unchanged");
  const pr2 = ts.find((t) => t.key === "PR-002");
  eq(lib.advanceStage(pr2), "MR", "Review -> MR");
  eq(lib.advanceStage(lib.readTicket("personal", pr2.sectionDir, pr2.dir, pr2.layout, false)), "Done", "MR -> Done");

  console.log("Archive");
  const dest = lib.archiveTicket(lib.readTicket("yourzone", yz1.sectionDir, yz1.dir, yz1.layout, false));
  eq(dest, path.join(A, "sections/yourzone/archive/YZ-001-login-timeout"), "moved active/ -> archive/");
  ok(!fs.existsSync(yz1.dir) && fs.existsSync(path.join(dest, "CONTEXT.md")), "folder moved, nothing deleted");

  console.log("New ticket (template schema)");
  eq(lib.nextKey("personal", A), "PR-003", "next key counts archive (PR-001 archived, PR-002 active)");
  eq(lib.nextKey("career", A), "CR-001", "career prefix CR");
  const nt = lib.createTicket({ section: "yourzone", key: lib.nextKey("yourzone", A), title: "Add health check", repoPath: repo }, A);
  eq(nt.key, "YZ-011", "next YZ key");
  eq(nt.dir, path.join(A, "sections/yourzone/active/YZ-011-add-health-check"), "created in sections/<section>/active/");
  const nc = fs.readFileSync(path.join(nt.dir, "CONTEXT.md"), "utf8");
  const fmKeys = nc.split("---")[1].trim().split("\n").map((l) => l.split(":")[0]);
  eq(fmKeys.join(","), "key,title,section,stage,next_step,repo_path,updated_at", "front matter fields match template");
  ok(/^stage: Context$/m.test(nc), "new ticket stage Context");
  for (const f of ["handoff.md", "check.md", "output"]) ok(fs.existsSync(path.join(nt.dir, f)), "created " + f);
  ok(/- \*\*Next concrete step:\*\* Confirm acceptance criteria/.test(fs.readFileSync(path.join(nt.dir, "handoff.md"), "utf8")), "handoff template");
  eq(fs.readFileSync(path.join(nt.dir, "check.md"), "utf8").split("\n")[0], "pass", "check.md line 1 pass");
  threw = "";
  try { lib.createTicket({ section: "yourzone", key: "YZ-010", title: "dup" }, A); } catch (e) { threw = e.message; }
  ok(/already exists/.test(threw), "duplicate key rejected", threw);
  threw = "";
  try { lib.createTicket({ section: "personal", key: "YZ-050", title: "wrong prefix" }, A); } catch (e) { threw = e.message; }
  ok(/prefix PR/.test(threw), "wrong section prefix rejected", threw);

  // Root B: flat section layout
  const B = path.join(tmp, "rootB");
  mk(path.join(B, "personal/active/PR-005-flat"), {
    "CONTEXT.md": ctx("PR-005", "Flat layout", "personal", "plan", "Draft plan"),
    "check.md": "pass\n",
  });
  mk(path.join(B, "career/active/CR-001-reading"), {
    "CONTEXT.md": ctx("CR-001", "Reading list", "career", "blocked", "Unblock"),
    "check.md": "Pass\n",
  });
  mk(path.join(B, "career/archive/CR-000-done"), { "CONTEXT.md": ctx("CR-000", "Done one", "career", "MR", "") , "check.md": "pass\n" });
  console.log("Flat section layout (root/<section>/active)");
  ts = lib.scanTickets(B, true).tickets;
  eq(ts.length, 3, "discovers flat tickets incl. archive");
  eq(ts[0].layout, "flat-section", "layout = flat-section");
  eq(ts.find((t) => t.key === "PR-005").stage, "Plan", "lowercase 'plan' -> Plan");
  const cr = ts.find((t) => t.key === "CR-001");
  ok(cr.blocked && cr.stage === "Build", "'blocked' fallback -> Build + blocked flag");
  eq(cr.check.status, "pass", "case-insensitive Pass");
  eq(lib.newTicketLayout(B), "flat-section", "new tickets follow flat layout when only flat exists");
  const nb = lib.createTicket({ section: "personal", key: "PR-006", title: "Flat new" }, B);
  eq(nb.dir, path.join(B, "personal/active/PR-006-flat-new"), "flat new ticket path");
  eq(lib.archiveTicket(nb), path.join(B, "personal/archive/PR-006-flat-new"), "flat archive path");

  // Root C: legacy v1 prototype layout
  const C = path.join(tmp, "rootC");
  mk(path.join(C, "Personal/PR-0008-redcast-workbench"), {
    "ticket.md": "---\nid: PR-0008\ntitle: Redcast workbench\nstatus: open\nagent: Michelangelo\n---\n\n# PR-0008\n",
  });
  console.log("Legacy v1 layout (root/<section>/<KEY>-<slug>/ticket.md)");
  const lc = lib.scanTickets(C, false).tickets;
  eq(lc.length, 1, "legacy ticket discovered");
  eq(lc[0].stage, "Context", "legacy status open -> Context");
  eq(lc[0].check.status, "missing", "legacy missing check.md reported");

  console.log("check.md parsing");
  eq(lib.parseCheck("pass\n").status, "pass", "pass");
  const f = lib.parseCheck("fail: tests red\n- details");
  ok(f.status === "fail" && f.reason === "tests red", "fail: <reason>");
  eq(lib.parseCheck("").status, "unknown", "empty");
  eq(lib.parseCheck(undefined).status, "missing", "missing");
  eq(lib.parseCheck("\npass\n").status, "unknown", "line 1 strictly (blank line 1 is not pass)");

  console.log("Stage fallbacks + menu bar title");
  eq(lib.normaliseStage("active").stage, "Build", "active -> Build");
  eq(lib.normaliseStage("MR").stage, "MR", "MR");
  eq(lib.normaliseStage("done").stage, "Done", "done");
  eq(lib.menuBarTitle(lib.readTicket("yourzone", path.join(A, "sections/yourzone"), path.join(A, "sections/yourzone/archive/YZ-001-login-timeout"), "record-library", true)), "YZ-001 · Review 2/4", "menu bar title uses progress");
  eq(lib.menuBarTitle(undefined), "Workbench", "menu bar title when none");
  eq(lib.stagePosition("Build"), "3/5", "stage position");

  console.log("SVG stepper");
  const svgDir = path.join(tmp, "svg");
  fs.mkdirSync(svgDir);
  for (const s of lib.STAGES) {
    const uri = lib.stageStepperSvg(s, { large: s === "Build" });
    ok(uri.startsWith("data:image/svg+xml;base64,"), s + " is base64 SVG data URI");
    const svg = Buffer.from(uri.split(",")[1], "base64").toString("utf8");
    fs.writeFileSync(path.join(svgDir, s + ".svg"), svg);
    const wellFormed = /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/.test(svg) && svg.endsWith("</svg>") &&
      (svg.match(/<circle/g) || []).length >= 5 && lib.STEPPER_STAGES.every((x) => svg.includes(">" + x + "</text>"));
    ok(wellFormed, s + " SVG well-formed with 5 labelled stages");
  }
  const build = Buffer.from(lib.stageStepperSvg("Build").split(",")[1], "base64").toString("utf8");
  eq((build.match(/✓/g) || []).length, 2, "Build: Context + Plan marked completed");
  ok(build.includes('stroke-opacity="0.45"'), "Build: current stage highlighted with ring");
  const conv = ["rsvg-convert", "convert"].find((b) => { try { execFileSync("which", [b]); return true; } catch { return false; } });
  if (conv) {
    for (const s of lib.STAGES) execFileSync(conv, conv === "rsvg-convert" ? [path.join(svgDir, s + ".svg"), "-o", path.join(svgDir, s + ".png")] : [path.join(svgDir, s + ".svg"), path.join(svgDir, s + ".png")]);
    ok(fs.statSync(path.join(svgDir, "Build.png")).size > 500, "SVG rasterises with " + conv);
    fs.copyFileSync(path.join(svgDir, "Build.png"), path.join(proj, "test", "stepper-build-preview.png"));
    fs.copyFileSync(path.join(svgDir, "Review.png"), path.join(proj, "test", "stepper-review-preview.png"));
  } else console.log("  (no SVG rasteriser installed; skipped render check)");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("Cleaned up temp fixtures: " + tmp + " exists=" + fs.existsSync(tmp));
}
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
