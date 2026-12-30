# Beginner's Tutorial: From Installation to Chapter 1

> [!IMPORTANT]
> Writer 0.0.1 Supporting **DSH 0.4.0-alpha.2**. The three functional plug-ins and the full version are 0.0.1.
> DSH 0.4 will upgrade the workspace to v3, and write `environment/change`.
> passed 0.4 running profile and sessions cannot be returned 0.3 DSH Open. Back up before starting, or create a new independent profile.

This tutorial is completed in order: first back up, install and start the workbench, configure the model and open the workspace. Then build the book, write the first chapter, finalize and resume. This tutorial comes with **DSH 0.4.0-alpha.2**. See individual topic documents for details.

> [!NOTE]
> Screenshots of the workbench, study room and editor have been 2026-10-06 updated to 0.0.1.
> "Old Stories in Hebu" in the picture is an example of an original novel. Editor's suggestions and comments are from DeepSeek official API actual call. The remaining screenshots retain historical demo data for locating areas.

> [!CAUTION]
> Back up the workspace first. Chapter length is confirmed in the work contract; when not configured, no length judgment is made. See [Update record](../../CHANGELOG.md).

## 0. Let’s first distinguish five concepts

| Name | what is | It's your business |
| --- | --- | --- |
| **DSH**(DeepSeek Harness) | DSH Run the workbench. It is responsible for sessions, model connections, credentials, file and command permissions | Install and keep versions consistent |
| **Writer plug-in** | The novel writing workbench body is installed as a plug-in DSH of someone profile | Installation, upgrade |
| **profile** | A plugin assembly, e.g. `writer`. different profile The plug-ins and settings do not affect each other | Give it a name, don’t use it with someone else DSH Duplicate name for purpose |
| **model API** | Your own model service. Chatting is the main purpose, embedding/scene recognition/rearranging are three optional purposes. | Fill in the address, model ID and key, pay for yourself |
| **workspace** | This session deals with the catalog of works. The actual read and write permissions are given by DSH access mode control | Prepare an empty directory and backup it |

A book is a subdirectory under the workspace. The criterion is that it contains `work contract/contract.md`. Multiple books can be placed in the same workspace. one profile Can serve multiple workspaces one after another.

## 1. Installation via plugin management

