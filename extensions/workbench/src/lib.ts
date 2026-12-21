import { getPreferenceValues } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// ---------------------------------------------------------------------------
// Workbench shared disk reader / parser / writer. No DB, no daemon.
// Reads the Markdown work-item folders (CONTEXT.md front matter: key, title, section, stage,
// next_step, repo_path, updated_at) used by the workflows record library.
// ---------------------------------------------------------------------------

export interface Prefs {
  workbenchRoot?: string;
  ticketsRoot?: string; // previous preference name, kept as fallback
  root?: string; // v1 prototype preference name, kept as fallback
  editor?: string;
  terminal?: string;
}

export const SECTIONS: { slug: string; prefix: string; title: string }[] = [
  { slug: "yourzone", prefix: "YZ", title: "Yourzone.Rocks" },
  { slug: "personal", prefix: "PR", title: "Personal" },
  { slug: "career", prefix: "CR", title: "Career" },
];

/** Stepper stages in exact order (references/sections.md). */
export const STEPPER_STAGES = ["Context", "Plan", "Build", "Review", "MR"] as const;
/** All supported stages, including the terminal Done. */
export const STAGES = ["Context", "Plan", "Build", "Review", "MR", "Done"] as const;
export type Stage = (typeof STAGES)[number];

export type CheckStatus = "pass" | "fail" | "missing" | "unknown";
export interface CheckResult { status: CheckStatus; reason: string; raw: string }

export type Layout = "record-library" | "flat-section" | "legacy";

export interface Ticket {
  section: string;
  layout: Layout;
  /** Folder that holds active/ and archive/. */
  sectionDir: string;
  dir: string;
  name: string;
  key: string;
  title: string;
  stage: Stage;
  rawStage: string;
  blocked: boolean;
  progress: string;
  agent: string;
  goal: string;
  nextStep: string;
  repoPath: string;
  updatedAt: string;
  check: CheckResult;
  outputs: string[];
  archived: boolean;
  hasContext: boolean;
}

export const FOCUS_KEY = "workbench.nowFocus";

export function expandHome(p: string): string {
  if (p === "~") return os.homedir();
  return p.startsWith("~/") ? path.join(os.homedir(), p.slice(2)) : p;
}

export function prefsSafe(): Prefs {
  try {
    return getPreferenceValues<Prefs>();
  } catch {
    return {};
  }
}

export function rootDir(): string {
  const prefs = prefsSafe();
  const p = (prefs.workbenchRoot && prefs.workbenchRoot.trim()) || (prefs.ticketsRoot && prefs.ticketsRoot.trim()) || (prefs.root && prefs.root.trim()) || "";
  return expandHome(p || "~/Tickets");
}

function readText(file: string): string | undefined {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function listDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

// --- front matter -----------------------------------------------------------

export interface FrontMatter { fields: Record<string, string>; body: string; has: boolean }

/** Minimal YAML front-matter reader: top-level "key: value" scalars between --- fences. */
export function parseFrontMatter(text: string): FrontMatter {
  const m = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { fields: {}, body: text, has: false };
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (/^\s/.test(line) || line.trim().startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
      v = v.slice(1, -1);
    } else {
      v = v.replace(/\s+#.*$/, "");
    }
    fields[kv[1]] = v;
  }
  return { fields, body: text.slice(m[0].length), has: true };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
}

function mdSection(body: string, heading: string): string {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp("^#{1,6}\\s+" + heading + "\\s*$", "i").test(l.trim()));
  if (start < 0) return "";
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{1,6}\s/.test(lines[i])) break;
    if (lines[i].trim()) out.push(lines[i].trim());
  }
  return out.join(" ");
}

function bullet(text: string, label: string): string {
  const re = new RegExp("^\\s*[-*]?\\s*\\*\\*" + escapeRe(label) + ":?\\*\\*\\s*:?\\s*(.+)$", "im");
  const m = text.match(re);
  return m ? m[1].trim() : "";
}

