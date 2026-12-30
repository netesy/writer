# Reference novel analysis

Writer 0.0.1 Can be imported locally TXT, or EPUB 2/3. It analyzes the events, revelations, character knowledge, relationships and rhythm of the original work in batches according to the scope you select, and organizes the mechanisms with evidence. The analysis results and the formal setting of the target work are saved separately.

## Import and start

1. In the dialog of the current work scope, provide the absolute path of the original file and ask the workbench to pre-check it first.
   The file cannot be placed in a managed reference repository. The upper limit of the original file is 64 MiB. If unable to determine TXT encoding, explicitly specified UTF-8,UTF-16,GB18030 or Big5. Don't rely on guesswork to import.
2. Check the chapter table of contents and gaps. Provide the work, author, edition, source of acquisition, permitted uses, and rationale. Separate personal statements from verifiable permissions.
   When successful, preflight and import only process local files and do not send the original text to the model.
3. Select the chapter or range to analyze.
   The workbench displays the actual model services, scope, and batch number. Analysis begins only after you confirm that you allow these original texts to be sent to the service. Service fees and data retention policies are determined by the selected provider.
4. Only the next batch is advanced each time. You can pause and then continue. Verified results will be retained. Failed batches do not count towards coverage.
   Recheck if scope, model services, source files, or processing conditions have changed.
5. Generate reports. Review coverage, observations, explain assumptions, and open questions.
6. View short textual evidence for the mechanism of interest. Then save the new idea to the inspiration pool along with the reference version.

For example, you could start by saying:“Precheck this local EPUB, list readable chapters and gaps, don’t analyze them yet.”After checking, say:“Plan to analyze the first three chapters and tell me which model service I will send to.”

## Read the results and continue

Completion of analysis of some chapters does not mean completion of the entire book. If the table of contents is missing, there are no clear chapter boundaries, non-textual content or gaps in footnotes, you will be prompted separately.EPUB Not processed DRM. Pictures, formulas, etc. that have not yet been interpreted are not considered understood.

Reference libraries are saved within the scope of the work `study room/Reference books/`. Reports and mechanisms can be browsed in the study room. After the mechanism is modified, ideas that reference the old version will be prompted for verification. The saving mechanism does not automatically generate ideas. Saving an idea will not automatically confirm the fact that it is a target book.

1. After an interruption, have the workbench query coverage and batch status.
2. Explicitly restore if necessary.
3. Continue with the original plan.
   If the original file changes, re-preflight and import from the same source. Do not directly change the hidden machine files in the reference library.

> [!NOTE]
> Clear the specified reference library and delete only the corresponding local copy and analysis.
> The original file and saved author ideas are retained. The idea's reference will appear as unavailable. Clearing does not delete data already sent to the model server. Include the study room when backing up. See details [Data flow and privacy](privacy.md) and [Backup and uninstall](upgrade-backup.md).
