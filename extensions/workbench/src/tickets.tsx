import {
  Action, ActionPanel, Color, Detail, Icon, LaunchType, List, Toast, launchCommand, open, showToast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { STAGES, Ticket, rootDir, scanTickets, stagePosition } from "./lib";
import { getFocusKey } from "./focus";
import { TicketActions, TicketMetadata, checkTag, detailMarkdown, stageTag } from "./ui";

export default function LiveStageBoard() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [filter, setFilter] = useState("active");
  const [focusKey, setFocus] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = scanTickets(undefined, true);
      setTickets(res.tickets);
      setSections(res.sections);
      setFocus(await getFocusKey());
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not read tickets", message: String(e) });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const showArchived = filter === "archived" || filter === "all";
  const visible = tickets.filter((t) => {
    if (filter === "active") return !t.archived;
    if (filter === "archived") return t.archived;
    if (filter === "all") return true;
    if (filter.startsWith("section:")) return !t.archived && t.section === filter.slice(8);
    if (filter.startsWith("stage:")) return !t.archived && t.stage === filter.slice(6);
    return true;
  });
  const shownSections = [...new Set([...sections, ...visible.map((t) => t.section)])].sort();

  return (
    <List
      isLoading={loading}
      isShowingDetail
      searchBarPlaceholder="Search tickets by key, title, next step, agent…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={setFilter}>
          <List.Dropdown.Item title="All active" value="active" icon={Icon.Circle} />
          <List.Dropdown.Section title="Section">
            {sections.map((s) => <List.Dropdown.Item key={"s" + s} title={s} value={"section:" + s} />)}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Stage">
            {STAGES.map((s) => <List.Dropdown.Item key={"g" + s} title={s} value={"stage:" + s} />)}
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Archive">
            <List.Dropdown.Item title="Archived only" value="archived" />
            <List.Dropdown.Item title="Active + archived" value="all" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {visible.length === 0 && !loading ? (
        <List.EmptyView
          title={showArchived ? "No tickets match" : "No active tickets"}
          description={"Root: " + rootDir() + ". Run New Workbench Item to create one."}
          actions={<ActionPanel><Action title="Open Workbench Root" onAction={() => open(rootDir())} /></ActionPanel>}
        />
      ) : null}
      {shownSections.map((section) => {
        const items = visible.filter((t) => t.section === section);
        if (items.length === 0) return null;
        return (
          <List.Section key={section} title={section} subtitle={items.length + (items.length === 1 ? " ticket" : " tickets")}>
            {items.map((t) => {
              const isFocus = !t.archived && t.key === focusKey;
              return (
                <List.Item
                  key={t.dir}
                  icon={isFocus ? { source: Icon.BullsEye, tintColor: Color.Red } : { source: Icon.Circle, tintColor: stageTag(t).tag.color }}
                  title={t.key}
                  subtitle={t.title}
                  keywords={[t.title, t.agent, t.section, t.stage, t.nextStep]}
                  accessories={[stageTag(t), checkTag(t), ...(t.progress ? [{ text: t.progress }] : [])]}
                  detail={
                    <List.Item.Detail
                      markdown={(isFocus ? "> 🎯 **Now focus**\n\n" : "") + detailMarkdown(t, false)}
                      metadata={<TicketMetadata t={t} />}
                    />
                  }
                  actions={
                    <ActionPanel>
                      <TicketActions
                        t={t}
                        isFocus={isFocus}
                        onChange={reload}
                        extra={
                          <ActionPanel.Section title="Views">
                            <Action title="Open Now Focus View" icon={Icon.Eye} shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                              onAction={() => launchCommand({ name: "now", type: LaunchType.UserInitiated })} />
                            <Action.Push title="Item Details" icon={Icon.AppWindowSidebarLeft} target={<TicketDetail t={t} onChange={reload} />} />
                          </ActionPanel.Section>
                        }
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}

function TicketDetail(props: { t: Ticket; onChange: () => void | Promise<void> }) {
  const [t, setT] = useState(props.t);
  const refresh = async () => {
    const fresh = scanTickets(undefined, true).tickets.find((x) => x.name === t.name && x.section === t.section);
    if (fresh) setT(fresh);
    await props.onChange();
  };
  return (
    <Detail
      navigationTitle={t.key + " · " + t.stage + " " + (t.progress || stagePosition(t.stage))}
      markdown={detailMarkdown(t, true)}
      metadata={<TicketMetadata t={t} />}
      actions={<ActionPanel><TicketActions t={t} onChange={refresh} /></ActionPanel>}
    />
  );
}