// --- stages -----------------------------------------------------------------

const STAGE_ALIASES: Record<string, Stage> = {
  context: "Context",
  plan: "Plan",
  planning: "Plan",
  build: "Build",
  building: "Build",
  "in progress": "Build",
  in_progress: "Build",
  review: "Review",
  reviewing: "Review",
  mr: "MR",
  "merge request": "MR",
  done: "Done",
  complete: "Done",
  completed: "Done",
  closed: "Done",
  archived: "Done",
  // graceful fallbacks for older status vocabularies
  open: "Context",
  new: "Context",
  todo: "Context",
  active: "Build",
  blocked: "Build",
};

export function normaliseStage(raw: string | undefined): { stage: Stage; blocked: boolean } {
  const r = (raw || "").trim().toLowerCase().replace(/[\`*]/g, "");
  if (!r) return { stage: "Context", blocked: false };
  const blocked = /\bblocked\b/.test(r);
  const cleaned = r.replace(/\bblocked\b/g, "").replace(/\d+\s*\/\s*\d+/g, "").replace(/[:\-–—()[\]]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return { stage: "Build", blocked };
  if (STAGE_ALIASES[cleaned]) return { stage: STAGE_ALIASES[cleaned], blocked };
  for (const s of STAGES) if (cleaned.split(" ")[0] === s.toLowerCase()) return { stage: s, blocked };
  return { stage: blocked ? "Build" : "Context", blocked };
}

export function nextStage(s: Stage): Stage | undefined {
  const i = STAGES.indexOf(s);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : undefined;
}

/** Stage position for display, e.g. Build -> "3/5". Done -> "5/5". */
export function stagePosition(s: Stage): string {
  const n = STEPPER_STAGES.length;
  if (s === "Done") return n + "/" + n;
  return STAGES.indexOf(s) + 1 + "/" + n;
}

// --- check.md ---------------------------------------------------------------

export function parseCheck(text: string | undefined): CheckResult {
  if (text === undefined) return { status: "missing", reason: "check.md not found", raw: "" };
  const first = (text.replace(/^\uFEFF/, "").split(/\r?\n/)[0] ?? "").trim();
  const bare = first.replace(/^#+\s*/, "").replace(/^\*\*|\*\*$/g, "").trim();
  if (/^pass\b/i.test(bare)) return { status: "pass", reason: "", raw: first };
  const f = bare.match(/^fail\b\s*:?\s*(.*)$/i);
  if (f) return { status: "fail", reason: f[1].trim() || "no reason given", raw: first };
  return { status: "unknown", reason: first ? "line 1 is neither pass nor fail: " + first : "check.md line 1 is empty", raw: first };
}

export function checkLabel(c: CheckResult): string {
  if (c.status === "pass") return "✅ pass";
  if (c.status === "fail") return "❌ fail: " + c.reason;
  if (c.status === "missing") return "⚪ no check.md";
  return "⚠️ " + c.reason;
}

// --- folder / key matching ----------------------------------------------------

const FOLDER_KEY = /^([A-Za-z]+-\d+)(?:-(.*))?$/;

export function keyFromFolder(name: string): { key: string; slug: string } | undefined {
  const m = name.match(FOLDER_KEY);
  if (!m) return undefined;
  return { key: m[1].toUpperCase(), slug: m[2] ?? "" };
}

/** Exact ^<KEY>- (or exact <KEY>) match; YZ-1 never matches YZ-10. */
export function folderMatchesKey(name: string, key: string): boolean {
  return new RegExp("^" + escapeRe(key) + "(?:-|$)", "i").test(name);
}

// --- reading tickets ----------------------------------------------------------

function listOutputs(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string, depth: number) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name.startsWith(".")) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory() && depth < 3) walk(path.join(d, e.name), r, depth + 1);
      else out.push(e.isDirectory() ? r + "/" : r);
    }
  };
  walk(path.join(dir, "output"), "", 0);
  return out;
}

export function readTicket(sectionName: string, sectionDir: string, dir: string, layout: Layout, archived: boolean): Ticket {
  const name = path.basename(dir);
  const ctxText = readText(path.join(dir, "CONTEXT.md"));
  const legacyText = ctxText === undefined ? readText(path.join(dir, "ticket.md")) : undefined;
  const src = parseFrontMatter(ctxText ?? legacyText ?? "");
  const fm = src.fields;
  const body = src.body;
  const handoff = readText(path.join(dir, "handoff.md")) ?? "";
  const fromFolder = keyFromFolder(name);

  const key = (fm.key || fm.id || fromFolder?.key || name).toUpperCase();
  const h1 = body.match(/^#\s+(.+)$/m)?.[1] ?? "";
  const headingTitle = h1.replace(new RegExp("^(?:Handoff:\\s*)?" + escapeRe(key) + "\\s*[—–:-]?\\s*", "i"), "").trim();
  const title = fm.title || headingTitle || (fromFolder?.slug ?? name).replace(/-/g, " ");

  const rawStage = fm.stage || fm.status || bullet(handoff, "Stage") || "";
  const { stage: parsedStage, blocked } = normaliseStage(rawStage);
  const stage: Stage = archived && !fm.stage && !fm.status ? "Done" : parsedStage;

  const agentRaw = fm.agent || fm.assigned || "";
  const agent = agentRaw ? (agentRaw.startsWith("@") ? agentRaw : "@" + agentRaw) : "";

  const handoffNext = bullet(handoff, "Next concrete step") || bullet(handoff, "Next step");
  const nextStep = handoffNext || fm.next_step || mdSection(body, "Next step") || "";

  let progress = fm.progress || "";
  if (!progress) {
    const p = (rawStage + " " + (bullet(handoff, "Progress") || "")).match(/\b(\d+)\s*\/\s*(\d+)\b/);
    if (p) progress = p[1] + "/" + p[2];
  }

  return {
    section: fm.section || sectionName,
    layout,
    sectionDir,
    dir,
    name,
    key,
    title,
    stage,
    rawStage,
    blocked,
    progress,
    agent,
    goal: mdSection(body, "Goal") || fm.goal || "",
    nextStep,
    repoPath: fm.repo_path ? expandHome(fm.repo_path.trim()) : "",
    updatedAt: fm.updated_at || bullet(handoff, "Updated") || "",
    check: parseCheck(readText(path.join(dir, "check.md"))),
    outputs: listOutputs(dir),
    archived,
    hasContext: ctxText !== undefined,
  };
}

function looksLikeTicket(dir: string, name: string): boolean {
  if (keyFromFolder(name)) return true;
  return fs.existsSync(path.join(dir, "CONTEXT.md")) || fs.existsSync(path.join(dir, "ticket.md"));
}

export interface ScanResult { tickets: Ticket[]; sections: string[] }

/** Discover tickets in both record-library and flat-section layouts (plus the legacy v1 prototype layout). */
export function scanTickets(root = rootDir(), includeArchived = false): ScanResult {
  const tickets: Ticket[] = [];
  const sections = new Set<string>();
  const seen = new Set<string>();

  const add = (sectionName: string, sectionDir: string, d: string, layout: Layout, archived: boolean) => {
    if (seen.has(d)) return;
    seen.add(d);
    tickets.push(readTicket(sectionName, sectionDir, d, layout, archived));
  };

  const scanSection = (sectionName: string, sectionDir: string, layout: Layout) => {
    sections.add(sectionName);
    const activeDir = path.join(sectionDir, "active");
    if (isDir(activeDir)) {
      for (const n of listDirs(activeDir)) {
        const d = path.join(activeDir, n);
        if (looksLikeTicket(d, n)) add(sectionName, sectionDir, d, layout, false);
      }
    }
    if (includeArchived) {
      for (const a of ["archive", "_archive"]) {
        const ad = path.join(sectionDir, a);
        if (!isDir(ad)) continue;
        for (const n of listDirs(ad)) {
          const d = path.join(ad, n);
          if (looksLikeTicket(d, n)) add(sectionName, sectionDir, d, layout, true);
        }
      }
    }
    if (layout === "legacy") {
      // v1 prototype: tickets sat directly under <root>/<section>/<KEY>-<slug>/
      for (const n of listDirs(sectionDir)) {
        if (n === "active" || n === "archive" || n.startsWith("_")) continue;
        const d = path.join(sectionDir, n);
        if (fs.existsSync(path.join(d, "CONTEXT.md")) || fs.existsSync(path.join(d, "ticket.md"))) add(sectionName, sectionDir, d, "legacy", false);
      }
    }
  };

  const sectionsRoot = path.join(root, "sections");
  if (isDir(sectionsRoot)) {
    for (const s of listDirs(sectionsRoot)) {
      if (!s.startsWith("_")) scanSection(s, path.join(sectionsRoot, s), "record-library");
    }
  }
  for (const s of listDirs(root)) {
    if (s === "sections" || s.startsWith("_")) continue;
    const sd = path.join(root, s);
    if (!isDir(sd)) continue;
    const flat = isDir(path.join(sd, "active")) || isDir(path.join(sd, "archive"));
    scanSection(s, sd, flat ? "flat-section" : "legacy");
  }

  tickets.sort((a, b) => a.section.localeCompare(b.section) || a.key.localeCompare(b.key, undefined, { numeric: true }));
  return { tickets, sections: [...sections].sort() };
}

export function listTickets(includeArchived = false, root = rootDir()): Ticket[] {
  return scanTickets(root, includeArchived).tickets;
}

export function listSections(root = rootDir()): string[] {
  const found = scanTickets(root, true).sections;
  return [...new Set([...SECTIONS.map((s) => s.slug), ...found])];
}

/** Find a ticket by exact key (active first, then archived). */
export function findByKey(key: string, tickets: Ticket[]): Ticket | undefined {
  const k = key.trim().toUpperCase();
  return tickets.find((t) => !t.archived && t.key === k) ?? tickets.find((t) => t.key === k);
}

/** Working directory for VS Code / Terminal: repo_path when set and present, else the ticket folder. */
export function workDir(t: Ticket): string {
  if (t.repoPath && isDir(t.repoPath)) return t.repoPath;
  return t.dir;
}

// --- timestamps ---------------------------------------------------------------

export function nowIso(d = new Date()): string {
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" +
    pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) +
    sign + pad(off / 60) + ":" + pad(Math.abs(off) % 60)
  );
}

// --- writers ------------------------------------------------------------------

function yamlValue(v: string): string {
  if (v === "") return "";
  if (/^\s|\s$|:\s|\s#|^[-?:,[\]{}#&*!|>'"%@\`]/.test(v)) return JSON.stringify(v);
  return v;
}

/** Set or insert top-level front-matter fields, preserving everything else. Creates a block if absent. */
export function setFrontMatter(text: string, updates: Record<string, string>): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() !== "");
  if (start < 0 || lines[start].trim() !== "---") {
    const fm = ["---", ...Object.entries(updates).map(([k, v]) => k + ": " + yamlValue(v)), "---", ""];
    return fm.join("\n") + text;
  }
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) if (lines[i].trim() === "---") { end = i; break; }
  if (end < 0) throw new Error("CONTEXT.md front matter is not closed");
  const pending = { ...updates };
  for (let i = start + 1; i < end; i++) {
    const kv = lines[i].match(/^([A-Za-z_][\w-]*):/);
    if (kv && kv[1] in pending) {
      lines[i] = kv[1] + ": " + yamlValue(pending[kv[1]]);
      delete pending[kv[1]];
    }
  }
  const insert = Object.entries(pending).map(([k, v]) => k + ": " + yamlValue(v));
  lines.splice(end, 0, ...insert);
  return lines.join("\n");
}

function writeAtomic(file: string, text: string) {
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

export class StageAdvanceError extends Error {}

/**
 * Advance one stage along Context → Plan → Build → Review → MR (→ Done).
 * Refuses when check.md line 1 starts with "fail" (workflow check gate).
 * Updates stage + updated_at in CONTEXT.md front matter and the Stage/Updated bullets in handoff.md.
 */
export function advanceStage(t: Ticket, opts: { to?: Stage; now?: Date } = {}): Stage {
  if (t.archived) throw new StageAdvanceError("Ticket is archived");
  const fresh = parseCheck(readText(path.join(t.dir, "check.md")));
  if (fresh.status === "fail") throw new StageAdvanceError("check.md is fail: " + fresh.reason);
  const to = opts.to ?? nextStage(t.stage);
  if (!to) throw new StageAdvanceError("Already at " + t.stage);
  const stamp = nowIso(opts.now);
  const ctxFile = path.join(t.dir, "CONTEXT.md");
  const ctx = readText(ctxFile);
  if (ctx !== undefined) {
    writeAtomic(ctxFile, setFrontMatter(ctx, { stage: to, updated_at: stamp }));
  } else {
    const legacy = path.join(t.dir, "ticket.md");
    const lt = readText(legacy);
    if (lt === undefined) throw new StageAdvanceError("No CONTEXT.md in " + t.dir);
    writeAtomic(legacy, /^status:.*$/m.test(lt) ? lt.replace(/^status:.*$/m, "status: " + to) : setFrontMatter(lt, { stage: to, updated_at: stamp }));
  }
  const hFile = path.join(t.dir, "handoff.md");
  const h = readText(hFile);
  if (h !== undefined) {
    let nh = h.replace(/^(\s*[-*]\s*\*\*Stage:\*\*\s*).*$/m, "$1" + to);
    nh = nh.replace(/^(\s*[-*]\s*\*\*Updated:\*\*\s*).*$/m, "$1" + stamp);
    if (nh !== h) writeAtomic(hFile, nh);
  }
  return to;
}

export function archiveTicket(t: Ticket): string {
  if (t.archived) throw new Error("Already archived");
  const dest = path.join(t.sectionDir, "archive", t.name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) throw new Error("Archive already has " + dest);
  fs.renameSync(t.dir, dest);
  return dest;
}

export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48)
    .replace(/-$/, "");
}

export function prefixForSection(sectionName: string): string {
  const s = SECTIONS.find((x) => x.slug === sectionName.toLowerCase());
  if (s) return s.prefix;
  return sectionName.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "TK";
}

/** Next sequential <PREFIX>-NNN across active/ and archive/ of the section (all layouts). */
export function nextKey(sectionName: string, root = rootDir()): string {
  const prefix = prefixForSection(sectionName);
  let max = 0;
  let width = 3;
  for (const t of scanTickets(root, true).tickets) {
    const m = t.key.match(/^([A-Z]+)-(\d+)$/);
    if (!m || m[1] !== prefix) continue;
    width = Math.max(width, m[2].length);
    max = Math.max(max, parseInt(m[2], 10));
  }
  return prefix + "-" + String(max + 1).padStart(width, "0");
}

/** Where new tickets go: record library if <root>/sections exists or root is new; flat layout if only flat sections exist. */
export function newTicketLayout(root = rootDir()): "record-library" | "flat-section" {
  if (isDir(path.join(root, "sections"))) return "record-library";
  const kids = listDirs(root).filter((s) => !s.startsWith("_"));
  if (kids.some((s) => isDir(path.join(root, s, "active")) || isDir(path.join(root, s, "archive")))) return "flat-section";
  return "record-library";
}

export interface NewTicket {
  section: string;
  key: string;
  title: string;
  nextStep?: string;
  repoPath?: string;
  agent?: string;
  goal?: string;
}

export function createTicket(n: NewTicket, root = rootDir(), now = new Date()): Ticket {
  const sectionName = n.section.trim().toLowerCase();
  const key = n.key.trim().toUpperCase();
  const title = n.title.trim();
  if (!sectionName || !key || !title) throw new Error("Section, key and title are required");
  if (!/^[A-Za-z0-9_-]+$/.test(sectionName)) throw new Error("Section must be a simple folder name");
  if (!/^[A-Z]+-\d+$/.test(key)) throw new Error("Key must look like PR-001");
  const expected = SECTIONS.find((s) => s.slug === sectionName)?.prefix;
  if (expected && !key.startsWith(expected + "-")) throw new Error("Section " + sectionName + " uses prefix " + expected + "-");
  // exact ^<KEY>- collision check across active and archive
  const clash = scanTickets(root, true).tickets.find((t) => folderMatchesKey(t.name, key) || t.key === key);
  if (clash) throw new Error(key + " already exists at " + clash.dir);

  const layout = newTicketLayout(root);
  const sectionDir = layout === "record-library" ? path.join(root, "sections", sectionName) : path.join(root, sectionName);
  const dir = path.join(sectionDir, "active", key + "-" + (slug(title) || "ticket"));
  if (fs.existsSync(dir)) throw new Error("Already exists: " + dir);
  fs.mkdirSync(path.join(dir, "output"), { recursive: true });
  fs.mkdirSync(path.join(sectionDir, "archive"), { recursive: true });
  const stamp = nowIso(now);
  const nextStep = (n.nextStep || "").trim() || "Confirm acceptance criteria and target files";
  const fm = [
    "---",
    "key: " + key,
    "title: " + yamlValue(title),
    "section: " + sectionName,
    "stage: Context",
    "next_step: " + yamlValue(nextStep),
    "repo_path: " + yamlValue((n.repoPath || "").trim()),
    "updated_at: " + stamp,
  ];
  if (n.agent && n.agent.trim()) fm.push("agent: " + yamlValue(n.agent.trim().replace(/^@/, "")));
  fm.push("---");
  writeAtomic(
    path.join(dir, "CONTEXT.md"),
    [
      ...fm,
      "",
      "# " + key + " — " + title,
      "",
      "## Goal",
      (n.goal || "").trim() || "One short paragraph describing the desired outcome.",
      "",
      "## Acceptance criteria",
      "- [ ] Observable result 1",
      "- [ ] Observable result 2",
      "",
      "## Out of scope",
      "- What this ticket does not change",
      "",
    ].join("\n"),
  );
  writeAtomic(
    path.join(dir, "handoff.md"),
    [
      "# Handoff: " + key,
      "",
      "- **Stage:** Context",
      "- **Next concrete step:** " + nextStep,
      "- **Updated:** " + stamp,
      "",
      "## Notes & decisions",
      "- Work item created from Redcast Workbench.",
      "",
    ].join("\n"),
  );
  writeAtomic(path.join(dir, "check.md"), ["pass", "- Brief and acceptance criteria saved; ready for Plan.", ""].join("\n"));
  return readTicket(sectionName, sectionDir, dir, layout, false);
}

// --- prompts --------------------------------------------------------------------

export function chatTitle(t: Ticket): string {
  return (t.key + " " + t.title).trim();
}

export function starterPrompt(t: Ticket): string {
  const work = t.repoPath ? " Work in the linked repo " + t.repoPath + "." : "";
  return (
    "Work on ticket " + t.key + " in " + t.dir + ". Read CONTEXT.md, handoff.md and check.md there, then continue from stage " +
    t.stage + (t.nextStep ? ": " + t.nextStep : "") + "." + work +
    " Keep CONTEXT.md (stage, next_step, updated_at) and handoff.md current, write outputs to output/, and put pass or fail: <reason> on line 1 of check.md."
  );
}

export function menuBarTitle(t: Ticket | undefined): string {
  if (!t) return "Workbench";
  const prog = t.progress || stagePosition(t.stage);
  return t.key + " · " + (t.blocked ? "Blocked " : "") + t.stage + " " + prog;
}

// --- SVG stepper ----------------------------------------------------------------

function xml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface StepperOptions { large?: boolean; blocked?: boolean }

/**
 * Inline SVG stage stepper as a data: URI for Markdown in Detail panes.
 * Literal colours on a dark backing pill keep it legible in dark and light mode
 * without relying on host-side raycast-* colour rewriting.
 */
export function stageStepperSvg(stage: Stage, opts: StepperOptions = {}): string {
  const large = !!opts.large;
  const r = large ? 17 : 12;
  const font = large ? 16 : 12;
  const gap = large ? 128 : 96;
  const padX = large ? 40 : 30;
  const cy = large ? 30 : 22;
  const labelY = cy + r + (large ? 24 : 18);
  const h = labelY + (large ? 14 : 10);
  const w = padX * 2 + gap * (STEPPER_STAGES.length - 1);
  const cur = stage === "Done" ? STEPPER_STAGES.length : STAGES.indexOf(stage);
  const parts: string[] = [];
  parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Stage ' + xml(stage) + '">');
  parts.push('<rect x="0" y="0" width="' + w + '" height="' + h + '" rx="' + (large ? 14 : 10) + '" fill="#1f2128"/>');
  const doneFill = "#30d158";
  const curFill = opts.blocked ? "#ff9f0a" : "#0a84ff";
  const todoFill = "#3a3d46";
  const ff = "-apple-system, SF Pro Text, Helvetica Neue, Arial, sans-serif";
  for (let i = 0; i < STEPPER_STAGES.length - 1; i++) {
    const x1 = padX + gap * i + r + 4;
    const x2 = padX + gap * (i + 1) - r - 4;
    const colour = i + 1 < cur ? doneFill : i + 1 === cur ? curFill : "#4a4d57";
    parts.push('<line x1="' + x1 + '" y1="' + cy + '" x2="' + x2 + '" y2="' + cy + '" stroke="' + colour + '" stroke-width="' + (large ? 4 : 3) + '" stroke-linecap="round"/>');
  }
  STEPPER_STAGES.forEach((s, i) => {
    const cx = padX + gap * i;
    const state = i < cur ? "done" : i === cur ? "current" : "todo";
    const fill = state === "done" ? doneFill : state === "current" ? curFill : todoFill;
    if (state === "current") {
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + (large ? 6 : 4)) + '" fill="none" stroke="' + curFill + '" stroke-opacity="0.45" stroke-width="3"/>');
    }
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"/>');
    const inner = state === "done" ? "✓" : state === "current" && opts.blocked ? "!" : String(i + 1);
    parts.push('<text x="' + cx + '" y="' + (cy + font * 0.36).toFixed(1) + '" text-anchor="middle" font-family="' + ff + '" font-size="' + (state === "done" ? font + 1 : font) + '" font-weight="600" fill="#ffffff">' + inner + "</text>");
    const labelColour = state === "todo" ? "#9a9da8" : "#f2f2f7";
    parts.push('<text x="' + cx + '" y="' + labelY + '" text-anchor="middle" font-family="' + ff + '" font-size="' + font + '" font-weight="' + (state === "current" ? "700" : "500") + '" fill="' + labelColour + '">' + s + "</text>");
  });
  parts.push("</svg>");
  return "data:image/svg+xml;base64," + Buffer.from(parts.join(""), "utf8").toString("base64");
}

export function stepperMarkdown(t: { stage: Stage; blocked: boolean }, large = false): string {
  return "![Stage " + t.stage + "](" + stageStepperSvg(t.stage, { large, blocked: t.blocked }) + ")";
}
