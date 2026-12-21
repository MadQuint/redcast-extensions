import { Action, ActionPanel, Alert, Color, Icon, Toast, confirmAlert, open, showToast } from "@raycast/api";
import path from "node:path";
import {
  Stage, Ticket, advanceStage, archiveTicket, checkLabel, nextStage, prefsSafe, starterPrompt, stepperMarkdown, workDir,
} from "./lib";
import { clearFocus, setFocusKey } from "./focus";

export const STAGE_COLOR: Record<Stage, Color> = {
  Context: Color.Blue,
  Plan: Color.Yellow,
  Build: Color.Green,
  Review: Color.Purple,
  MR: Color.Orange,
  Done: Color.SecondaryText,
};

export function stageTag(t: Ticket) {
  const label = (t.blocked ? "Blocked · " : "") + t.stage + (t.archived ? " (archived)" : "");
  return { tag: { value: label, color: t.blocked ? Color.Red : STAGE_COLOR[t.stage] } };
}

export function checkTag(t: Ticket) {
  const c = t.check.status;
  const color = c === "pass" ? Color.Green : c === "fail" ? Color.Red : Color.SecondaryText;
  const value = c === "pass" ? "pass" : c === "fail" ? "fail" : c === "missing" ? "no check" : "unknown";
  return { tag: { value, color }, tooltip: checkLabel(t.check) };
}

function editor(): string {
  return prefsSafe().editor?.trim() || "Visual Studio Code";
}
function terminal(): string {
  return prefsSafe().terminal?.trim() || "Alacritty";
}

export function openInEditor(t: Ticket) {
  return open(workDir(t), editor());
}
export function openInTerminal(t: Ticket) {
  return open(workDir(t), terminal());
}

function msg(e: unknown): string {
  return String(e instanceof Error ? e.message : e);
}

/** Advance stage with user feedback. Returns true if advanced. */
export async function doAdvance(t: Ticket): Promise<boolean> {
  const to = nextStage(t.stage);
  if (!to) {
    await showToast({ style: Toast.Style.Failure, title: t.key + " is already " + t.stage });
    return false;
  }
  if (t.check.status === "fail") {
    await showToast({ style: Toast.Style.Failure, title: "Cannot advance " + t.key, message: "check.md is fail: " + t.check.reason });
    return false;
  }
  try {
    const done = advanceStage(t);
    await showToast({ style: Toast.Style.Success, title: t.key + ": " + t.stage + " → " + done });
    return true;
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Could not advance " + t.key, message: msg(e) });
    return false;
  }
}

/** Archive with confirmation; warns when check.md is not pass. Returns true if archived. */
export async function doArchive(t: Ticket): Promise<boolean> {
  const notPass = t.check.status !== "pass";
  const ok = await confirmAlert({
    title: "Archive " + t.key + "?",
    message:
      (notPass ? "⚠️ check.md is not pass (" + checkLabel(t.check) + ").\n\n" : "") +
      "Moves " + t.name + " from active/ to archive/. Archive the matching AI Chat yourself.",
    primaryAction: { title: notPass ? "Archive Anyway" : "Archive", style: Alert.ActionStyle.Destructive },
  });
  if (!ok) return false;
  try {
    const dest = archiveTicket(t);
    await showToast({ style: Toast.Style.Success, title: "Archived " + t.key, message: dest });
    return true;
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title: "Archive failed", message: msg(e) });
    return false;
  }
}

export async function doFocus(t: Ticket) {
  await setFocusKey(t.key);
  await showToast({ style: Toast.Style.Success, title: "Now focus: " + t.key, message: t.title });
}

export async function doClearFocus() {
  await clearFocus();
}

