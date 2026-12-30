---
name: novel-revision
description: The current chapter page position is Revise the manuscript used when——Summary and disposal, decision to assign the revised manuscript and agency to produce the complete manuscript,by novel_apply_revision_batch Implement once;novel_apply_revision A quick road to minor repairs only as dictated by the author;Round limit 3 Subject to author's decision.
disable-model-invocation: false
user-invocable: false
---
# Revision (Novel Revision)

This skill takes authorized Dispose (dispositions) from review records and implements them as a new Manuscript to be reviewed (draft awaiting review).

- The revision executor is the **revision agent** (Manuscript editing agent). The Director never writes the main text personally.
- The only exception is the "quick edit path": when the author gives character-by-character replacements or explicit deletions, the Director passes them directly to the tool without rewriting.
- The persona and procedures are in the package's `bases/revision-charter.md`. The full text is placed in the task package during dispatch.
- Dispatch uses `novel_delegate` with `role: revision`. At runtime, only revision conventions and read-only permissions are injected into the instance; the new text and mapping are returned to the Director; authorized Dispose and the Revision of the Charter must still be fully handed over.

## Scope: Only modify the Draft area (draft area)

This skill only handles **modifications within the scope of the Draft area**.

1. When a finding's `scope of influence` (influence scope) contains any of the following terms, it must be reported upstream via a proposal (proposal):
   `world book`, `outline`, `work contract`, `Conception`, `ledger`, `book memory`.
2. When the author says "Reserve (preserve) / Dismiss (reject) / Unable to judge (cannot judge)" for such items, a **pure disposition batch** can be recorded in the review record.
   - A pure disposition batch does not carry new draft text or patches.
   - Actual upstream modifications still only go through proposal. Do not use review write-back tools to directly set `Proposal forwarded`.
3. After a proposal is passed by the author (`novel_resolve_proposal` decided as `Pass`), the original finding is marked as `Proposal forwarded`:
   - Use a pure disposition batch, pass `Proposal number: NNNN`, and write the reason for transfer in the change description.
   - When registering a proposal, the `Related findings` (associated finding: volume, Chapter, Chapter name, Discovery number) must be provided. The tool checks the associated identity and `Passed` status, otherwise it rejects.
   - If upstream changes affect the current chapter text, re-run "Full Review" based on current materials.
4. If an upstream item is mixed into a batch with new text or patches, the tool rejects the entire batch with the error "Must report upstream" (Reportable to upstream).
   - Therefore, group findings by `scope of influence` before dispatching revision.
   - This prevents discovering that the entire batch cannot be written after the revision is already done.

Handover records display as `Pending` (pending) when read by older plugin versions and are not automatically counted as review completion. Handover info remains in the record; use plugins that support handover records when continuing the workflow.

## Standard Procedure

1. **Read pending items**
   - First call `novel_get_story_status` to get the current chapter's `Audit record hash` (review record hash).
   - Then read the `Pending` findings in the review record `Draft area/review/volume<NN>-<Chapter name>.json`.
   - Required fields: `Discovery number`, evidence location, issue description, modification suggestion, `scope of influence`.
   - Verify that each ID is non-empty and unique.
   - IDs are taken exactly from the return of `novel_record_review_findings` or the current review record; do not abbreviate module names or concatenate from memory. After multiple modules write back, re-take the latest `Audit record hash` instead of using an old one.
   - If an ID is empty, return to "Full Review" and re-write back to fill the IDs by module name before continuing.
   - Reason: When implementing a batch with empty IDs, one disposition would apply to all items with the same empty ID.

2. **Summarize disposition decisions**: Determine the Dispose for each item.

   | Dispose | Action |
   |---|---|
   | Resolved, Changes accepted | Requires text correction |
   | Author reserved, Dismissed, Unable to judge | Only record the disposition |

   - For items where the author has spoken the modification, write the original text of the modification into the disposition list.

3. **Dispatch revision agent** (when there are text modifications). The task package contains:
   - Full text of `bases/revision-charter.md`;
   - Current Manuscript to be reviewed text;
   - Authorized disposition list. Each contains `Discovery number`, evidence location, issue description, modification suggestion, and author's modification;
   - Hard constraints: Original text from Section 6 of the Contract "Creation Prohibited Zones and Non-negotiables", and the `(hard)` lines from the confirmed outline;
   - Original text from the "Narrative Style and Tone" section of the Contract.

   **All materials are inlined; no book repository paths are provided.** The subagent returns the **full new draft** and the "Finding → Change" mapping list.

4. **Batch Implementation**: Call `novel_apply_revision_batch`.
   - Parameters: volume, Chapter, Chapter name, `New manuscript text`, `Dispose`, `Generate module`.
   - The parameter name is `Dispose`. Passing "disposition list" (Disposal list) will cause the tool to report "disposition list is empty".
   - `Generate module` must explicitly pass `Manuscript editing agent`. If omitted, it is recorded as `Revise the manuscript`.
   - Always pass the `Audit record hash` obtained in the previous step. On success, it returns a new hash for the next batch.
   - If hashes don't match, IDs are unknown, or duplicates exist in the same batch, the tool rejects the whole batch. Re-take the status and try again.
   - One call writes the new draft `manuscript<N+1>.md` and writes back all dispositions.
   - New draft version +1. Old draft downgraded for archiving. The `## draft candidate facts` section is passed through as-is.

