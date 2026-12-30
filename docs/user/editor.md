# New editor: revise, comment, adopt and save

Applicable to Writer **0.0.1** and DSH **0.4.0-alpha.2**. Screenshot taken from 2026-10-06 in 0.0.1 of Web Shoot from the end to show the existing editor operations. The example is an original short story["Old Stories in Hebu"](../maintenance/examples/Old events in Hebu.md), rewriting suggestions and review comments come from DeepSeek official API actual call.

> [!IMPORTANT]
> AI Revision and review needs“writing mode”.
> Create a new writing mode conversation and open the original workspace. Normal conversations can still be edited manually and saved, but they do not receive writing notifications.

## 1. Open the correct file

1. Back to the book writing mode conversation.
2. in“study room”Expand the directory level by level.
3. Click on Draft, Contract or Profile.
   On success, the document enters DSH tab page. Check the file name and path first. Pay special attention to `manuscript1.md`,`manuscript2.md` This type of version.

Once the editable file is opened, you can modify it in the text.0.0.1 Already replaced the old tutorial“read / Edit / Change”Three modes.Markdown Title and other formats can be previewed in place.frontmatter Metadata is maintained by the saver.

Finalized, frozen content, or other protected files will display a read-only reason. They can read, copy, quote and initiate reviews. Protection cannot be bypassed by typesetting, pasting or rewriting. Final revisions will still follow the original correction process.

### View file headers and code blocks

from“study room”or“workspace file”open Markdown For book manuscripts, only the main text is edited by default.

1. Click the document bar to display **edit mode** button, in **Open method** Menu selection **Markdown**.
2. in DSH View saved files in native preview. valid YAML The file header appears as a field list. Code blocks can be copied individually.
3. switch back **edit mode** Continue editing.

If you want to see the complete source code, select **code**.**plain text** Display the file header and body without format rendering.

Previews are read-only and will not be automatically saved or sent to the master. Unsaved changes remain in the editor. To see these changes in preview, first switch back to **edit mode** and save.DSH Provides menu by extension. Outside the study Markdown Files can also be seen **edit mode**, the native preview is still used by default. The study will not write to these files.

## 2. Selection and right-click menu

![Select the editor menu that opens after the opening of "Old Stories in Hebu"](images/editor-8.2/menu.png)

1. Select text.
   On success, a floating action bar appears.
2. Right click, or click“More”, to open the full menu.

The top of the menu indicates the current selection or paragraph range and displays the full text count. Move your mouse over a button to see its name and shortcut keys.

| Operation | Purpose |
| --- | --- |
| polish | Preserve events and characters’ positions, and adjust expressions |
| Expand | Supplement the description or expansion of the selected part; content boundaries should be clear |
| Streamline | Compressed repeated expressions, the results need to be checked |
| Continue from here | Propose successor candidates at the current insertion position |
| Change as per my request… | State specific requirements, e.g.“Keep the dialogue and only compress repeated psychological explanations” |
| review | Comment on the original text, keeping the text unchanged first |
| quote to conversation | Put the original text and source into the input box, check it and send it by yourself |

0.0.1 in,“quote to conversation”The original text label will be inserted at the end of the last selection in the input box, showing the file name and the number of quoted words. Click on the label to open the original file. Existing input, native chat quotes, and file tags are retained; you still need to click Send. Tags save the original text when quoted, and unsaved edits are clearly marked. Draft resume subject to DSH Due to the local storage capacity limit, important text should still be saved first.

![0.0.1Two consecutive quotations from the original text inserted in](images/ui-conversation/quote-two-light.png)

This figure uses synthetic works to verify citation operations, without invoking external writing models.

When there is a selection, the operation acts on the selection. When there is no selection, the menu will indicate“current paragraph”. The request is sent to the current master and the configured model is used, which may incur charges. Partial edit requests do not authorize automatic advancement to the next chapter, nor do they rewrite additional chapters.

## 3. Submit request and cancel pending

1. After selecting the text, press `Ctrl+K`, or select“Change as per my request…”.
2. Enter the requirements and press Enter or send button.
   Continuation writing can also be initiated from the star-shaped entrance near the cursor and indicates the direction of the following text.

After sending, the waiting or processing status is displayed near the original text. When the master is busy, requests may be queued first.

> [!CAUTION]
> When there is already a request for the same range, do not submit it again.
> point“Cancel this request”, change the requirements and try again. After cancellation, late results will no longer be accepted suggestions for this request. Canceling this time does not mean interrupting all the work of the main control. To stop an entire conversation task, still use DSH stop operation.

## 4. Check industry recommendations before deciding whether to adopt them

![DeepSeek The psychological explanation is compressed as required, and the original text and rewriting candidates are displayed side by side.](images/editor-8.2/suggestion.png)

The results are shown near the original text. you can**Accept, reject, change version, view in conversation**. When focusing on the current suggestion,`Tab` adopted,`Esc` reject,`Alt+]` / `Alt+[` Toggle adjacent suggestions.

