---
name: novel-review
description: When the chapter position is at review — use the full review to dispatch once with 8 dimensions merged per chapter, dispatch single dimensions for targeted deepening; use novel_record_review_findings to recode by module.
disable-model-invocation: false
user-invocable: false
---
# Full Review (Novel Review)

This skill is a **handbook**: how to dispatch, how to recode findings, how to disposition.

Dispatch using `novel_delegate`, passing `role: review`. At runtime only the review protocol and read-only permissions are injected into that instance; the full review brief, materials, and this session's statistics must still be handed over — a fixed protocol cannot replace specific standards.

## Brief and Two Dispatch Methods

| Dispatch Method | Brief in Task Package | When to Use |
|---|---|---|
| **Full Check (default)** | `bases/full-review.md` (8-dimension merged chapter program) | Regular review. **Dispatch once completes all 8 dimensions**, text dispatched only once |
| Targeted Deepening | `bases/<single-dimension>review.md` (see table below) | When one dimension has dense findings, or the author requests deep digging on a specific aspect |

8 single-dimension briefs' filenames match the module names used for recoding:

| Index | Single-Dimension Brief |
|---|---|
| 1 | Chapter Structure Review |
| 2 | Characters and Relationships Review |
| 3 | Plot and Causality Review |
| 4 | Information Disclosure Review |
| 5 | Threads and Foreshadowing Review |
| 6 | Pacing and Tension Review |
| 7 | Reader Commitment Review |
| 8 | Style and Expression Review |

Two deterministic modules are completed by the skill script: text standardization check, setting and timeline verification.

1. After the unique draft is review-ready, run:
   `node <resourceBase>/scripts/Deterministic check.mjs --book <bookRoot> --volume <volume> --Chapter <chapter> --Chapter name <chapterName>`

2. The script only calculates, does not write. At the end of stdout the "recoding payload" is given, i.e. the array of findings for each deterministic module.

3. By module name, recode each individually using `novel_record_review_findings`. Save the returned `finding ID` and `review record hash`: the ID follows the actual recoded result, and subsequent disposition follows it unchanged; after recoding other modules, use the latest hash, do not abbreviate or manually compose IDs.

4. Then recode the 8-review results.

**Word count follows the script**: both output modes provide `word count`, including manuscript path, version, review fingerprint, word count criterion, and recoding payload. Pass this object in full to the reviewer; report the `Han character count` from it as-is. If reporting `non-whitespace character count` or `character count` must specify the criterion. The text includes chapter titles, does not include frontmatter or draft candidate facts. Missing statistics, non-conforming manuscript, or non-matching fingerprint: re-run the current manuscript script; only after obtaining results can you write "word count unverified", do not guess at word count from reading, line count, token count, or sub-agent estimation, and do not claim compliance with length requirements based on that. After a new draft, old statistics become invalid.

**Every recoding carries input identity**: every automatic module (including zero findings) calling `novel_record_review_findings` must pass the `review fingerprint`. Deterministic modules use the payload from this session's script verbatim; semantic modules use the fingerprint attached at dispatch, and which is returned with the report as-is. Missing or inconsistent with current input are rejected; cannot add the latest fingerprint after receiving old results.

**Re-run when input changes**: after rewriting, outline version upgrade, or material pack refresh, re-run the deterministic script and semantic review with current input. When the first module recodes with the current fingerprint in a new round, the previous round resets:

- Previous completion status invalidated, previous findings not retained;
- Author opinions and already-given dispositions used as triads.

Afterwards every module must still carry the same actual review fingerprint. Only updating the fingerprint without re-reviewing the text and materials fabricates current draft evidence, prohibited.

When review materials need hand-over, add `--review materials true` to the same command, output complete JSON: `review fingerprint`, `word count`, `materials section`, `recoding payload`. It works with the same reader used for writing/drafting recovery. Put the sources, reasons, and nature of the supplement fully into the template below; do not send just a list or only modify the fingerprint while omitting the text. Expired sources or damaged attachments arePrepare materials pending verification, not a review with empty success; handle in "Outline Materials Prep" and re-run, and use the fingerprint output this time for recoding.

"Draft word count snapshot" during the drafting stage cannot replace this review's statistics or completion evidence. Regardless of whether drafting meets standard, run the deterministic check independently for the current draft. If drafting has undergone word count adjustment, verify transaction conditions, action-cause, dialogue function, and specific details have changed. Oversights are still recorded in the text specification findings, not skipped just because drafting was adjusted once.

