import { Action, ActionPanel, Clipboard, Form, Toast, popToRoot, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { SECTIONS, chatTitle, createTicket, listSections, newTicketLayout, nextKey, rootDir, starterPrompt } from "./lib";
import { setFocusKey } from "./focus";

export default function NewTicket() {
  const [sections, setSections] = useState<string[]>(SECTIONS.map((s) => s.slug));
  const [section, setSection] = useState("yourzone");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);

  useEffect(() => {
    setSections(listSections());
  }, []);

  useEffect(() => {
    if (!keyTouched) {
      try {
        setKey(nextKey(section));
      } catch {
        setKey("");
      }
    }
  }, [section, keyTouched]);

  async function submit(v: { section: string; newSection?: string; key: string; title: string; nextStep?: string; repoPath?: string; goal?: string; agent?: string }) {
    const sec = ((v.newSection && v.newSection.trim()) || v.section || "").toLowerCase();
    try {
      const t = createTicket({ section: sec, key: v.key, title: v.title, nextStep: v.nextStep, repoPath: v.repoPath, goal: v.goal, agent: v.agent });
      await setFocusKey(t.key);
      await Clipboard.copy(starterPrompt(t));
      await showToast({
        style: Toast.Style.Success,
        title: "Created " + chatTitle(t) + " · set as Now focus",
        message: "Starter prompt copied. Paste it into a new AI Chat in folder " + sec + ".",
      });
      await popToRoot();
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not create ticket", message: String(e instanceof Error ? e.message : e) });
    }
  }

  let layoutNote = "";
  try {
    layoutNote = (newTicketLayout() === "record-library" ? "sections/<section>/active/" : "<section>/active/") + "<KEY>-<slug>/ under " + rootDir();
  } catch {
    layoutNote = "";
  }

  return (
    <Form actions={<ActionPanel><Action.SubmitForm title="Create Item" onSubmit={submit} /></ActionPanel>}>
      <Form.Dropdown id="section" title="Section" value={section} onChange={setSection} storeValue>
        {sections.map((s) => {
          const known = SECTIONS.find((x) => x.slug === s);
          return <Form.Dropdown.Item key={s} value={s} title={known ? s + " (" + known.prefix + ") — " + known.title : s} />;
        })}
      </Form.Dropdown>
      <Form.TextField id="newSection" title="Or new section" placeholder="optional slug, e.g. homelab" />
      <Form.TextField id="key" title="Item key" placeholder="YZ-001" value={key} onChange={(v) => { setKeyTouched(true); setKey(v); }} />
      <Form.TextField id="title" title="Title" placeholder="Short item title" />
      <Form.TextField id="nextStep" title="Next step" placeholder="Confirm acceptance criteria and target files" />
      <Form.TextField id="repoPath" title="Repo path" placeholder="/Users/<user>/Projects/<repo>" />
      <Form.TextArea id="goal" title="Goal" placeholder="One short paragraph describing the desired outcome." />
      <Form.TextField id="agent" title="Assigned agent" placeholder="optional, e.g. Michelangelo" />
      <Form.Description title="Creates" text={layoutNote + " with CONTEXT.md, handoff.md, check.md and output/. The new item becomes the Now focus."} />
    </Form>
  );
}
