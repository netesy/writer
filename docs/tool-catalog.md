# Tool list for current source code

Complete writing mode shared **36 a Writer Tools:35 business tools + 1 conditional delegation tool**. Not included here DSH self-contained files,Shell, common sub-agent and other tools, and does not include testing-specific tools.

The list of unique names is located at `packages/bundle/src/tool-catalog.ts`:`NOVEL_TOOL_NAMES` Corresponding to the business factory,`NOVEL_CONDITIONAL_TOOL_NAMES` Register according to the corresponding conditions,`NOVEL_PRODUCTION_TOOL_NAMES` This is the complete list of the two combined.

| environment | Writer Number of tools |
| --- | --- |
| Writing master, native `subagent` Available | 36 |
| Writing master, native `subagent` Not available | 35 |
| normal mode or Writer Uninstalled | 0 |

`novel_delegate` Go with the original `subagent` Registration and cancellation. five kinds role Sharing this one tool does not count five tools. Model selection, background execution and cancellation use native delegation; ordinary research still uses native delegation `subagent`. Only target instances with explicit roles receive corresponding writing rules and permissions.

## business tools (35 )

| Tools | Purpose |
| --- | --- |
| `novel_reference_source` | Management reference novel sources |
| `novel_reference_analyze` | Progressive dismantling of reference novels |
| `novel_reference_query` | Search reference mechanisms and evidence |
| `novel_reference_report` | Save book-opening reports and inspirations |
| `novel_select_book` | Select work |
| `novel_create_book` | create work |
| `novel_update_contract` | Update work contract |
| `novel_get_story_status` | Query current writing status |
| `novel_check_book` | Read-only inspection of the library, reporting issues and inspection scope |
| `novel_begin_chapter` | Read-only check before new chapter, merge status and book warehouse check, no chapter is created |
| `novel_preview_draft_retention` | Read-only preview of the current draft's archive list and metadata differences that already have a finalized chapter |
| `novel_confirm_draft_retention` | The author confirms the current list and saves the evidence for archiving, or clicks New Preview to renew the original submission |
| `novel_search_finalized` | Retrieve final draft |
| `novel_index_manage` | Manage search index |
| `novel_prepare_pack` | Write final preparation package |
| `novel_settle_chapter` | Execute finalization precipitation |
| `novel_new_outline_draft` | Create draft articles of association |
| `novel_confirm_outline` | Confirm the terms and conditions |
| `novel_update_skeleton` | Update story skeleton |
| `novel_update_volume_layout` | Update volume layout |
| `novel_roll_window` | Scroll recent window |
| `novel_confirm_worldbook_entry` | Confirm world book entry |
| `novel_confirm_volume_outline` | Confirm the outline |
| `novel_assemble_materials` | Save Chapter Pack |
| `novel_apply_revision` | Apply minor fixes given by the author |
| `novel_apply_revision_batch` | Implement revision processing in batches |
| `novel_import_draft` | Import author manuscript |
| `novel_record_review_findings` | Record review findings |
| `novel_record_proposal` | Register amendment proposal |
| `novel_resolve_proposal` | Disposal Modification Proposal |
| `novel_apply_retcon` | Implement book-eating compensation |
| `novel_record_memory` | Save author or book memory |
| `novel_note_pending` | Record to-do items |
| `novel_get_book_progress` | Check the progress of the work |
| `novel_editor_suggest` | Submit editor suggestions |

## Conditional delegation tool (1 )

| Tools | Registration conditions and purposes |
| --- | --- |
| `novel_delegate` | Native to writing master `subagent` Register when available; press role Dispatch drafting, polishing, revising, reviewing or sedimentation reconciliation |

Business results cards only cover the above 35 business tools; the delegation results follow the native format and do not apply business tools `ok` Outcome Agreement.

Used once when the author explicitly starts a new chapter `novel_begin_chapter` Replace the original status query without making adjustments before and after `novel_get_story_status`. Ordinary queries, same-chapter recovery, and draft revision and review hashes still use the original status tools, without additional full warehouse checks. Proactively check usage `novel_check_book`, no need to pretend to start a new chapter.

Both check tools only accept books id, does not repair, upgrade, restore transactions, or approve writes. After verification of the opening boundary,`novel_begin_chapter` Only perform full warehouse inspection; otherwise, the reason for not inspecting will be returned. Unchecked, uncovered, unsupported, partially failed, and unverifiable do not indicate health. The absence of any findings does not mean that the specified chapter has been started or that the writing process has been completed.


When the old chapter lacks draft record evidence, use it first `novel_preview_draft_retention` Specify `bookId`, volume, chapter and chapter name, check the source manuscript, complete archive list and final metadata differences.`novel_confirm_draft_retention` Only add this preview `fingerprint`, explicitly confirming through author Q&A that the current artifact is for historical purposes only; this does not redo past approvals. If you re-preview after the original confirmation submission fails, pressing the new fingerprint will only make up for the original operation; later added or changed manuscripts cannot be re-saved. For chapters that already have credible archives, missing artifacts (including source manuscripts) in the list will only be listed as separate reminders; the first confirmation of an old chapter still requires the existence of source manuscripts and necessary evidence.

## Quantity verification

- The tool list test verifies that the name is unique, the business factory is consistent with the list, and the list in this article is complete.
- Without configuring native delegation Loader Fixture check business list, total 35 indivual.
- Native delegation integration test checks complete name set, total 36 ; Return to after disabling native delegation 35, return to 36, uninstall Writer later for 0.
- Skills and file packaging will be checked separately:12 a skill,18 reference documents,8 A script entry. The number of packaged files does not replace the number of runtime tool registrations.