1. Before upgrading or trying out, back up the original profile Standalone with workspace, or ready to create new profile.
2. from [DSH Official website](https://www.deepseek.com/harness/) Install matching DSH 0.4.0-alpha.2 client.
   When successful, the desktop can be opened.
3. Open sidebar **plug-in → add plugin**.
4. fill in `@netesy/writer@0.0.1`.
5. Check the preview, then install.
6. Follow the page prompts to enable, apply changes, or restart.
   On success, the installed list displays 0.0.1, and can open the study room.

Optional search enhancements, whale girl and full version, see [Installation tutorial](install.md). Choose between full version and single loading port. No need to install plugins in the terminal.

## 2. Open the workspace for the first time

1. Prepare a catalog specifically for your work.
2. Create a new conversation and select **writing mode**, and then select the workspace.
3. Then configure the main model.
   On success, this session uses the workspace you selected.

Works in different workspaces will not be automatically moved elsewhere.

When writing a novel, choose from the custom presets for new conversations **writing mode**. Ordinary conversations do not automatically bring writing skills and novel tools with them. Existing books do not need to be moved: create a new writing mode session, open the original workspace and continue. Old conversations that have already been started cannot be changed to writing mode.

![current Web Workbench: Study, dialogue and the text of "Old Things in Hebu" are displayed side by side](images/beginner/01-workbench.png)

> [!NOTE]
> In the picture is 0.0.1 existing conversational interface.
> 0.0.1 Please select writing mode in the new conversation. The image does not show this new entrance.
> The new blank session has no manuscripts yet. Installation and plug-in management are based on current DSH page shall prevail.

## 3. Configure the main model

When you open it for the first time, the key boot will pop up.

![first run API Key guide](images/beginner/02-api-key.png)

1. If you only use the official DeepSeek Service, paste the key in this popup, then save and continue.
   When successful,DSH Put the key into the credential service. This key does not exist in the work file.
2. If you use self-built, proxy or other vendors, click "Configure later".
3. open **settings → model** Add more. Built-in manufacturer selection **Add provider**. Self-built or agency option **Add custom provider**. For field-by-field filling methods and protocol examples, see [Main model configuration](configuration.md#The main model is filled in step by step).

![settings → model](images/beginner/04-settings-models.png)

The main model is in“settings → model”configuration. Optional uses in“plug-in → Writer Search enhancement”configuration. After configuring the main model, you can start writing.

| Purpose | location | function | Is it necessary to configure it first? |
| --- | --- | --- | --- |
| **Chat (main model)** | settings → model → provider card | Concept, outline, text, and review are all generated by it | Yes |
| **Embed API** | Plugin page → Embed API | Semantic retrieval: turning final slices into quantities | No |
| **scene recognition** | Plugin page → scene recognition | Reuse the chat model and set scene boundaries for chapters | No |
| **Reorder API** | Plugin page → Reorder API | Rearrange candidate fragments during query | No |

1. Use the service provided by the**Exact model identification**. Don't guess based on the example names.
2. fill in API agreement,API address, key, and at least one model ID.
3. point **Create provider**. If you are modifying an existing card, click **save**.
4. Close settings and select your workspace.
5. Select the service and model at the bottom of the input box and send a short message.
   On success, you receive a normal response. Then start building the book.
6. The latter three categories belong to [Enhanced index](enhanced-index.md). You can leave them all blank first. Basic writing doesn't rely on them.

There are other configuration sections above the same page. Commonly used is **General settings** permission mode, language, appearance and font size.

![settings → General settings](images/beginner/03-settings-general.png)

"Permissions" determine how many things a new session can change in the workspace by default. This tutorial uses the default "Modify in Workspace". "Open configuration file" will open this profile configuration file. Please back up before making manual modifications. See Plug-ins and Default Partitions [Interface and button reference](ui-reference.md).

## 4. Open workspace

1. Click above the input box**Select workspace**, then click Add Workspace…”.
2. In the directory window find the 2 directory prepared step by step.
   Windows Usually use the system's native dialog box. The picture below is the in-app alternative selector in the demo environment, the style may be different. When successful, you select the directory and click "Open".

![Select workspace directory](images/beginner/08-workspace-picker.png)

- If the in-app selector shown in the image appears, the pencil button to the right of the breadcrumb allows you to type a path directly. On the left is a list of parents of the current location. On the right are the contents of the current directory.
- if appears Windows System dialog box, use the address bar to locate the directory.
- You can also use "New Folder" in the selection window to create a directory as a workspace on the spot.

After opening, the workbench treats this directory as the working scope of this session. The current directory is displayed at the bottom of the sidebar. You can then switch using the same entrance.

## 5. Build the first book

There is no "New Work" button on the workbench. Book building is done in dialogue.

1. put [Synthetic exercise materials](../../examples/first-book.md) Paste into the input box.
2. Send:

> Prepare "Letter from the Lighthouse" based on these materials. First, sort out the seven elements of the idea and give them to me for confirmation; this is a synthesis exercise, with three chapters in one volume, so finish the first chapter first.

A confirmation point will appear next. Think of them as places that really require your judgment, not cutscenes.

- **Concept confirmation**: Only when the seven elements are in place can the book be created. If the item is missing, the workbench will reject it. This is normal protection.
- **The work sets the tone**: Select the work contract, story skeleton, volume layout and volume planning here.
- **Chapter details**: This confirms scene progression, reader commitment, and end-of-chapter cliffhangers. Enter the text only after confirmation.

When successful, the book appears in the "Study" on the left, and the book title and file tree can be seen. There is only one chat text, but it does not mean that the order has been placed.

![The study file tree of "Old Stories in Hebu": manuscript1Keep, save and generate draft2](images/beginner/09-study-bookshelf.png)

For more detailed prompt words and judgment criteria, see [Book One and Chapter One](first-book.md).

3. Then send:

> Use a step-by-step design process. Write the real content in each part, show it to me first, and then let me confirm it; do not use a placeholder design with only a "Confirmed" label. The name of the recent window entry is consistent with the name of the first chapter.

4. After confirming the outline, send "Write the first chapter according to the confirmed outline, complete the review and necessary revisions, and give it to me for confirmation before finalizing."
5. Read the manuscript for review and check whether the changes meet your intentions.
6. Then continue with the 7 Festival.

> [!NOTE]
> In the historical screenshots that follow, the six final chapters are preset demo data.
> When you first create a book, you don't automatically get these chapters.

## 6. Reading, revising and visualizing manuscripts

1. In the study room, the "final draft" was unfolded step by step. → volume01 → Chapter".
2. Click the file name to open the document on the right.
   When successful, the text of this chapter appears on the right.

![Expand the final table of contents and chapters](images/beginner/10-study-tree.png)

![New editor inline suggestions](images/editor-8.2/suggestion.png)

- After checking the document tag and path, edit directly. The selection floating bar and right-click menu can be rewritten, continued and reviewed. See details [New Editor Tutorial](editor.md).
- The text of the final draft will prompt "Corrections to the final draft will be processed through the Qishu compensation process." When the settings or facts of the finalized content need to be changed, go through the compensation process and leave traces. Don't cover it casually.
- “quote to conversation”Put the original text into the input box. After checking, send it yourself. After adopting the industry advice, you still need to use `Ctrl+S` Save. See the unsaved mark, submitted results and notification results respectively.
- The "Workspace" tab lists workspaces and conversations at the same time, which is suitable for conversations while reading manuscripts.

![Workspace tabs and document panel on the right](images/beginner/12-workspace-tab.png)

"Visualization" is provided with the session view. The work view includes a timeline relationship map and chapter progress, which is used to check chapter advancement and timeline placement. Expand and refresh buttons see [Interface and button reference](ui-reference.md).

## 7. Finalize, restore and export

1. **Finalize**: Read the main text, review the conclusion and prepare the settled facts before approving.
   When successful, the final document and corresponding version will be submitted. When deposit is approved, the ledger or book memory will also change. Just seeing the approve button clicked does not count as success. Also check the tool results.
2. **restore**: Close the session, reopen it, and then send "Continue "Letter from the Lighthouse", check the actual progress of the book warehouse first, and tell me whether the first chapter has been finalized."
   On success, the state is recalibrated from the file rather than restating the old conclusion.
3. **Export**: Request "Prepare the export collection and source list of the finalized content of Volume 1. Please tell me the target directory and conflicts first." Confirm the target before saving.
   On success, the collection only contains finals within the specified range.

## 8. Don’t Confuse These Five Things

| action | actual meaning |
| --- | --- |
| See the text on the interface | Just opened a file view |
| Text is generated in the draft area | It hasn’t been reviewed yet, and it hasn’t been finalized yet. |
| File saved | There is content on the disk which has not yet become a credible and finalized fact |
| Author confirmed | You expressed approval. The corresponding confirmation tool must still be executed successfully. You cannot judge that it has been submitted just by saying "confirm". |
| Git Submitted | Version history is left behind. Neither design submission nor author revision submission equals chapter finalization |

When judging progress, always return to the file:`Finalize/` Directory, ledger and version history. Only model commitments and no file changes are considered incomplete.

## 9. If you’re stuck, look here first.

| phenomenon | Common causes | Process |
| --- | --- | --- |
| `dsh --profile writer --dump-config` Not in `id: webnovel` | The plugin is not installed in this profile, or installed in other profile | Re-execute `dsh plugin --profile writer add ...` |
| The page cannot be opened or prompts to reopen the link | Use it or not take it with you token address, or change the terminal and restart | Re-copy the complete link that started printing at that time |
| Sent a message but no normal reply | The main model is not configured, the model identification is incorrect, and the quota or rate is limited. | to settings → Check the model and try to communicate with a short message |
| Study prompt "Please open the study in the current main session" | This is a new session that has not been started yet | First select the workspace to open, or enter an existing session from the session list |
| The book was rejected | The idea is not confirmed or the elements are incomplete | Complete the seven elements and clearly confirm them |

For more phenomena and treatments, see [Troubleshooting](troubleshooting.md). See backup and uninstall [Backup and uninstall](upgrade-backup.md).For retrieval-related data flows and costs, see [Privacy and fees](privacy.md).
