# Installation Writer 0.0.1

This version comes with **DSH 0.4.0-alpha.2**. Install the desktop version first, then DSH install the plug-in.

Writer 0.0.1 Fully adapted DSH **0.4.0-alpha.2**. Installation scope covers 0.4.0-alpha.1 from 0.4 Series version.0.5 The series needs to be re-adapted. Release scope expansion does not mean that every future release will be validated.Writer Plug-in package with DSH 0.4.0-alpha.2 CLI Unified requirements Node.js `^24.22.3 || >=26.13.1`. Comes with desktop Node 24.22.3 runtime.

> [!NOTE]
> The desktop version comes with its own runtime.
> In order to install the plug-in, no additional installation is required Node.js or pnpm.

> [!WARNING]
> DSH 0.4 will upgrade the workspace storage to v3, and write in the session `environment/change` event.
> in 0.4 Run profile and sessions cannot be rolled back directly to 0.3 DSH Open. Make a full backup before starting, or create a new independent profile.

## 1. Open plug-in management

1. Back up the original version before starting the new version profile independent of works, or newly created profile.
2. from [DSH Official website](https://www.deepseek.com/harness/) Installation **DSH 0.4.0-alpha.2**.
   When successful, the desktop can be opened.
3. Select in the sidebar **plug-in**.
4. Click **add plugin**.
   When successful, the installation identification input box appears on the page.

“official”Groups are only listed DSH Plugin included.Writer It is a third-party plug-in that is installed separately. After successful installation, it appears in **Installed** Group.

## 2. Fill in the package name

Only install the writing workbench for first time use. Fill in the package name and exact version in the table below.

> [!WARNING]
> Do not install the full version and the separate writing and retrieval packages at the same time.
> You can only choose one of these two entrances. Repeating the installation will leave two entrances.

> [!CAUTION]
> Do not force close the program while applying changes.
> Wait for the installation to complete first. When a new version is released, the images may not be synchronized yet. If the package cannot be found, switch back to the official npm Try again.

1. Paste the complete logo from the table below into the input box.
2. Check the package name, version and source in the preview.
3. Confirm installation.
   On success, the version in the preview is 0.0.1.

| plug-in | Input box content | Purpose |
| --- | --- | --- |
| writing workbench | `@netesy/writer@0.0.1` | Study room, design, writing, reviewing, finalizing and exporting |
| Search enhancement (optional) | `@netesy/writer-retrieval@0.0.1` | Embedding, scene recognition, rearrangement and map extraction, respectively configured and enabled |
| Whale Girl (optional) | `@netesy/writer-companion@0.0.1` | In-window companionship and session status feedback |
| full version | `@netesy/writer-full@0.0.1` | Install Writing Workbench and Search Enhancements at the same time |

For the official version, give priority to the official versionnpm.

## 3. Apply changes and review

> [!NOTE]
> Windows The close button in the title bar may just hide the program in the tray.
> When you need to restart, exit completely from the application menu and then reopen it.

1. Follow the plug-in manager's prompts to enable the plug-in.
2. Apply changes. If the page requires restarting, exit completely as above and then open it again.
   On success, the installed list matches the results below.

- **writing workbench**: The package name is correct and the version is 0.0.1. When enabled, the study room can be opened.
- **Search enhancement**: Embedding, scene recognition, rearrangement, and map extraction configurations can be found. They are turned off by default. Basic Writing does not require filling out these items first.
- **whale girl**: A character appears on the interface. After hiding, you can restore it from the corresponding settings.

The list of built-in plugins in settings is only for viewing status. Use the sidebar for both installation and uninstallation“plug-in”page.

## 4. Configure the model and start the first book

1. in DSH Configure the chat model and credentials in .
2. Choose a workspace where your work will reside.
   On success, the session displays this workspace.

The version record of the book warehouse needs to be available Git. If the desktop prompts that a tool is missing, follow its prompts to fill it in.

then read [Beginner's Tutorial](beginner.md) and [Book One and Chapter One](first-book.md).12 Writing and maintenance skills are provided with the main plugin. No additional installation skills are required.

Before you start writing, create a new conversation and select **writing mode**. This mode provides editor engagements, writing skills, and novel tools. Keep other defaults DSH Original usage. Open an existing book in a new writing mode conversation.
