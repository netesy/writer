# Interface and button reference

This page explains Writer 0.0.1 / DSH 0.4.0-alpha.2 interface elements. The workbench and editor screenshots use the original example "Old Stories in Hebu", published in 2026-10-06 in 0.0.1 Web Side shot. Other historical demonstration screenshots are used to locate the area, and the buttons are based on the current interface.

The current setup entry is as follows. The top of the study room is **Open plugin settings**, the top of the visualization is **Open view settings**. The top of the index is **Open search settings**. These go to the top of the plugin preferences, view defaults, and search grouping respectively. Search API The configuration is located on the corresponding component on the plug-in page; the model settings page retains the jump.

The plug-in preferences only provide three display switches: visual labels, layout swap buttons, and index guide cards. Turning off the swap button will restore the columns; turning off the guide card will still open the index from the study. The formatting of the main text of the manuscript continues to be controlled by the editor.

## Main interface partition

![The study, conversation and manuscript editing areas in the current workbench](images/beginner/01-workbench.png)

| area | location | function |
| --- | --- | --- |
| Navigation bar | far left | New session, workspace/study switching, session search, setting entrance |
| dialogue area | middle | with Agent session; the input box is at the bottom |
| right panel | Right (opens with session) | Manuscripts, materials, search indexes and other documents and status panels |

The bottom line shows the current session's working directory. The full path is visible on mouseover. The actual scope of access also depends on DSH access mode.

## Left navigation

| element | Purpose | When to use |
| --- | --- | --- |
| **new session** | Open a blank session | When changing tasks or books; old conversations are still in the list |
| **Collapse sidebar** / Expand button | Give up horizontal space for main text | When comparing long articles or looking at visualizations |
| **workspace** label | List workspaces and sessions | Jump between sessions |
| **study room** label | Browse works and share information | Read manuscripts, find files, and check the status of works |
| **Search session…** | Filter conversations by title | Positioning after the number of sessions increases |
| **settings** | Open the settings dialog | Configure models, permissions, appearance, plug-ins, presets |

on the Manuscript document tab and the Manuscript & Materials panel title ● Indicates unsaved edits; do not infer the meaning of other status markers in the conversation list.

## Input boxes and buttons

| element | Purpose | Description |
| --- | --- | --- |
| **Workspace selector** | Select/switch the working directory for this session | You must explicitly select it for the first time. The workbench will not take over any directory by default. |
| **Mode (standard mode, etc.)** | Choose Agent Default | When writing a novel, select "Writing Mode" in Customization in a new conversation; Standard mode maintains the original usage. |
| **+** | Add attachments to current message | Pictures, text, logs |
| **command(/)** | Bring up the command menu | Session control commands |
| **Access mode (modified in workspace)** | Current sandbox permission level | decide Agent How many changes can be made in the workspace; confirm the scope of impact before adjusting the width |
| **Manuscript** | Open the "Manuscripts and Materials" panel on the right | When you need to read the text and have a conversation at the same time |
| **model selector** | Current main model and inference level | Only affects this session; please set → First configure the service in the model |
| **send** | Submit messages (queue or interrupt according to settings when busy) | See "General Settings → Sending behavior during busy times" |

## Manuscripts and materials (right panel)

![New editor menu](images/editor-8.2/menu.png)

| element | Purpose |
| --- | --- |
| Documents tab | One tag per document,● Indicates that there are unsaved changes |
| book title / relative path | Make it clear which file of which book this text belongs to |
| Manuscript version | View draftNFile name and version information in the saved result, check whether to open the current draft |
| Text and selection floating bar | Editable files can be modified directly, and selected areas can initiate rewriting, review and citation. |
| right click menu | Polish, expand, streamline, continue writing, revise as required, format and save |
| Industry advice/comments | Accept or reject after checking; partial review does not mean the review of the entire chapter has been completed |
| "Corrections to the final draft will be processed through the Qishu compensation process." | Factual modifications to the finalized text must go through the compensation process to leave traces |
| **quote to conversation** | Pass the current content as a reference to Agent |
| **Full text count** | The character count of the current editing content, including punctuation and possible candidate facts, is different from the number of English characters in the script text |
| **save** | Ctrl+S Or save through the menu; check the file, submission and notification results respectively, and pay attention to the unsaved prompt when closing. |

The old three-mode has been replaced. For complete operations and instructions on canceling, adopting, and saving, see [New Editor Tutorial](editor.md).

Editable files are suitable for directly correcting typos and minor text revisions;**The text of the final version is read-only, even typos will be processed through the Qishu compensation process.**. If you change settings, facts, or chapter structure, please go back to the conversation and explain it clearly so that the workflow can leave corresponding records.

## study room

![Study: Works and Document Tree](images/beginner/09-study-bookshelf.png)