5. **Dispositions-only batch**
   - Do not pass new draft text.
   - Dispositions only include ID, Dispose, and necessary change descriptions.
   - All other fields, other findings, and review evidence are preserved as-is by the tool.
   - Batches of twenty or more dispositions are also sent this way. Do not re-send the full text of findings.

6. **Author's self-revised version**: Use `novel_import_draft` to import (role: Manuscript to be reviewed, Generate module: Author's hand modification). Dispositions are written back as usual.

7. **Re-review**
   - If the text or review basis changes, re-run "Full Review" with current inputs to ensure no regression.
   - If there are only pure dispositions and inputs haven't changed, do not re-review just to get the same suggestions.
   - Once all dispositions are valid, evidence applies to the current draft, and review is complete, enter draft preparation.

## Quick Edit Path

Applicable when the author gives a new sentence verbatim or explicitly requests the deletion of a segment. If the author only gives a direction (e.g., "make it more compact"), do not use the quick path; dispatch the revision agent instead.

1. Call `novel_apply_revision` directly. Parameters: single disposition, plus `Patch old article` and `New patch article`, `Generate module: Author's hand modification`.
   - `New patch article` must be the original text provided by the author; an empty string for deletions. The Director must not add or remove words on its own.
   - `Patch old article` must have a unique match in the Manuscript to be reviewed text.
   - **Patches only take effect when the Dispose is `Resolved` or `Changes accepted`.** The tool rejects patches if the Dispose is `Pending`.

## Re-entry (Round Advancement)

- Each "Review → Revision → Re-review" cycle counts as one revision round. The round count increments +1 with each new draft.
- **Round limit: 3.** If unresolved issues persist at Round 3, a new round is not automatically initiated:
  - Mark for the author: "subject to author's decision" (Requires author decision);
  - Attach **Bottleneck Diagnosis**: which dimension the issues are concentrated in; whether the root cause is in the draft or upstream design;
  - List optional exits: Accept status quo for archiving, revert to upstream, or author decides personally.
- The limit is a recommendation, not a hard block. **If the author demands to continue revising, follow through.** Do not use the limit as a reason to refuse.
- If the author chooses "Accept status quo for archiving", remaining items are recorded individually as `Author reserved` or `Dismissed` based on the author's opinion before entering draft preparation.
  - If `Pending` items remain, the review is judged incomplete.
- Rounds are calculated by the number of drafts in the draft directory where `Generate module` is `Manuscript editing agent`, `Revise the manuscript`, or `Author's hand modification`. Polish drafts are not counted.
- Disposition history is based on review records. Neither is based on conversation memory.

## Artefact Contract

| Artefact | Path | Attributes |
|---|---|---|
| New Manuscript to be reviewed | `Draft area/draft/volume<NN>-<Chapter name>/manuscript<N+1>.md` | frontmatter: `role: Manuscript to be reviewed`, `version` +1, `parent version`, `Generate module: Manuscript editing agent` (must pass explicitly; default is `Revise the manuscript`) |
| New Manuscript to be reviewed source | same as above | When batching, `Source snapshot` records disposition IDs. Quick edits do not record this. Old drafts are changed to `role: draft` for archiving |
| Review Record | `Draft area/review/volume<NN>-<Chapter name>.json` | Machine-state JSON (`schemaVersion: 1`). Dispositions are only written back via tools, not edited manually |

## Tools

| Tool | When to use | Never |
|---|---|---|
| `novel_apply_revision_batch` | Once a batch of dispositions is summarized (new draft and dispositions in the same batch) | Pass unauthorized changes; manually edit review records |
| `novel_apply_revision` | A single small change spoken by the author; a single pure disposition | Use it for a whole-chapter rewrite |
| `novel_import_draft` | Author pastes their own revised version | Run polishing on author's draft (unless requested) |
| `novel_record_proposal` | Findings involving upstream true source; register after analysis per the "Proposal and Retcon" section in "Workbench Director" | Mix upstream changes into the revision disposition list |
| `novel_resolve_proposal` | Write back proposal decisions after author explicitly passes or rejects | Treat suggestions as author decisions |
| `novel_apply_retcon` | Correcting finalized content. Transfer to "Finalization & Settlement" to complete reporting and the current author decision | Use draft revision tools to override finalized chapters |
| Manuscript editing agent (Revision Agent) | All judgment-based text rewriting | Let the Director write; omit Revision of the Charter from the task package |

## Author Intervention

- What the author can do: modify personally (paste full or partial version); specify specific lines to be changed according to their writing; reject subagent changes.
- Which channel to use:
  - Paste full version: `novel_import_draft` (role: Manuscript to be reviewed, Generate module: Author's hand modification).
  - Specify change: Write in the disposition's `Change description` (change description) for the revision agent to execute.
- After the Director receives:
  - For author-revised drafts, record dispositions and proceed to re-review as usual.
  - For drafts with `Generate module: Author's handwriting/Author's hand modification`, do not proactively change a single word. All finding dispositions are presented to the author.

## Off-limits

- True source write restrictions are not relaxed. True source modifications go through proposal: influence analysis first, then batch confirmation.
- Dispositions and changes correspond one-to-one.
- Subagent failures are only retried at the point of failure. The Director is strictly prohibited from writing text.
- Review records are only modified via disposition tools.
  - If the tool reports "Review record has changed", re-take the hash and retry.
  - Do not use general write tools to manually patch JSON.
- Revision does not produce git commits (the Draft area is not under version control).