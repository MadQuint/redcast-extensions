# Redcast Extensions

A small personal registry of Redcast extensions (Raycast-compatible), laid out like the official Raycast registry: one folder per extension under `extensions/`.

## Extensions

| Extension | Folder | What it does |
|---|---|---|
| **Workbench** | [`extensions/workbench`](extensions/workbench) | Live Stage Board, **Now** focus view and menu bar for Markdown work-item folders on disk. |

### Workbench

Workbench reads work-item folders straight from disk (no database, no daemon). Each item is a folder
`<KEY>-<slug>/` containing a `CONTEXT.md` with front matter `key`, `title`, `section`, `stage`,
`next_step`, `repo_path`, `updated_at`, plus `handoff.md`, `check.md` and `output/`.

- **Live Stage Board** — active items grouped by section, with the `Context → Plan → Build → Review → MR` stage stepper, the `check.md` gate status and the next step.
- **Now — Focus View** — only the focused item, its stage and the single next step.
- **Workbench Menu Bar** — the focused item and stage in the macOS menu bar.
- **New Workbench Item** — creates an item folder from the Markdown template.

Supported layouts: `sections/<section>/active/` and `<section>/active/` (archived items live in the sibling `archive/`). Sections `yourzone` (`YZ-`), `personal` (`PR-`) and `career` (`CR-`) are known; item keys are matched exactly by the `^<KEY>-` folder prefix.

Preference **Workbench root** defaults to `~/Tickets`.

## Installing in Redcast

1. Open **Settings → Extensions → Install from GitHub**.
2. Enter the extension's folder link, for example:
   ```
   https://github.com/MadQuint/redcast-extensions/tree/main/extensions/workbench
   ```
3. Click **Install**. Redcast downloads only that folder, installs dependencies and builds it on your Mac.

Entering just `MadQuint/redcast-extensions` builds the repository root, which is not an extension (it has no `package.json`), so always point at the extension folder.

Requires Node.js and a package manager (npm, pnpm, Yarn or Bun) on your Mac.

## Development

```sh
cd extensions/workbench
npm install
npm run typecheck
npm run build
npm test
```

## License

[MIT](LICENSE)