| element | Purpose |
| --- | --- |
| **Search for a book title or file** | Locate items in the project and file trees |
| **View search index** | Open the Search Index panel (see [Enhanced index](enhanced-index.md)) |
| **Refresh study room** | Rescan workspace; use after modifying files in terminal or external editor |
| **my work** | List of work cards; card subtitles give tips on chapter progress or need to be processed |
| **file tree** | Work Contract/Conception/Outline/World Book/Final Draft/Account Book/Book Memory/Draft Area, expand to files step by step |
| **Share information** | Shared files at the workspace level do not belong to a certain book |
| bottom path | Current workspace root directory |

The "Working" logo on the right side of the draft area indicates that there is still content in the draft area, but it does not mean that the draft has been finalized.

## workspace tabs

![Workspace tabs and document panel on the right](images/beginner/12-workspace-tab.png)

Lists workspaces and the sessions below them, used to switch between workspaces and return to old sessions. It can coexist with the study: you can read conversations on the left and manuscripts on the right.

## Visualization

0.0.1 The "visualization" is divided into**relationship**and**Progress**Two pages.

- **relationship**: Find a name, alias or path from the people index. After selecting the person, view the related parties, and then open the evidence one by one.
- **Progress**: View current activities and actual finalization status. The complete writing process can be expanded, and the chapter list supports searching by volume, status, and chapter name.

Older relationships are folded into clusters according to the labels in the bookstore. Click on a cluster to expand members and relationships.
in“Reading range”Select a grouping field, such as faction or house; the field name remains as is.
The default fold exceeds180If there is no new evidence in the chapter, the number of chapters can be adjusted.
Relationships whose time is unknown are listed separately. Collapse does not mean the character exits or the relationship expires.

Canvas edge display“recent records”. Relationship details list label and qualification changes by chapter.
Testimonials, denials and speculations remain marked; click on the change points to find the corresponding original evidence.
The evidence will be screened first when cutting chapters, and early chapters will not show relationships that were filed later.
Characters, related parties, clusters and evidence are divided into separate pages, and the canvas only shows partial content.

Solid lines indicate explicit relationships, dotted lines indicate extracted evidence, and arrows indicate citations.
Scroll wheel to zoom, drag to move the canvas or node,“View full image”Return to position.
Full screen including canvas and details is also available“Select map record”Menu operations.
Clicking on the original text will verify the file and location; unsaved edits will be retained.

The top of the panel can**Choose a visualization**,**Refresh project view**. Ordinary browsing is for reading only and the manuscript will not be rewritten.
“management”You can preview the source and the quantity to be processed, and then enable precipitation extraction.
After being enabled for the first time, it will automatically incrementally update and generate model usage, and can be paused at any time.
The extracted model is configured independently, and saving the model settings will not automatically enable the work.
The output length is inherited DSH In the model settings, the plug-in does not set an additional quota limit.
APICompleted results will be retained if an error or timeout occurs, and failed items can be retried.
The extraction results are auxiliary evidence and do not represent the author's confirmation, nor do they reflect the world book or account book.

Process nodes are displayed based on tool records and will not automatically execute the next step.“Operation completed”It only indicates the completion of one call, not the completion of the entire chapter; it is displayed when the general operation cannot determine the process.“Processing”. A prompt will be displayed after the connection is lost. Restore the connection and check the status again.

“Author's verdict”Mark the actual answer to be answered, and the archive operation after the answer is displayed in“Finalized and archived”;“This chapter is completed”The finalized markup comes from the chapter data. After selecting a certain chapter, the current actions, nodes and historical records will only display this chapter.

## Search index (right panel)

![Search index panel](images/beginner/13-index-panel.png)

Lists indexing progress, pause/retry, and error messages for the current book. For itemized instructions, see [Enhanced Index Operation Guide](enhanced-index.md).

## settings

![settings → General settings](images/beginner/03-settings-general.png)

| Partition | content | Description |
| --- | --- | --- |
| **General settings** | Permissions, language, appearance, font size, conversation display, busy sending behavior | Only change the new session defaults or display preferences, not the work files |
| **model** | Main chat provider card, search configuration jump | see [Minimum available configuration](configuration.md) with [Enhanced index](enhanced-index.md) |
| **plug-in** | Plug-in configuration/plug-in list | View the installed plug-ins and their tunable items for this deployment |
| **Agent Default** | Built-in standard/PTC/ Minimalist / Creative mode; after installing this plug-in, there is also a "writing mode" in the customization area | Select writing mode for new conversations. A started conversation cannot be changed to the default.  |

![settings → plug-in](images/beginner/14-settings-plugins.png)

![settings → Agent Default](images/beginner/15-settings-presets.png)

"Open configuration file" directly opens the profile Configuration file; back it up before manual editing, and restart the workbench after modification to confirm the loading is successful.

## Status and Logo Quick Check

| show | meaning |
| --- | --- |
| on the tab page ● | There are unsaved edits |
| File tree "Working" | There is still content in progress in the draft area |
| Work card subtitle | The progress of the current volume or prompts that need to be checked (for example, there are no accessible entries in the recent window) |
| Retrieve index status row | see [Enhanced index](enhanced-index.md) state table |
| Enter the model name on the right side of the input box | Main model and inference level used in this session |
