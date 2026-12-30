---
name: novel-maintenance
description: Read-only troubleshooting, format checks, and historical draft-retention confirmation. Load when blocked work needs evidence, or when the author requests troubleshooting or confirming retention of older chapter drafts; verify the current book's evidence before any write.
disable-model-invocation: false
user-invocable: false
---
# Repository Maintenance

This skill investigates the target book's environment, file identities, process artifacts, and format issues. It does not fill in story facts, nor does it replace chapter recovery or authoring. Normal chapter starts do not load this skill; continue with a single `novel_begin_chapter`.

When draft identity, chapter-number evidence, or version meaning is involved, read [Repository Format Quick Reference](reference/store-format-cheat-sheet.md) first, then verify the target book. The reference explains structure only; it provides no facts about the current book and must not be used as a format sample from another work.

## Routing by Purpose

| Author purpose | Entry point and boundary |
| --- | --- |
| Only book-repo format issues | `novel_check_book({ bookId })`, report what was actually checked, the unchecked scope, and problem locations |
| Deep troubleshooting of a book-repo block | Follow the "Read-Only Deep Investigation" related tool results and the current book's actual evidence; start with what can be obtained |
| Older chapters with half-drafts or unselected drafts needing retention confirmation | Per "Legacy Chapter Retention Confirmation", preview the specified chapter, then ask the author to confirm the current list explicitly |
| Changing a plan or design meaning | Load `novel-design`; keep semantic changes out of maintenance checks |
| Correcting already-archived facts or finalized chapter body | Load `novel-settle`, use the author's ruling via `novel_apply_retcon` |
| Editing unfinalized body | Load `novel-revision`; keep old drafts and revise per authorized disposition |
| Adding or updating memory | Use `novel_record_memory`'s dedicated scope and index protocol; read the full old text before updating |

Changing what a thread or decision resolves is a semantic change. When a unique judgment is impossible, report the original text and the gap — do not guess, merge, or delete.

## Read-Only Deep Investigation

Within the target book and the tools available in the current session, actively collect related evidence; do not hand the author fields you can read yourself. First verify the book id and repo ownership; clarify the target when identity or path is ambiguous.

A `blocked` state stops maintenance writes but investigation may continue read-only. Investigation must not be used to enter write or resumption approval.

1. Keep the most recent tool result and check problem codes, paths, and unchecked scope item by item.
   If chapter start did not complete an independent document check, run `novel_check_book({ bookId })`. When the repo and environment are unchanged, reuse existing results; do not repeat the same check.
2. Use the available `read`, `glob`, and `grep` to read problem files and related evidence.
   Check file headers and machine fields first; only read the relevant body when locating a conflict requires it. Expand by source and chapter relationship; do not read another work as a template. Report read failures or content changes honestly — do not splice text from different moments into one snapshot.
3. Complete the clues per the table below, then produce an "Investigation Report".
   Content that existing tools cannot verify stays marked unverified; new clues found by the Director (lead agent) remain observations.

| Problem direction | Evidence obtainable next |
| --- | --- |
| Git capability or environment unavailable | Check the plugin's existing errors, obtainable install versions, and the read-only version probes in the reference; record terminal and plugin results separately |
| Draft identity, directory, or chapter-number conflicts | Read the original identity fields, directory name, the same chapter's confirmed outline, and finalized metadata. Point out the specific mismatches; do not infer chapter numbers from draft numbers |
| Materials, review, finalization prep, or stale sources | Verify target paths, versions, sources, and tool-reported hashes along the existing list; a declared hash is not the same as verified agreement |
| Receipts, locks, or transaction anomalies | Check operation numbers, states, and related targets on reported paths; keep files and do not decide cleanup by name, time, or isolated fields |
| Unknown files, shape mismatches, read failures, or unchecked scope | Check actual paths, file-type clues, and readable fields; do not force undecodable files into text, and do not turn unchecked items into passes |

Environment commands and version boundaries are in [Repository Format Quick Reference](reference/store-format-cheat-sheet.md). When tools are missing, permission is denied, or Git's safe capabilities are unavailable, report the specific limitation; do not bypass the same limitation with scripts. There is no need to blame the author's actions, and the Git version cannot be inferred from the OS alone.

### Investigation Report

- **Verified check facts**: attach tool results, paths, and related fields; state the actual scope checked.
- **Possible causes**: list supporting clues and not-yet-excluded situations; do not write speculation as a determined root cause.
- **Missing evidence**: list the minimum information that cannot be obtained on your own first; ask the author about actual ownership only when needed, without pre-filling chapter numbers or answers.
- **Next step**: distinguish continuing read-only investigation, supported retention confirmation, resumption of an original retention operation, and situations requiring a plugin fix or separate handling.

Once obtainable evidence has been checked, deliver the report and remaining gaps. Do not repeat the same probe without new evidence, do not equate verified facts with the author's approval, and do not declare the book repo healthy just because more clues were found.

## Legacy Chapter Retention Confirmation

The retention list for a newly finalized chapter is already part of that same finalization ruling. Older chapters lack this evidence, and when chapter start cannot distinguish half-drafts, unselected drafts, and later new drafts, call `novel_preview_draft_retention({ bookId, volume, Chapter, Chapter name })`. First verify the existing finalized identity and sources; do not infer chapter numbers from draft numbers, and do not treat something as retention-eligible merely because it "looks like an old draft".

The preview is read-only and lists the manifest's source drafts and complete retention list, the `change` finalized-metadata differences, `issues`, and `notices`. `issues` block confirmation; `notices` are standalone prompts and do not indicate a new draft or an unfinished chapter. Missing source drafts or required evidence still prevents confirmation.

- When `ready` and the author has delegated handling, present the full list and differences, then call `novel_confirm_draft_retention` with the original `fingerprint`; the tool asks the author. That confirmation means the author **now** regards these artifacts as this chapter's historical retention only — it does not fabricate past approval. Pause writing on this chapter during preview; resume after this result.
- `action: resume` means the original confirmation was written but not committed. Verify the original operation number and the same list, then request resumption with this new fingerprint; only complete the original commit — do not re-prepare or expand the list.
- `unchanged` or `already-committed` means credible retention evidence already exists; no repeat confirmation is needed. When new files, revisions, renames, or source conflicts appear, do not use the old-chapter entry to re-seal and lift the block.
- When `blocked`, continue read-only deep investigation; do not hand-edit lists, finalized summaries, or receipts, and do not delete files to bypass verification. When current tools cannot prove historical completion and source, keep the evidence and report the gap.

On commit failure, keep all original files and receipts. Re-preview the specified chapter after handling the cause, then resume with the new fingerprint; stop retrying when the cause is unresolved or conflicts remain. Success confirms only this retention evidence — it does not modify finalized body text and does not authorize starting the next chapter.
