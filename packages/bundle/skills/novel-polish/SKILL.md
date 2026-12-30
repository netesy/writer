---
name: novel-polish
description: Used when the chapter position is polish — organizes expression cleaning, rhythm and reconstruction, and optional platform formatting of author-selected manuscripts; preserves facts, has modifications leave new version, can roll back.
disable-model-invocation: false
user-invocable: false
---
# Line Polish (Novel Polish)

Use `novel_delegate` with `role: polish`. At runtime, inject only the polishing statutes into this instance; batch procedures, source drafts, and candidate facts must still be handed over completely. Use the saved snapshot for word count; if statistics are missing, return them to the Director for verification; do not execute custom word-counting scripts, and do not apply the drafting stage's one-time length adjustments.

This skill only manages **organization**: selecting batches, setting order, and how versions and rollbacks are handled; the **rewriting executor = polish subagent** — the Director never rewrites a single word personally (the polished manuscript is still the main text). Procedures and fidelity boundaries for each batch are in the reference documents under `procedures/`, which must be fully included in the task package upon delegation. There is only one red line: **edit expression only, do not change facts** — semantic equivalence must be perfect, retain valid, unique expressions from the original draft; when unsure of fidelity, retain and mark the segment, do not fabricate new facts.

## Batches (Three batches; can be executed directionally per author request)

| Batch | Reference Doc | Merged Original Paths | Class |
|---|---|---|---|
| 1 Expression Cleaning | `procedures/1-expression-cleanup.md` | Remove AI traces + Naturalize language + Concise redundancy | Expression |
| 2 Rhythm & Reconstruction | `procedures/2-rhythm-and-reinvention.md` | Sentence/paragraph rhythm adjustment + Dialogue polishing + Rhetoric & imagery adjustment (writing style alignment is the total criterion) | Expression |
| 3 Platform Formatting | `procedures/3-platform-format.md` (optional, only executed if there are clear platform specifications) | Platform format adaptation | Format |

**Default order: Batch 1 → Batch 2 → Batch 3** (expression classes first, format classes last); execute in reverse order if requested by the author, but issue a warning, do not block.

## Standard Procedure

1. **Get Source**: Read `Draft area/draft/volume<NN>-<Chapter name>/`. Use the draft only if there is exactly one `role: Manuscript to be reviewed`; otherwise, verify the author-selected manuscript. If no other selection and only one draft exists, use that draft. When the choice between multiple drafts awaiting review or candidates is unclear, first present them for author selection; do not arbitrarily choose or downgrade based on the maximum draft number. Continue after fixing markers based on a clear selection.
2. **Default Single-Batch Delegation**: Include full inline Batch 1 + Batch 2 reference documents, contract style original text, and hard constraints; divide input into **Text**, **candidate fact text**, and **File operation instructions**. Send text only once; the `## draft candidate facts` section provides the original text, which must be copied into the new draft character-for-character, and is not eligible for polish. The operation instructions provide the source manuscript path, original frontmatter, verified chapter identity, existing draft number, parent version, and old draft awaiting review marker, while also completely carrying the **Zero Modification & Delivery Rules** and return format below, and handing over **Identity & Delivery Rules**. The subagent first checks Batch 1, then Batch 2, writing a new version only if there are actual modifications; do not skip Batch 2 if Batch 1 has no modifications. Paths and versions are allocated based on actual script output; if delivery information is missing, supplement it first.
3. Batch 3 (when there is a platform specification with a declared source and version): Single delegation, or run together with Batch 2, producing a version chain.
4. **Draft Writing and Downgrading are performed by the polish subagent using the universal write tool**: Intermediate versions not yet completing a full cycle are marked `role: draft`, `selected: false`. After confirming the final version has no unresolved fidelity risks, first clear the selection marks of other manuscripts clearly not in use, downgrade the old draft awaiting review to a draft, and then write or promote the only final version to `role: Manuscript to be reviewed`, `selected: true`; do not downgrade the source draft when reusing it. Risky drafts are not promoted, not selected, and existing safe drafts awaiting review are not downgraded; do not announce passage without clearing risks.
5. **Director Acceptance, Check only, no edits**: Distinguish hard constraints one by one. Clearly "must appear/mention" word strings should appear, "must not appear/mention" word strings must not appear; entrust semantic, conditional, or composite constraints to semantic review, do not require writing the original constraint sentence into the main text. Verify that the reduction of main text Han characters does not exceed 20%, candidate fact segments are preserved as-is, and metadata and manuscript selection are correct. If formatting/clear word strings/reduction checks fail, first verify the cause, return to the corresponding batch for correction; if it cannot be repaired only by editing expressions, let the author decide, do not repeat/rerun without changes.
6. Present the full-cycle comparison explanation. After normal delivery, query current chapter facts to link to "Full Review"; if existing review evidence is still valid, continue to use the disposition, only re-review if the main text, material, or other review inputs change to invalidate the evidence, do not force re-review or rerun polishing due to zero modifications.

**Subagent Return Items**: Actual delivered manuscript path and draft number (note if newly written or reused); differences group-by-batch, explaining corresponding original text issues; append a reason for representative retained and marked items, no quantity quota; items for author ruling; items for review (content issues like persona, logic, rhythm — record only, do not edit). If a batch has no modifications, write "This batch has no modifications"; if the whole cycle has no modifications, write "This whole cycle has no modifications"; unresolved risks must be explicitly stated separately, do not pretend it is a normal delivery.

## Zero Modification & Delivery Rules

