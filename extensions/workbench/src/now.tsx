import { Action, ActionPanel, Color, Detail, Icon, LaunchType, launchCommand } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { Ticket, checkLabel, rootDir, stagePosition, stepperMarkdown } from "./lib";
import { resolveFocus, setFocusKey } from "./focus";
import { STAGE_COLOR, TicketActions, TicketMetadata } from "./ui";

export default function NowFocus() {
  const [ticket, setTicket] = useState<Ticket | undefined>();
  const [active, setActive] = useState<Ticket[]>([]);
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    const f = await resolveFocus();
    setTicket(f.ticket);
    setActive(f.active);
    setStale(f.stale);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!loading && !ticket) {
    return (
      <Detail
        markdown={"# Now\n\nNo active tickets in " + rootDir() + ".\n\nRun **New Workbench Item** to create one."}
        actions={
          <ActionPanel>
            <Action title="Open Live Stage Board" icon={Icon.List} onAction={() => launchCommand({ name: "tickets", type: LaunchType.UserInitiated })} />
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} />
          </ActionPanel>
        }
      />
    );
  }

  const t = ticket;
  const md = t
    ? [
        "# " + t.key + " — " + t.title,
        "",
        stepperMarkdown(t, true),
        "",
        "## ▶ Next",
        "",
        "### " + (t.nextStep || "No next step recorded — add one to handoff.md"),
        "",
        checkLabel(t.check) + (stale ? "  ·  _(previous focus ticket is gone; showing the first active ticket)_" : ""),
      ].join("\n")
    : "";

  const switcher = t ? (
    <ActionPanel.Submenu title="Switch Focus Ticket" icon={Icon.Switch} shortcut={{ modifiers: ["cmd"], key: "n" }}>
      {active.map((a) => (
        <Action
          key={a.dir}
          title={a.key + " — " + a.title}
          icon={{ source: a.key === t.key ? Icon.BullsEye : Icon.Circle, tintColor: a.key === t.key ? Color.Red : STAGE_COLOR[a.stage] }}
          onAction={async () => { await setFocusKey(a.key); await reload(); }}
        />
      ))}
      <Action title="Open Live Stage Board" icon={Icon.List} onAction={() => launchCommand({ name: "tickets", type: LaunchType.UserInitiated })} />
    </ActionPanel.Submenu>
  ) : null;

  return (
    <Detail
      isLoading={loading}
      navigationTitle={t ? "Now · " + t.key + " · " + t.stage + " " + (t.progress || stagePosition(t.stage)) : "Now"}
      markdown={md}
      metadata={t ? <TicketMetadata t={t} /> : undefined}
      actions={
        t ? (
          <ActionPanel>
            <TicketActions t={t} isFocus onChange={reload} switchFocus={switcher} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
