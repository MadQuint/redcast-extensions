import { Clipboard, Icon, LaunchType, MenuBarExtra, launchCommand, open, showInFinder } from "@raycast/api";
import { useEffect, useState } from "react";
import { Ticket, checkLabel, menuBarTitle, prefsSafe, stagePosition, starterPrompt, workDir } from "./lib";
import { resolveFocus, setFocusKey } from "./focus";

export default function ActiveTicketMenuBar() {
  const [ticket, setTicket] = useState<Ticket | undefined>();
  const [active, setActive] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    const f = await resolveFocus();
    setTicket(f.ticket);
    setActive(f.active);
    setLoading(false);
  };
  useEffect(() => {
    void reload();
  }, []);

  const t = ticket;
  const prefs = prefsSafe();
  return (
    <MenuBarExtra isLoading={loading} icon={Icon.BullsEye} title={menuBarTitle(t)} tooltip="Workbench — focused item">
      {t ? (
        <>
          <MenuBarExtra.Section title={t.key + " — " + t.title}>
            <MenuBarExtra.Item title={"Stage: " + (t.blocked ? "Blocked · " : "") + t.stage + " " + (t.progress || stagePosition(t.stage))} />
            <MenuBarExtra.Item title={"Next: " + (t.nextStep || "—")} />
            <MenuBarExtra.Item title={"Check: " + checkLabel(t.check)} />
            {t.agent ? <MenuBarExtra.Item title={"Agent: " + t.agent} /> : null}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title={workDir(t) !== t.dir ? "Open Repo in VS Code" : "Open Item in VS Code"} icon={Icon.Code}
              onAction={() => open(workDir(t), prefs.editor?.trim() || "Visual Studio Code")} />
            <MenuBarExtra.Item title={workDir(t) !== t.dir ? "Open Repo in Terminal" : "Open Item in Terminal"} icon={Icon.Terminal}
              onAction={() => open(workDir(t), prefs.terminal?.trim() || "Alacritty")} />
            <MenuBarExtra.Item title="Reveal Item Folder in Finder" icon={Icon.Finder} onAction={() => showInFinder(t.dir)} />
            {t.nextStep ? <MenuBarExtra.Item title="Copy Next Step" icon={Icon.Clipboard} onAction={() => Clipboard.copy(t.nextStep)} /> : null}
            <MenuBarExtra.Item title="Copy Starter Prompt" icon={Icon.Clipboard} onAction={() => Clipboard.copy(starterPrompt(t))} />
          </MenuBarExtra.Section>
        </>
      ) : (
        <MenuBarExtra.Item title="No active tickets" />
      )}
      {active.length > 0 ? (
        <MenuBarExtra.Submenu title="Switch Focused Ticket" icon={Icon.Switch}>
          {active.map((a) => (
            <MenuBarExtra.Item
              key={a.dir}
              title={a.key + " — " + a.title + "  (" + a.stage + ")"}
              icon={t && a.key === t.key ? Icon.BullsEye : Icon.Circle}
              onAction={async () => { await setFocusKey(a.key); await reload(); }}
            />
          ))}
        </MenuBarExtra.Submenu>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Now Focus View" icon={Icon.Eye} onAction={() => launchCommand({ name: "now", type: LaunchType.UserInitiated })} />
        <MenuBarExtra.Item title="Open Live Stage Board" icon={Icon.List} onAction={() => launchCommand({ name: "tickets", type: LaunchType.UserInitiated })} />
        <MenuBarExtra.Item title="New Workbench Item…" icon={Icon.Plus} onAction={() => launchCommand({ name: "new-item", type: LaunchType.UserInitiated })} />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
