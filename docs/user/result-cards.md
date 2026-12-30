# Score card and export finished product (DSH 0.2)

This page applies to **Writer 0.0.1** and **DSH 0.4.0-alpha.2**. See below for the file card and exported finished product. Inline suggestions, comments, adoption, and saving of the new editor can be found in [Editor tutorial](editor.md).

## 0.0.1 result card

The scorecard first displays the status point, the tool name, and a one-line summary.

![0.0.1Successful, Pending, and Failed result cards](images/ui-conversation/cards-light.png)

1. Click on the title to expand the full summary and results fields.
2. Choose“Original text”, to view the parameters and complete tool results.
3. Click the file name in the results to open the file in the native preview bar.

“View call trace”Used to view the execution process. The file entry points to the current file; after the file is moved or deleted, the path needs to be checked.

The save notification first displays which book and file have been saved, and asks the master to check the modification. Saving numbers, versions, hashes and diffs are still left to the master. Expand to view the original text and click“Open saved file”.“Submit for retry”Indicates that the text has been saved, but the version submission has not yet been completed.

![The save notification displays the file name and main control to-be-checked items](images/ui-conversation/notice-final-light.png)

![Open the corresponding work contract from the progress card](images/ui-conversation/result-file-light.png)

0.0.1 The search configuration has been moved to the plug-in page, see the entrance [Plugin preferences](configuration.md). The screenshots of the model page below are from historical versions and are only for identifying the form content; the current entry is subject to the text description.

## Read operation results

The novel tool in the dialogue displays the English name.

1. Click on the title to expand the results.
2. Open again“Original parameters and results”, view the full record.

if DSH The working process has been collapsed and expanded first“time…”and“Tool called”. The finished product is stuck below the reply. You don't need to expand the tool process to see it.

![Real result cards for successful, pending and failed](images/dsh02-result-cards-dark.png)

| Status | Meaning and next steps |
| --- | --- |
| In preparation / In progress | Parameters are still being generated, or the tool has not returned yet. This does not mean the file has been saved |
| Operation successful | This time the tool returned successfully. It does not mean that the entire chapter process has been completed. |
| Pending items | The tool has returned, but there are pending write-back modules, review issues, design content issues, or planning backlog items. Expand to see specific results |
| No change | There are no new changes in this design submission. No need to call repeatedly to resubmit |
| Not completed / Execution exception | Read the reason for the failure. The file may have been partially downloaded. Verify first before deciding whether to try again |
| Interrupted | Check existing documents and records before proceeding. Don’t think of cancellation as automatic rollback |
| To be verified | The resulting structure cannot be reliably identified. Keep the original information. Don’t automatically judge success |

Read the card“Module writeback”and“review”Displayed separately. All modules have been written back, which does not mean that the problem has been solved. When there are items to be processed, the corresponding checks still need to be completed. The progress card comes from the query results. History cards will not automatically change to the current book stack state. When the latest status is needed, query again.

The study editor's save feedback still has its own meaning.“File saved”“Version has been submitted”“handed over to the master”Represents different steps. The verification is only completed after the master actually reads and reports it.

0.0.1 Also available in the Search & Index results card **Open search settings**. When the embedded service is not configured, the button directly enters the embedded component configuration; when other attention states or details are expanded, the button enters the retrieval group of plug-in preferences. Clicking only opens settings and does not automatically enable services or re-execute tools.

The book warehouse maintenance card reports check results and historical draft-retention confirmation. The history card records the results at that time and cannot be used as approval for a new operation. For details, see [Troubleshooting](troubleshooting.md).

## Export and open finished product

1. Specify the work, volume, or chapter range, and a new target table of contents.
   The export always contains the final collection and source list.
2. Confirm the file name, scope and placement.
   The workbench uses native file tools to write to disk.
3. The workbench rereads the two actual files and checks the hashes.
   When successful, use DSH The finished card is delivered.