## Standard Procedure

The script's `word count check` uses the current contract and actual manuscript Han character count, returning range, source, and gap. Too short or too long has already been included as a ordinary finding in the text standardisation module.

- Recode module by module following this procedure, and dispose via modifications, author retention, etc.
- Do not create duplicate findings, nor add extra word check nodes.

Unconfigured, unconfirmed cannot report word count compliance; configuration errors update via the main control channel check. If the old word count explanation in the material pack is inconsistent with the current script, refresh materials via "Outline Materials Prep". The extent itself does not determine story quality, does not automatically cut, expand, or trigger separate approval.

Before dispatch, verify required materials and text partitioning for each dimension. If the report reports missing critical materials or fingerprint, first supplement and re-review; do not recode it as a zero-finding completion; if some dimensions have complete evidence, recode that dimension first. Format fields and model execution instructions remain in the task materials area, not as novel text review.

1. Read the unique review-ready draft: `Draft area/Draft/Volume<NN>-<chapter name>/` the draft marked `Role: review-ready`;

2. **Deterministic check**: run the skill script (calculate only, do not write).
   - Recode each deterministic module via `novel_record_review_findings` in the payload.
   - Zero findings must also be recoded, to set the completion status.
   - If the script fails, handle per the "Workbench Main Control" script failure diversion table.
   - If it's a script defect, stop and report to the author.

3. **Dispatch (default full)**: sub-agent runs in isolation — assemble per the dispatch template below, materials all inline;

4. **Recoding**: sub-agent returns findings grouped by dimension, then **recodes each module individually via `novel_record_review_findings`**.
   - Parameters: volume, chapter, chapter name, module name, review fingerprint, this module's findings array.
   - **A full report must recode 8 times.**
   - Each module recoded once, even the zero-findings module must be recoded. The tool completes status by module.
   - Each finding must carry a `finding ID`, unique within the same module. Revision locates by ID, disposes one by one.
   - The tool returns the standardised ID list for this module, order corresponds to the actual received findings. Subsequent disposition uses returned IDs; when needing to verify corresponding content, read the review record, do not use self-composed temporary IDs.

5. After all modules have been recoded, the `completed` record indicates only that all modules have been recoded; still must have applicable evidence for the current draft and all findings validly disposed, only then can review be declared passed. Separately report unrecoded modules and un-disposed items — **only recoding without recoding = empty review**, still have un-disposed items also cannot declare passed;

6. **Disposition**: every finding must have a disposition, values only `Resolved` (resolved), `Changes accepted` (accepted modification), `Author reserved` (author retains), `Dismissed` (rejected), `Unable to judge` (cannot determine), `Proposal forwarded` (transferred to proposal). Only the initial value `Pending` does not count as disposition; `Proposal forwarded` only affects the source of truth, and only if explicitly linked to this chapter's finding via an approved proposal. Leaving one condition `Pending` review concludes not completed, suggestion level same. `Changes accepted` with a patch realised at revision node via `novel_apply_revision_batch`; only items recording disposition (including upstream range of retention/rejection) go through the same tool's pure disposition batch, passing ID and disposition; severe defects must not enter preparation for finalisation without disposition.

## Dispatch Template (materials all inline, no book repository access slot)

```markdown
[Review Task: Volume X Chapter Y "Chapter Name" — Full Check 8 Dimensions]
Review fingerprint: <originally paste the review fingerprint from this session's deterministic script, do not truncate or calculate yourself>

=== First Part: Your Review Brief ===
< Paste the full text of bases/full-review.md >

=== Second Part: Reference Materials (all visible in this task, beyond which you see nothing) ===
- This chapter's confirmed outline full text (located section + outline section + constraints): 
< Paste the checked outline original, preserving source identification and version >
- Relevant setting summary:
< Paste slices/originals of worldbook entries/contract sections involved, selected based on this chapter actual involvement >
- Ledger due-thread excerpts:
< Paste this chapter-related "already embedded/already indicated" entries and status from ledger query >
- Main control selected supplementary materials:
< Paste all "supplementary/ID" segments from the script's JSON materials section, preserving source, reason, nature and original text; explicitly write "none confirmed" if no supplementary >
- Quantitative signals (counts from deterministic check, only candidate, conclusion depends on your original text verification):
< Complete paste of script's "word count" (including manuscript identity, fingerprint and criterion) and "word count check" (including current contract status, range and gap), then append the recoding payload; word count must not be estimated. Any unprovided quantitative signal must note "this item not provided", do not treat finding count as word count >

=== Third Part: Full Text of Review-Ready Draft ===
< Paste complete novel text, not including file frontmatter or candidate facts section >

=== Fourth Part: Only for cross-checking manuscriptInformation ===
< Paste original frontmatter, draft candidate facts section, author-given exceptions or dispositions; explicitly note these are not text, candidate facts must be verified back to text >

[Output Requirements]
Report grouped by dimension per the brief "report format", each module report original carries the review fingerprint from this task (zero findings also carry); lacking fingerprint first report input incomplete, do not fabricate or replace fingerprint. Insufficient materials for verification write into "materials completeness".
```