Check the facts in the proposal first. The model in the picture changes the position of the shoe sewing machine from“By the window”written as“corner”. This operation must be manually changed back after adoption.“By the window”, and then save as `manuscript2.md`. The suggestion is displayed successfully, which does not mean that all the contents are correct.

Continuations are first displayed in gray. During the waiting period, if you change the relevant original text, the editor will ask you to check the block differences again, or invalidate the continuation that has lost its valid position. Compare first, then decide. This will protect your own new text.

> [!IMPORTANT]
> Adopting only modifies the edit buffer and requires saving.
> `Ctrl+Z` Adoption can be revoked and restored by redoing it. Ultimately, the saved content shall prevail. close entire DSH Unfinished editor requests will be lost. After restarting, restart if necessary.

## 5. Read review comments

![DeepSeek The actual review comments are located in the original text, and the author can choose to modify or discuss](images/editor-8.2/comment.png)

1. Click the comment mark next to the original article to expand your comments.
2. You can request modifications according to comments, you can also bring the original text and comments to the conversation for discussion, or you can close comments.
   Read-only files do not provide direct modification access.

Reviewing in the partial editor does not mean that the review of the entire chapter has been completed. When moving forward with finalizing the manuscript, the original process of chapter review, discovery handling, and author confirmation must still be implemented.

## 6. Saving and checking results

1. Use `Ctrl+S` or menu“save”.
   “Mark unsaved changes”Shows modifications relative to the current baseline. An unsaved mark on a label indicates that the content has not yet been shipped.

- **File saved**: The disk has been updated. Saving a draft may result in the next version. Check updated labels and paths.
- **Alternative manuscripts and submission for review**: A normal save will not clear the fidelity risk. The save prompt will indicate which manuscript is still available for review and submission, or if there are currently no manuscripts awaiting review. To use this draft alternative instead, select“Save and submit for review…”, confirm after checking the risks. The original manuscript awaiting review will be downgraded to a draft. When there is a higher version of the same chapter, the submit for review button of the old alternative draft will be disabled and the reason will be explained. Drafts currently awaiting review can still be modified and saved normally.
- **Filed**: After the chapter is finalized, the source manuscript, other archived manuscripts, material package, review record and finalization preparation package are read-only. Corrections to the detailed outline can still generate a new version of the detailed outline without changing the final text. If you want to correct the finalized text, please go to Chishu to compensate and do not re-sign the original file.
- **Version has been submitted/no need to submit**:Git Recording is complete or does not require submission. On failure, use the save prompt“Retry submission”.
- **handed over to the master**: Save notification has been delivered. It also depends on subsequent verification by the master controller. It cannot be directly understood to mean that the review is completed.

> [!NOTE]
> If submission or notification fails, the saved text will not be automatically withdrawn.
> Follow the prompts and retry the corresponding steps. Don't save the same content over and over again.

After normal saving, check the differences. If a change of setting, fact, or structure is involved, the master explains the matters affecting and awaiting decision.

When closing the document, pay attention to the unsaved prompt. Save first, or cancel to close. Don't expect to be able to retrieve the content after closing it. Temporarily closing the sidebar is not the same operation as actually closing the document.

## 7. External modifications and conflicts

If the file on disk has been modified elsewhere, the editor will retain your unsaved text and prompt for comparison.

1. Check both contents.
2. Reload by interface selection, or keep your edits.
   When you preserve your edits, the new on-disk version becomes the saved baseline. This does not mean that the automatic merge has been completed.

If an updated version of the old manuscript has appeared, open the new manuscript for verification first. Don't branch from old files over and over again. See more instructions [Daily writing and recovery](workflows.md).

## 8. Find, outline and format

| Shortcut keys/menu | Function |
| --- | --- |
| `Ctrl+F` | Find and replace; read-only files cannot be replaced |
| `Ctrl+Shift+O` | title outline |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` / `Ctrl+0` | Chapter title, section title, third-level heading, text |
| `Ctrl+B` / `Ctrl+I` | Bold/Italic emphasis on selected areas |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo/Redo |
| Right click → Typesetting | Preferences such as font, font size, line spacing, column width, first line indent, etc. |

in paragraph format“scene separation”A delimiter mark is inserted. Typographic preferences primarily affect display. Text formatting such as titles and emphasis will change the file and needs to be saved. When the layout allows, the dialogue and manuscript positions can be interchanged. When collapsed or full screen, use DSH The layout shall prevail.

## 9. The number of full text and the number of English characters in the main text

in the menu“Full text”Count non-whitespace readable characters in the current editing content. it will remove parts Markdown mark.**It contains punctuation and may also contain candidate fact segments, as well as unsaved modifications.**

Formal review use script `Text statistics.Number of English characters`. It reads the current manuscript on disk, including chapter titles, excluding frontmatter, candidate facts, punctuation, whitespace and English letters.`Number of characters` and `Number of non-whitespace characters` There are two other numbers indicating the caliber. The two numbers do not have to be equal. Don't use the editor's full text number to judge the range of English characters in the contract.

Confirm the chapter length in the work contract before enabling scope checking. Out of bounds is an existing text specification discovery item. May be modified or retained by the author. There are no new approval steps.
