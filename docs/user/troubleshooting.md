# Troubleshooting

Record the exact package first,DSH,Node,OS version, and the final steps to success. Only necessary fragments are kept in public logs. remove token,API key, user directory and work text.

| phenomenon | Inspection and processing |
| --- | --- |
| The file header of the manuscript is missing, and there is no copy button for the code block. | The editor displays text by default. in **Open method** Select **Markdown**, view saved Markdown. switch back **edit mode** Continue editing |
| Start reporting vacancies `dsh-tool-executor-native`, or write a report `reading 'get'` | updated to DSH 0.4.0-alpha.2 with 0.0.1 and restart. See the correspondence table earlier |
| CLI Start or install Node.js The version does not meet the requirements | Need Node.js `^24.22.3 \|\| >=26.13.1`. Desktop comes with runtime |
| Scripts such as deterministic checks cannot be found `@deepseek-ai/dsh-llm` | 0.0.1 Script packaging issues, updated to 0.0.1 and restart. Don't ask profile Manual reinstallation DSH Framework package; still fails with full error and installed version |
| The last row or button of the workspace is cut off and cannot be scrolled after switching back to the study. | Install 0.0.1, which fixes the DSH sidebar binding and height, then restart |
| The word count for review is different from the full text count for the editor | The editor contains punctuation and may also contain candidate facts and unsaved content. Formal review of current draft of script `Text statistics.Number of English characters` To prevail, see [Counting caliber](editor.md#9-The number of full text and the number of English characters in the main text) |
| Length verification display “Not configured” | Retain the original contract contents and add and confirm “Chapter length” with the author. |
| Editor AI Operation tips require writing mode | Create a new conversation and select“writing mode”, open the original workspace and try again; manual editing is still available. |
| The World Book has confirmed entries but insufficient modules | Reconfirm the corresponding entries after native reading to complete the statement. Still must have actual body text and minimal module content |
| Editor suggestions have not appeared for a long time, or repeated submissions have been rejected. | Check the current main session and request status. If necessary, cancel this request, adjust the requirements and try again. Restarting will lose unfinished requests. For details, see [Editor tutorial](editor.md) |
| send“hello”Also reported `Invalid schema for function 'novel_reference_analyze'` | Check the installed plugin version and restart with matching packages. |
| `invalid skill name "Workbench master control"` | The English title is treated as the loading name. The actual call is `skill({"name":"novel-director"})`.0.0.1 Corrected tips and skill routing tables |
| not found dsh/pnpm | Open a new terminal. Check Node/npm Is the global installation directory of PATH Here, check again `dsh --version` |
| Install plug-in report `ERR_PNPM_ADDING_TO_ROOT` | current DSH 0.4.0-alpha.2 Need pnpm 11.28.5. Check `pnpm --version` Reinstall after |
| No after startup Web Page | Confirm customization profile from `--from-default-profile web`. Basics profile will not automatically become Web |
| Installation tgz Report path is split | Put the file into a directory with write permission and no spaces in the path. Just adding quotation marks in the outer layer may still not solve the current problem. DSH forwarding restrictions |
| Appears during installation missing peer Tips | DSH Provide these components. If the module is missing during actual startup, follow the version repair steps below to check. DSH and plug-in combination |
| Settings disappear, the API does not exist, or the session format is wrong | Check the exact DSH version and plugin source. Do not delete data to test. |
| Page connection refused | Use the full link given by the currently launched process. Verify that the port and process are still there. Do not reuse expired token |
| Port is occupied | Change to a free port. Confirm that the same one is not started repeatedly profile |
| Tool or skill appears twice | same one profile Here, only one main package and full version can be left. Stop the instance, uninstall the redundant one, and restart |
| Model certification, quota or current limit failure | in DSH Check the service, model and credentials in settings. Send a short message first. Don’t rerun expensive chapters over and over again |
| Vector dimensions do not match | Check the output dimensions of the actual model and the advanced settings“Send dimension parameters to API”. After the configuration is changed, rebuild the corresponding index |
| Retrieval rollback or scene recognition failure | View the status of optional services. Basic searches may still be available. Rolling back does not mean that service enhancement is successful |
| Edit Save Conflict | Reread the current file and version, check changes elsewhere, and save. Do not force coverage |
| Progress and chat impressions are different | Have the workbench recheck the actual book stack. The text written by the model is not evidence of finalization or submission. |

> [!WARNING]
> When the content is damaged, first make a complete backup of the site.
> Do not manually delete or rewrite files in the library, try“Clear recovery”. Submit Bug Just attach a minimal synthetic reproduction, the exact error, and the relevant filename.

## The bookstore cannot be written to

The workbench will be locked before writing to the book warehouse, and the last interrupted batch will be restored first. The following three situations will cause writing to fail.

| Report an error or diagnose | Reason | Process |
| --- | --- | --- |
| `Bookstore write locked` | Another write operation is in progress | Wait a few seconds and try again. When still fails, close other writing windows |
| `Book warehouse lock acquisition has been interrupted` | The last write exited abnormally when locking, or the lock ownership cannot be confirmed temporarily. | Wait first 30 Seconds and try again. If it still fails, please check the ownership and confirm that there are no other writing windows before cleaning up. `.webnovel/acquire.lock` |
| `Transaction recovery conflict` or `Isolated conflicting transactions` | The interrupted batch conflicts with your subsequent modifications | Follow the steps below to handle quarantine |

The workbench automatically reclaims the lock confirming that the process has exited. The heartbeat timeout does not mean that the process has exited, and the writing right will not be preempted based on the timeout alone.

`.webnovel/writer.lock` Is the lock directory with process identity files. If the attribution is unclear, the scene will be retained and the author will be asked to check first. Do not remove locks from active processes.

`novel_get_story_status` of `Shucang Diagnosis` Fields list residual locks and isolated transactions. It is not a complete bookstore format check.

The following two inspection entrances are from 0.0.1 Provided starting from0.0.1 Continue to use it.

When you need to check the format, let the workbench call `novel_check_book`. It only reports problems and inspection scope, and does not repair files, clear locks, restore transactions, or convert books. Do not treat the result as a pass when it returns unchecked, partially failed, or unverifiable.

Do not delete old manuscripts to bypass chapter opening checks. The historical draft of the concluded chapters can be kept in the archives. When explicitly starting a new chapter, the workbench uses `novel_begin_chapter` Replace the original status query. It checks book-level boundaries first, then checks the book bin, without creating chapters. When a truly unfinished manuscript, not submitted for filing, or insufficient evidence is discovered, it will be restored or manually checked first, and the full warehouse inspection will not be continued.

Ordinary queries, same chapter recovery and revision are still available. `novel_get_story_status`, without additional full warehouse inspection.

> [!WARNING]
> Don't delete it directly `.webnovel/quarantine/` directory under. Check the backup inside first. The backup is the original text before the interruption.

Handle isolated transactions:

1. open `Shucang Diagnosis` directory given in, e.g. `.webnovel/quarantine/<No.>`.
2. open `quarantine.json`, view `targets` and `reason`.
3. control `transaction/backups/` The backup and current files in the file determine which one to keep. Backups of the old quarantine directory are still there `backups/`.
4. When recovery is needed, copy the backup content back to the target file.
5. Delete this quarantine directory.
   On success, the files involved can be rewritten.

When a quarantine record is corrupted, the workbench attempts to identify the target from the original transaction list. If it is still unrecognizable, all writing will be suspended and the author will be asked to check the site first.

## DSH How to fix the wrong version

1. Confirm the target version. Writer 0.0.1 and the search enhancement 0.0.1 support **0.4.0-alpha.2**.
   When the host version does not match, settings, tools, and session interfaces are affected.

2. Stop running DSH Example.
3. Follow [Backup](upgrade-backup.md#Backup) to save the workspace and DSH home.
   You must restart after changing versions.Processes that are already running will not be automatically replaced with the new version.
4. in PowerShell Check the actual command and version here:

   ```powershell
   dsh --version
   pnpm --version
   Get-Command dsh -All | Select-Object CommandType, Source
   npm prefix --global
   ```

5. If the current npm Global installation, precise reinstallation of selected combinations. The following commands correspond to **0.0.1** with **0.4.0-alpha.2**:

   ```powershell
   npm install --global pnpm@11.28.5 @deepseek-ai/dsh@0.4.0-alpha.2
   ```

   If using the published preview.6, change the end to `@deepseek-ai/dsh@0.1.5-rc.2`, and use the corresponding published plug-in. Don't compare it with 0.0.1 / Search enhancement 0.0.1 Mixed. Other installation channels use their own version management methods.

6. Close the terminal, reopen it, and then execute `dsh --version`.
   If the old version still shows up, it's usually PATH There's another one in there DSH, or PowerShell There is an alias or function with the same name.
7. Use the above `Get-Command dsh -All` Find the path that hits first, and npm Global catalog comparison.
8. Switch to the correct installation directory, or remove redundant installations through the original installation channel.
   Don't delete profile, conversation or book warehouse to repair PATH.
9. Confirm that the plug-in package comes from the same verified set.
10. execute `dsh --profile writer --dump-config`, and then restart.
    Start by using a temporary workspace to check out your study, set up cards, and skills. If the configuration can be output, it only means that this set of configurations can be read. It is not a substitute for actual startup checks.

> [!WARNING]
> has been updated DSH The written session should not be directly handed over to the old version for reading.
> 0.1.7 Use v4 Session format. Downgrading the installer will not change the logs back v3. Keep the current scene. When you need to roll back, use the full backup before the upgrade and the version that matches the backup. Verify on the copy first, then restore. If there is no backup before the upgrade, keep the version that can read the session and continue troubleshooting. Do not change the session format number manually.

When both version and source are correct and still fails, keep the exact error,`dsh --version` The output, as well as the actual command path, then submit the minimum reproduction. Do not repeatedly change host versions in an attempt to fix it.

## Old book stuck in world building

Books created earlier may already have confirmed characters and rules, but not in `world book/module declaration.md` Register the corresponding module here.0.0.1 Fixed auto-enrollment when confirming entries. The plugin update does not rewrite the library in bulk.

1. Back up first.
2. Return to the main session for the book.
3. Let the master read the relevant confirmed entries natively.
4. Then call it with existing content `novel_confirm_worldbook_entry` to confirm.
   When successful, the minimum module and the current module are automatically completed, and the entry is submitted together with the declaration.
   There is no need to modify the source of truth statement using universal documentation tools.

5. Check the progress of the book warehouse again.
   Character profiles and world rules each still require confirmed entries in the text. Supplementary registration will not automatically rewrite the settings, nor does it mean that other design stages have been completed.

If the read or commit fails, the original file is retained. Press bugfix. Do not replace the entire statement.

## Design validation or review stalled

- If prompted `FS_NOT_OBSERVED`, let the main session first use the native reading tool to read the target file, and then call the design tool. Progress cards and study room previews cannot replace this read.
- If prompted `FS_STALE_VERSION`, indicating that the target has been modified by the author or other sessions. Reread and check the differences before confirming. Do not force coverage.
- If the prompt window is not ready, the name of the first chapter must have the same name as an accessible entry in the recent window. Check the actual entries first and then correct them with the design tool.preview.6 Accessible names will be listed directly.
- If "Confirmed but no content" is displayed, the confirmation label remains.0.0.1 Missing necessary content will be put into readiness suggestions. Fill in the real text first. The legal forward space is blank and does not need to be filled by force.
- If review display "Complete: false" with an empty pending list, rerun the audit.

## Repeatedly update the contract after saving

### No response after saving

First, distinguish where the changes come in and where they stop.

- **External editor or terminal modification**: Return to the book's dialogue. Explain which file was changed and the purpose of the change. Ask the workbench to read the existing file and check the impact. Refreshing the study only updates the file tree. For examples see [Modify design or text](workflows.md#Modify design or text).
- **Study editor save**: Check file saving, respectively.Git Commit and master notification results. When the submission fails, use the editor to retry the submission. When the notification fails, try again with the notification. Content that has already been saved does not need to be overwritten.
- **It has been handed over to the main controller, but the result has not been verified.**: Check to see if the correct master session is still running, or has been stopped. Can send“Continue to check the modifications just made to a certain file, report the impact first, and do not change other files.”. The notification is delivered, which does not mean that the model has been processed.
- **The model only outputs `<invoke ...>` Wait for text**: This is not equivalent to a real tool call. If the tool execution result does not appear on the interface, you are required to use the tool again to read it. record DSH and model version, operation entrance, and desensitized results for troubleshooting. Do not consider the call text printed by the model as proof of read.

### Perform the same unchanged operation repeatedly

1. Stop the current task first.
2. Install the matching plugin and DSH versions, then restart.
3. After saving, check only this modification and its impact.
   “The content is consistent with the submitted version and no additional submission is required.”Indicates that this step has been completed. No more text needs to be added to generate the commit.
   If the editor prompts that the submission failed, use the editor's retry submission entry.

## Historical design shows suspected template placeholder

0.0.1 Will be with the old seed Items that are consistent in the entire plan template but have not been matched are listed as“Suspected template placeholder needs to be checked”. It will not automatically delete the original text, nor will it confirm the plan for you.

1. Read the sources listed.
2. Indicate whether these items are actual plans or templates that have not yet been completed.
3. Then entrust the workbench to correct or complete it through the original design tools.

As long as the event has the same name, filtering will not be triggered. Pending verification does not mean that it has been fulfilled or that there is no deviation.