- **No book repository access slot**: all materials inline, no path given for self-reading/writing book repository.
  - Source identification, version and text position preserved, used for report reference. They cannot replace the original;
  - Missing material items truthfully left blank and note "this item not provided", sub-agent reports "materials completeness" missing — after main control supplements original text, re-review, do not replace original with accessible path;
  - Volume-level check: each chapter once such dispatch, main control aggregates, do not put multiple chapters in one dispatch;
  - **Targeted deepening dispatch**: same template, brief slot swap single-dimension brief, task line noting "only review X dimension".

## Re-entry (new round of review)

- Repeated recoding of the same module = this round's results **completely replace**.
- Cross-round along use "module name + evidence location + problem description" triad matching. Author's already-given dispositions from previous round automatically retain, do not revert to `Pending`;
- After text change, findings no longer hit directly disappear; newly hit are `Pending`;
- Completion status only looks at this round. Previously failed, later removed modules do not permanently block `completed`. No need to manually edit review records.

## Artefact Contract

| Artefact | Path | Attributes |
|---|---|---|
| Review Record | `Draft area/Review/Volume<NN>-<chapter name>.json` | Machine-typed JSON, `schemaVersion: 1`; contains `completed`, `issues[]`, `module`; `module` each item has five keys `completed`/`failed`/`skipped`/`recoding pending`/`reason` (the latter three optional) |

Findings fields follow the brief "findings field" table, where `disposition status` six values are `Pending` (initial)/`Changes accepted` (accepted modification)/`Resolved` (resolved)/`Author reserved` (author retains)/`Dismissed` (rejected)/`Unable to judge` (cannot determine); fill in actual field values, do not use `Confirmed` to replace disposition or completion status. Review records are in the draft area, not committed to git.

## Tools

| Tool | When to Use | Not to Use |
|---|---|---|
| `novel_record_review_findings` | Recode full report by module. Zero findings also recode, to make that module complete | Use general write tool to forge review records; pack all 8 modules into one recoding |
| General read tool | Assemble dispatch materials | Let sub-agent guess materials arbitrarily |

## Author Involvement

- What the author can do: add their own findings; reject a sub-agent's specific finding;
- Which channel:
  - When author supplements opinions in installments, use `novel_record_review_findings`, passing module name `author opinions`, `recoding method: append`. IDs returned follow this session's input order; existing opinions and dispositions retain. Re-trialling the same opinion does not increase ID. Only when submitting a complete new list for the entire module, use the default `whole-batch replacement`.
  - `author opinions` is the channel for the author personally supplying opinions. It does not participate in automatic review, does not affect module completion status.
  - It does not require automatic review fingerprint, persists across drafts, nor refreshes old automatic evidence.
  - When the author rejects a finding, that finding's disposition is recorded `rejected`.
  - Must not automatic review results be rebranded as author opinions to bypass fingerprint verification;
- Main control receives: author findings recoded as-is, not reworded by you; for drafts with `generation module: author hand-written/author hand-edited`, their finding dispositions all present as author, not by you arbitrarily changing the text.

## Off-limits

- Review sub-agent read-only not write: never directly modify text or source files;
- Reference facts come from verified source and materials; new content and candidate facts in review-ready draft must be marked with nature, not impersonate already-archived facts; sub-agent failure single-point retry (full-dispatch failure re-dispatch; certain dimension quality doubtful use targeted deepening re-check).

---
name: review-full-sweep
description: Default full-sweep dispatch used — a single dispatch completes all 8 dimensions in order for a single review-ready chapter, reports findings grouped by module name; targeted deepening changes to dispatch single-dimension brief.

module name: Chapter structure review, Character and relationship review, Plot and cause and effect review, Information disclosure review, Clues and foreshadowing review, Rhythm and tension review, Readers promise to review, Review of style and expression
---