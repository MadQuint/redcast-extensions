# Workbench

Live Stage Board, **Now** focus view and menu bar for Markdown work-item folders, read straight from disk.

## Commands

| Command | Title | Mode |
|---|---|---|
| `tickets` | Live Stage Board | view |
| `now` | Now — Focus View | view |
| `menu-bar` | Workbench Menu Bar | menu-bar (refreshes every minute) |
| `new-item` | New Workbench Item | view |

## Preferences

- **Workbench root** (`workbenchRoot`) — folder holding `sections/<section>/active/` or `<section>/active/`. Default `~/Tickets`. The older names `ticketsRoot` and `root` are still read if `workbenchRoot` is empty.
- **Editor app** — default `Visual Studio Code`.
- **Terminal app** — default `Alacritty`.

## Install

In Redcast: **Settings → Extensions → Install from GitHub**, then enter
`https://github.com/MadQuint/redcast-extensions/tree/main/extensions/workbench`.