export function TicketActions(props: {
  t: Ticket;
  isFocus?: boolean;
  onChange: () => void | Promise<void>;
  extra?: React.ReactNode;
  switchFocus?: React.ReactNode;
}) {
  const { t, onChange } = props;
  const wd = workDir(t);
  const repoNote = wd !== t.dir ? " (repo)" : "";
  const adv = nextStage(t.stage);
  return (
    <>
      <ActionPanel.Section title="Focus">
        {!props.isFocus && !t.archived ? (
          <Action title="Set as Now Focus" icon={Icon.BullsEye} shortcut={{ modifiers: ["cmd"], key: "n" }}
            onAction={async () => { await doFocus(t); await onChange(); }} />
        ) : null}
        {props.switchFocus}
        {!t.archived && adv ? (
          <Action title={"Advance Stage to " + adv} icon={Icon.Forward} shortcut={{ modifiers: ["cmd", "shift"], key: "arrowRight" }}
            onAction={async () => { if (await doAdvance(t)) await onChange(); }} />
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section title="Open">
        <Action title={"Open in VS Code" + repoNote} icon={Icon.Code} shortcut={{ modifiers: ["cmd"], key: "e" }} onAction={() => openInEditor(t)} />
        <Action title={"Open in Terminal" + repoNote} icon={Icon.Terminal} shortcut={{ modifiers: ["cmd", "shift"], key: "t" }} onAction={() => openInTerminal(t)} />
        {wd !== t.dir ? <Action title="Open Item Folder in VS Code" icon={Icon.Folder} onAction={() => open(t.dir, editor())} /> : null}
        <Action.ShowInFinder title="Reveal in Finder" path={t.dir} shortcut={{ modifiers: ["cmd"], key: "f" }} />
        <Action title="Open CONTEXT.md" icon={Icon.Document} onAction={() => open(path.join(t.dir, t.hasContext ? "CONTEXT.md" : "ticket.md"))} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard title="Copy Starter Prompt" content={starterPrompt(t)} shortcut={{ modifiers: ["cmd", "shift"], key: "c" }} />
        <Action.CopyToClipboard title="Copy Chat Title" content={(t.key + " " + t.title).trim()} />
        <Action.CopyToClipboard title="Copy Item Folder Path" content={t.dir} />
        {t.nextStep ? <Action.CopyToClipboard title="Copy Next Step" content={t.nextStep} /> : null}
      </ActionPanel.Section>
      {props.extra}
      <ActionPanel.Section title="Folder">
        {!t.archived ? (
          <Action title="Archive Item" icon={Icon.Tray} style={Action.Style.Destructive} shortcut={{ modifiers: ["ctrl"], key: "a" }}
            onAction={async () => { if (await doArchive(t)) await onChange(); }} />
        ) : null}
        <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={onChange} />
      </ActionPanel.Section>
    </>
  );
}

export function detailMarkdown(t: Ticket, large = false): string {
  const lines: string[] = [];
  lines.push("# " + t.key + " — " + t.title, "");
  lines.push(stepperMarkdown(t, large), "");
  lines.push("**Next step:** " + (t.nextStep || "_No next step recorded in handoff.md or CONTEXT.md._"), "");
  if (t.goal) lines.push("**Goal:** " + t.goal, "");
  if (t.outputs.length) {
    lines.push("**output/**", "");
    for (const o of t.outputs) lines.push("- " + o);
    lines.push("");
  }
  return lines.join("\n");
}

export function TicketMetadata(props: { t: Ticket }) {
  const t = props.t;
  return (
    <DetailMetadata>
      <Detail.Metadata.Label title="Section" text={t.section} />
      <Detail.Metadata.TagList title="Stage">
        <Detail.Metadata.TagList.Item text={(t.blocked ? "Blocked · " : "") + t.stage} color={t.blocked ? Color.Red : STAGE_COLOR[t.stage]} />
      </Detail.Metadata.TagList>
      <Detail.Metadata.Label title="Progress" text={t.progress || stagePosition(t.stage)} />
      <Detail.Metadata.TagList title="Check">
        <Detail.Metadata.TagList.Item
          text={t.check.status === "fail" ? "fail: " + t.check.reason : t.check.status === "missing" ? "no check.md" : t.check.status}
          color={t.check.status === "pass" ? Color.Green : t.check.status === "fail" ? Color.Red : Color.SecondaryText}
        />
      </Detail.Metadata.TagList>
      {t.agent ? <Detail.Metadata.Label title="Agent" text={t.agent} icon={Icon.Person} /> : null}
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Next step" text={t.nextStep || "—"} />
      {t.repoPath ? <Detail.Metadata.Label title="Repo" text={t.repoPath} icon={Icon.Code} /> : null}
      {t.updatedAt ? <Detail.Metadata.Label title="Updated" text={t.updatedAt} /> : null}
      <Detail.Metadata.Separator />
      <Detail.Metadata.Label title="Output files" text={t.outputs.length ? String(t.outputs.length) : "none"} />
      <Detail.Metadata.Label title="Folder" text={t.dir} icon={Icon.Folder} />
    </DetailMetadata>
  );
}

import { Detail } from "@raycast/api";
import { stagePosition } from "./lib";
const DetailMetadata = Detail.Metadata;
