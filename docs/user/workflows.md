# Daily writing and recovery

Writer 0.0.1 Supporting DSH 0.4.0-alpha.2. Operation see [New Editor Tutorial](editor.md). file card see [Score cards and exporting finished products](result-cards.md). For reference, see [Reference novel analysis](reference-analysis.md). See diagrams and process status [Interface reference](ui-reference.md).

Create a new conversation and select **writing mode**, and then open the original workspace to continue. Normal conversations can still be edited manually;AI Writing and editing collaboration requires writing mode, and old conversations will not switch automatically.

## Continue chapter

1. State the title and scope of the book. For example“Continuing with chapter 1 of this book2Chapter, check the progress first”.
2. Send to workbench.
   When successful, the workbench reads the actual book stack and then decides whether to prepare an outline, write the manuscript, review it, or finalize it.

When changing sessions, there is no need to manually rebuild a current chapter status table.

## Word count feedback while drafting

writing Agent Use native `write/edit` After you save your draft, you'll receive a check of the actual word count and contract length. It can save a temporary draft at a natural plot node and continue after checking the accumulated word count; it is not forced to write according to a fixed paragraph budget.

Temporary name of manuscript `manuscriptN.Under drafting.txt`, not included in the official draft or the draft to be reviewed. After writing the complete chapter, you must still submit it with metadata `manuscriptN.md`. The temporary content is retained during interruption and can be continued after recovery.

When the complete draft crosses the boundary, the drafting process will undergo at most one round of length adjustment and a new draft will be saved. If the boundary is still exceeded or the word count has not been verified, hand it over truthfully and the reviewer will continue to independently recalculate. This rule does not prohibit authors from later requesting new revisions.

The first full draft also targeted the agreed scope and was neither too short nor too long to meet the requirements. When receiving a manuscript, the main controller will independently read the delivery document to verify the word count, and not only relay the report from the writing agent; it will be re-verified after subsequent changes.

The statistics are only valid for the listed saved snapshots and do not mean that the quality of the entire chapter has passed. If there is no confirmed length agreement, the scope will not be made up temporarily.Shell Saving does not trigger this receipt; tools that only return partial text cannot verify the full text.

## Author Preferences and Book Decisions

Long-term preferences across works are saved in the author scope, and decisions about individual books are saved in the book scope. It can be said clearly“Just record it in this book”or“This is a cross-book preference”. Saving results will show actual attribution.

The same content will not be added repeatedly. To change the existing conclusion, read the old entry first and then update it explicitly; recheck the old entry if it has changed. Temporary discussions, process logs, and plot retellings are not saved long-term by default. Old memories are retained and are not automatically relocated or deleted.

## Modify design or text

Saving the file, committing the version, and the workbench understanding the changes are three different things.

1. Save drafts, plans or world books in the study editor.
2. Let the workbench check the impact.
   If a version conflict is reported when saving, reread the current file first to avoid overwriting updates.

After opening the study in the current main session and saving it, check the save result:

- File saved: The disk has been updated.
- Version submitted: Already left Git record.
- Sent to Master: The notification has been delivered. It also depends on the subsequent reading and verification results of the main control.

If there are only punctuation or partial wording changes, you can end it directly after checking. If you change facts, character goals, or writing constraints, describe what is affected and what remains to be determined by you. The workbench will not automatically rewrite downstream as a result, nor will it advance to the next chapter.

If the file is modified in an external editor or terminal, the modification will not be notified of saving by the study room.

1. Return to the dialogue corresponding to the work.
2. You can directly say:

> I just revised the work contract of "Book Title" and changed the protagonist's goal from revenge to finding the truth. Please read the current document, check the impact of the outline, world book and finalized chapters, and list the areas that need adjustment. Do not revise the draft yet.

No special hide command is required.“Refresh study room”Table of contents and opened text will be synchronized. When there are unsaved edits, it preserves the text and prompts for comparison. It does not replace this verification request above.

After the main control is busy or interrupted, you can also explain the file and the purpose of the change, and ask it to recheck from the current file. Don't save the same thing over and over just to wake it up.

When modifying unfinalized content, you can return to the relevant process. For settings changes that have been finalized, the impact must be checked and the compensation or revision process must be followed. Do not directly change confirmed design documents, and do not handwrite ledgers to bypass inspections.

## Audit failure or model outage

1. First look at where the failure comes from: text problems, insufficient materials, configuration or network, or your opinion.
2. Replenish materials, or repair services.
3. Continue with the corresponding steps.
   On success, you can see the actual audit record or submission results.

A sentence output by the model“Complete”, is not a substitute for auditing records or submitting results.

## pause

1. A clear request to suspend the current chapter.
   On success, the current chapter stops writing.
2. Next time you start, check your documents and Git status.
   Completed parts can continue to be used. Cancellation or failure is not an approval of subsequent writes.

During the pause, do not manually modify the same chapter file elsewhere.

## end of volume

1. First check the plan chapters, final draft and unrecovered items.
2. Prepare volume summary candidates.
3. Check and then confirm.
   On success, the volume summary is consistent with the verified final draft.

Exhausting the window does not mean the entire volume is completed. If it cannot be determined, it should be displayed as unknown or pending verification. Before starting the next roll, verify previous roll deposition and current roll planning.

## Export

1. Specify the book, volume, or chapter range, and a new target directory.
2. Check for conflicts before writing a final collection and source list.
3. Read the actual file. After passing the verification, the finished card will be delivered.
   If the card is not available, give the path explicitly. Do not rewrite disks.

Exporting will not mix drafts into the final version. Typesetting and publishing on the Platform remains under your own control. The workbench will not submit articles to the novel platform on your behalf.
