# Pendenzen Dashboard

A calm daily view of your open tasks. It shows you what's overdue, what's due today and what's coming up, across all your projects and areas, and you can deal with each task right there.

*Pendenzen* is Swiss German for "open items you still have to deal with".

## What it does

- **Needs attention:** overdue tasks (red), tasks due today (orange), and project deadlines in the next 7 days.
- **Next 14 days**, **Later**, **No date** and **Inbox** groups, each with a count.
- One tap per task: **Done**, **Won't do**, **Reschedule…**, **Delete** and **Open** (jumps to the line in the note).
- **Undo** after every action, plus **Revert…** to roll back any change from the last 30 days, on any device.
- **New task** dialog: pick the project or area it belongs to and a due date (today, tomorrow, next week, in 14 days or a custom date). The task is added under the note's `## Tasks` heading, which is created if it doesn't exist yet.
- **Filter** by category (for example Personal and Work) or by a single project, and **search** all tasks.
- Works on desktop and mobile. The interface is in English or German and follows Obsidian's language.

The plugin only changes the task lines you act on, plus a project's `area` property when you set it in the settings. It uses no network and collects no data.

## How your vault is read

Choose three folders in the settings:

| Setting | Default | What counts |
| --- | --- | --- |
| Inbox folder | `Inbox` | Every task in this folder goes to the **Inbox** group. |
| Projects folder | `Projects` | Every note directly inside is a project, and so is every subfolder. |
| Areas folder | `Areas` | Every note directly inside (`Health.md`) and every subfolder (`Health/…`) is an area. |

Leave a folder empty if you don't use it.

**Project notes.** A project folder can contain a project note: either a folder note (`Projects/Website/Website.md`) or any note with `type: project` in its properties. The project note can hold these properties:

```yaml
---
type: project          # optional for folder notes
status: active         # done, completed, archived, cancelled or idea hide the project
deadline: 2027-03-31   # shown under "Needs attention" 7 days before
priority: high         # high, medium or low; tasks inherit it
area: "[[Health]]"     # links the project to an area, which decides its category
aliases: [Website relaunch]  # first alias is used as the display name
---
```

Projects without a project note still show up, named after their folder. You can't add new tasks to them from the dialog, though, because there is no note to write to.

**Tasks** are ordinary Markdown checkboxes. Due dates use the same emoji format as the Tasks plugin:

```markdown
- [ ] Call the plumber 📅 2027-01-15
- [ ] Renew passport ⏫
```

`⏫`/`🔺` means high priority, `🔼` medium and `🔽` low. Completed tasks get `✅ date` and dropped tasks `[-]` with `❌ date`, both compatible with the Tasks plugin.

## Categories

Categories are the colored filters at the top (Personal and Work to start with). Under **Settings → Area categories** you assign each area to a category, and projects follow the area they link to. Anything without an area goes to the default category.

## History and undo

Before each change, the plugin saves a snapshot of the note and adds the change to a history log. Both are deleted automatically after 30 days. By default they live inside the plugin folder (`.obsidian/plugins/pendenzen-dashboard/data`). If you use several devices, pick a **data folder** inside your vault so the history gets synced and **Revert…** works across devices.

## Installation

From Obsidian: **Settings → Community plugins → Browse**, search for "Pendenzen Dashboard", install and enable it. Then open it from the ribbon icon or with the command **Pendenzen Dashboard: Open dashboard**.

Manual: copy `main.js`, `manifest.json` and `styles.css` from the [latest release](../../releases/latest) to `<vault>/.obsidian/plugins/pendenzen-dashboard/`.

## Development

```bash
npm install
npm test             # unit tests
npm run build        # production build
PLUGIN_VAULT=/path/to/test-vault npm run install-vault
```

## License

[MIT](LICENSE)
