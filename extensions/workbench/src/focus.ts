import { LocalStorage } from "@raycast/api";
import { FOCUS_KEY, Ticket, findByKey, scanTickets } from "./lib";

/** Focus is stored as the ticket key (stable across active/ -> archive/ moves). */
export async function getFocusKey(): Promise<string> {
  const v = await LocalStorage.getItem<string>(FOCUS_KEY);
  return typeof v === "string" ? v : "";
}

export async function setFocusKey(key: string): Promise<void> {
  await LocalStorage.setItem(FOCUS_KEY, key);
}

export async function clearFocus(): Promise<void> {
  await LocalStorage.removeItem(FOCUS_KEY);
}

export interface FocusState { ticket?: Ticket; active: Ticket[]; focusKey: string; stale: boolean }

/** Resolve the focused ticket: stored key if still active, otherwise the first active ticket. */
export async function resolveFocus(): Promise<FocusState> {
  const focusKey = await getFocusKey();
  const active = scanTickets(undefined, false).tickets;
  if (focusKey) {
    const t = findByKey(focusKey, active);
    if (t && !t.archived) return { ticket: t, active, focusKey, stale: false };
  }
  return { ticket: active[0], active, focusKey, stale: !!focusKey };
}