4. Click on the file card and use DSH Provided open method to view the current file.
   The source list records the chapter path, version, and hash for later review.

> [!NOTE]
> If a file with the same name already exists in the target directory, it will not be overwritten. Please select another directory.
> When verification fails, it will not be delivered as a successful finished product. The file has been generated and verified successfully, but when the card creation fails, the path will be clearly given. No need to export again just to make up a card.

The card records the file location, not a copy of the historical content. Moving, deleting or modifying the source file will affect content opened in the future. To preserve an export, preserve the entire collection and list.

![Delivery card for finalized collection and source list](images/dsh02-deliverable-cards.png)

![The text displayed in the native sidebar after clicking on the collection](images/dsh02-export-body.png)

## new version DSH entrance

Embedding, scene recognition and reordering are located in **plug-in → Writer Search enhancement** in the configuration of each component. The main chat model is in **settings → model**;The search entry of this page provides jump.

![Historical screenshots: Three search forms on the old model page. Currently, please enter from the plug-in page.](images/dsh02-model-settings.png)

- left side“plug-in”Manage installed bundles. After the installation is complete, check the enabled status. Successful installation does not mean that the module has been loaded.
- The retrieved embeddings, scenes, and rearrangement configurations remain independent of each other. Keep the draft on failure and follow the prompts to handle configuration conflicts.
- “Automate tasks”It is an official optional plug-in. Turn it on when you need to be reminded. Closing it will not delete the saved tasks. It is not a license for automatic finalization or automatic continuation.
- Windows file positioning, floating panels, and Office/PDF text selection, consisting of DSH provided. The editorial preservation and version protection of the novel are still handled by the study room.

When the configuration fails to be saved, the expanded state and draft will be retained. First check the address, model and required fields.If there are concurrent modifications, load the latest configuration and try again. The picture below is the feedback when the rearrangement interface is deliberately missing in the isolation environment. It was not enabled at that time and no external requests were sent.

![Keep modifications if configuration is not saved](images/dsh02-config-not-saved.png)

## Unified file tags and automatic refresh

Study directory and book manuscript links in the conversation, enter DSH native file tags. File icons, tab bars, columns and opening methods are provided by DSH provided. Manuscripts and shared materials within the study room use a new direct editing interface that supports selection rewriting, inline suggestions, annotations, saving and citing. Common files outside the scope of the study, presentation export collections and PDF, continue to use native preview. in **Open method** Select **Markdown**, view saved files. switch back **edit mode** Continue editing. Tags are reused when the same file is opened repeatedly. When the draft is saved and a new version is generated, the current tags are followed to the new draft.

![Inline suggestions in the new manuscript editor](images/editor-8.2/suggestion.png)

For specific operations on the new interface, see [Editor tutorial](editor.md).

Directories monitor the current working scope and expanded directories. After adding or deleting files, the directory is automatically updated. Re-expanding the directory also reads the latest list. When external changes occur to the text being opened:

- No unsaved changes: Automatically update the text.
- There are unsaved changes: keep your text and prompt“Disk contents have changed”. After comparison, you can load the disk version, or keep your edits.
- Save in progress, or result not yet confirmed: buffer not overwritten. Complete the original save first, or retry the original save.

“Refresh study room”Now reread both the table of contents and the opened text, retaining the protection above. Rereading native file tags also updates the manuscript. When directory monitoring is unavailable, you will be prompted to refresh it manually.

Closing the native tab will retain the editing buffer in the current session. Open the file again to continue. Unsaved changes are shown with dots. You will still be reminded when exiting the page. Buffering does not mean it has been saved to disk. It cannot be relied upon to preserve content across app restarts.

> [!NOTE]
> External changes only update the interface and do not send notifications to the main control.
> Whether to add this capability has not yet been decided. After actively saving in the study, existing notifications remain unchanged.

## Installation

0.0.1 supports DSH 0.4.0-alpha.2. Install the matching plugin version, then verify the study, editor, and file cards on a copy of the work.