- Each batch is checked for actual issues first; if no modifications, do not write a version without differences, continue using the same manuscript for subsequent batches. No modifications does not equal unresolved risks are solved.
- Default delivery for two batches: No mod/No mod → reuse source manuscript; No mod/Mod → write only Batch 2 manuscript; Mod/No mod → write only Batch 1 manuscript and promote after the cycle is complete; Mod/Mod → two batches, two versions.
- Whole cycle no modifications and no unresolved fidelity risks: Only set the `role` and `selected` metadata of the source manuscript to draft awaiting review and true; keep main text, candidate facts, version, parent version, generating module, source snapshot, and other fields as-is. Do not write files if the existing draft awaiting review markers are correct, do not forge "Generate module: polish".
- Clear selection for other manuscripts confirmed not in use; if selection is ambiguous, confirm according to the get-source rules, do not handle arbitrarily. Metadata operations only change corresponding fields and read back for verification, do not rewrite main text.
- If an unresolved fidelity risk exists for any batch, retain the original text and mark it, present to the author for decision; risky results with modifications are left as drafts, not promoted to awaiting review. Retaining effective expressions only without unresolved doubts is not a risk.
- Batch 3, directional single-batch, split delegation, and re-polishing all follow these rules; platform formatting producing actual differences can leave a new version. Complete this batch if there are no issues, do not create differences for the sake of delivery quantity or proof of work.

**Author drafts are not actively delegated for polish**: Drafts with `Generate module: Author's handwriting` and drafts awaiting review with `Generate module: Author's hand modification` are not delegated actively; only delegate if the author requests it.

## Identity & Delivery Rules

- The identity of the complete manuscript frontmatter must be an object: `identity: { volume: <current-volume-number>, Chapter: <current-chapter-number>, Chapter name: "<current-chapter-name>" }`. Use positive integers for volume and chapter clearly defined in this task; chapter names must match the target directory. Placeholder examples are not facts of this book, manuscript version is not the chapter number.
- Polish retains the verified identity object. If the source manuscript identity is missing, a string, or contradicts the task and directory, report to the Director for verification; do not delete or change the old identity arbitrarily to pass checks, nor carry incorrect fields directly into the new draft.
- `Identity check` in the saved snapshot only checks format and directory, does not prove the origin of the chapter number. When an identity issue exists, return to the Director for verification, do not authorize main text rewriting because word count is counted as valid; metadata checks do not authorize main text rewriting.

## Splitting and Directional (When requested by author or if batch is too heavy)

- Batch 1, Batch 2 can be split into two delegations (only the batches with actual modifications leave new versions), used when the author wants to manually view between batches;
- Single-path directional repair (e.g., only run remove AI traces): Carry only the corresponding batch document when delegating and note "Execute section X only".

## Version and Rollback

- One version, one rollback point; multiple brother drafts of the same version cannot be produced from the same parent version; skipped no-modification batches do not occupy draft numbers or versions, reuse the input manuscript for that batch when rolling back;
- Author wants to rollback a certain batch: go back to the version before that batch and rerun subsequent batches, the old manuscript is archived as-is — present differences to the author with the version for each version, **can be rolled back** before any batch;
- Mid-way failure allows 0 drafts awaiting review, does not allow adding new multiple drafts awaiting review or multiple selections. To recover, first read existing manuscripts, differences, and clearly made choices, retain versions already written; if unable to determine the completion status of a batch or the input manuscript, verify first, do not guess based on the maximum draft number, do not blindly rerun the whole cycle. Successful delivery means exactly one draft awaiting review and selected.

## Re-entry (Re-polishing)

- Author requests re-polish = continue on top of the existing draft awaiting review, do not backtrack to consume the old manuscript;
- Multiple drafts awaiting review come in: confirm which manuscript to retain first according to the get-source rules; do not downgrade any without clear basis.
- Read existing draft numbers in the draft directory before setting new draft numbers when rerunning, do not guess from memory;
- Old manuscript main text is archived without exception, rewriting is also adding a new manuscript; reusing manuscripts without modifications only allows the above metadata adjustments.

## Artifact Contract

| Artifact | Path | Attributes |
|---|---|---|
| Polished new draft (only if actual modifications) | `Draft area/draft/volume<NN>-<Chapter name>/manuscript<N>.md` (`<N>` = existing max draft number + 1) | Frontmatter field order: `identity`/`version`/`parent version`/`Generate module`/`Source snapshot`/`role`/`selected`/`Fidelity risk`; `version` = parent manuscript version + 1, `parent version` points to parent manuscript; `Generate module: polish`; if there is a fidelity risk, record item by item into `Fidelity risk` and leave the manuscript at `role: draft`, `selected: false` |

`role` only uses Manuscript to be reviewed/draft, `selected` uses boolean, do not fill "Confirmed". Draft areas are not in git.

## Tools

| Tool | When to use | Don't |
|---|---|---|
| Universal read tool | Load `procedures/` batch documents on demand | Load everything into context at once |
| Polish subagent | **All judgmental rewriting and manuscript writing/downgrading** (default one-time run of Batch 1+2) | Have Director rewrite; task package lacks batch document or return format |
| Universal write tool | Used by polish subagent to write new drafts, change old manuscript frontmatter | Director rewrite main text themselves |

## Author Intervention

- What authors can do: post their own edited versions to replace current polishing results or as a new version;
- Which channel: `novel_import_draft` (volume/chapter/chapter name/main text/role: Manuscript to be reviewed/Generate module: Author's hand modification/parent version: version of the overwritten manuscript);
- When Director receives it: author manuscript is written as a new version draft awaiting review (old draft awaiting review automatically downgraded), then enters "Full Review"; do not actively re-polish author-edited manuscripts, do not change their text arbitrarily.

## Off-limits

- Polishing does not generate git commits (draft areas are not in repo);
- Already having a draft awaiting review and re-polishing = continue on top of the existing draft awaiting review, do not backtrack to consume the old manuscript;
- After normal delivery, link to "Full Review" based on current evidence, handle unresolved fidelity risks first.