---
name: novel-outline
description: Use when the chapter-node position is Chapter details (to be positioned/to be confirmed) or during Writing preparation — confirm the chapter outline source of truth (design(chNNNN) batch submit) and assemble the materials pack, preparing a chapter for writing.
disable-model-invocation: false
user-invocable: false
---
# Detailed outline preparation (Novel Outline)

This skill has two phases: the **outline phase** (chapter outline, crosses true-source boundaries, must use tools to confirm) and the **materials assembly phase** (materials pack, idempotent rebuild). You write the body of candidate outlines; it's written to the draft area via the `Text` (body) parameter of `novel_new_outline_draft`. This skill only defines the flow and contract.

When the author begins a new chapter, you pick up the status and check results returned by this session's `novel_begin_chapter`, without calling `novel_get_story_status` again. The opening check is read-only; it doesn't mean the outline has been generated or approved by the author for writing. When unchecked, unverifiable, or needing restoration, handle according to the actual cause. Report gaps accurately when partially failed or with unchecked ranges; don't treat them as passed.

Restoring the same chapter or reconfirming an existing outline still uses the original state tool; don't reinitiate the opening check for these operations.

## Fine Outline Phase: Standard Flow

First read the work contract's "Reading Experience & Emotional Commitment/Chapter Length" section. When confirmed, inherit the target and upper/lower bounds; when unconfigured or unconfirmed, note that accurately. Don't let the Director auto-fill fixed defaults. In the existing "Emotion & Rhythm Target," describe this chapter's main task, changes after ending, and estimated total length, plus the expected Han character count in each narrative unit's "Target" field. The budget is arranged around chapter objectives and can be adjusted; it shouldn't become an extra confirmation threshold.

A 2,000-character example: A chapter can focus on completing a single confrontation.

| Section | ~ Han Characters |
|---|---|
| Situation & Pressure | 300 |
| Main Action & Confrontation | 1,200 |
| Result & Aftermath | 500 |

This is an example of allocation weight, not fixed proportions or structure for all chapters.

- When an outline commits to multiple transactions, key character appearances, and relationship shifts, reduce this chapter's task load or propose splitting/merging.
- Preserve the motivation, process, and outcome of main actions.
- When modifying a confirmed outline or window, follow the original revision process. Don't auto-split chapters or pad the lower bound artificially.

Constraints are graded by source: Author explicit requirements and established facts form hard boundaries; recommended techniques are soft suggestions; undefined local writing styles preserve free space. Don't automatically upgrade your own proposed rhythm, sentence patterns, or unselected routes to hard constraints.

Long-term tentative/left-open items above aren't final requirements this chapter must complete. When current chapter direction needs something, note the gap; the Director will propose candidates and reuse existing proposals per "Workbench Control." Write only after author adoption. Reference book mechanisms work only as suggested materials; first check current evidence status; don't upgrade original facts, endings, or unadopted branches into this book's constraints.

1. **Read window & volume outline**: `outline/Volume planning/volume<NN>/recent window.md` locks this chapter's task and split/merge relations (consumed/invalidated entries are no longer candidate chapters); the "Direction Selection" subsection in the same directory's `outline.md` takes this volume's `Selected direction` (selected direction) and `Direction excluded` (excluded paths)—its absence means this volume hasn't run multi-directional analysis. Volume outlines can cover multiple chapters by macro phase; in the positioning segment, explain what this chapter picks up and its start/end boundaries. Don't force-write per-chapter titles via auto-matching;
2. **Generate candidates**: Call `novel_new_outline_draft` (Volume,chapter name, body, Quote) to create candidates in the draft area; the body contains two sections—
   - **Positioning segment**: First write these nine subsections in order:
     1. Source window items and split/merge relations
     2. Chapter function
     3. Perspective & focus
     4. Temporal-spatial anchors
     5. Start/end boundaries
     6. Story line & promise distribution
     7. Information boundary
     8. Emotion & rhythm target
     9. **Precondition check result**

     After these nine subsections, add two more:
     - `### The shape of this chapter` (chapter shape): Narrative structure tags (e.g., Reversal to reveal half and leave half / step-by-step boost / Dual parallel).
       - Before writing, read the same section from the last three confirmed outlines in this volume.
       - If fewer than three, read existing earlier outlines; skip if earlier chapters don't have this section. For the first chapter in a volume, go to the previous volume's `Chapter details/` directory.
       - Compare with recent shapes to find unconscious repetition.
       - Repetition can serve this chapter's goal; keep it. Don't force-structure just for variation;
     - `### Direction excluded` (excluded paths): Only inherit paths excluded by the volume outline or explicitly excluded by the author in this session. Mark the start with `(hard)` when content exists. Unselected routes aren't auto-excluded; write"None"(none) when there's no explicit exclusion;
   - **Outline segment**: List narrative units with six fields each—`target` (target), `characters` (character), `time and space` (temporal-spatial), `action/conflict` (action/conflict), `Information disclosure` (information disclosure), `status change` (status change). Copy field names verbatim (fourth item has the slash built-in); inline constraints are graded `[Hard] [Soft]` with no mark = free space;
   - **Two hard requirements** must be included when drafting the candidate:
     1. **Constraint grading**: At least one line in the body must have inline mark `(hard)`/`(soft)`/`[Freedom]`.
        - Place marks in the "chapter function" or unit rows. Don't create a separate "constraint grading" subsection.
     2. **Source citations**: Only three valid forms exist.
        - `Source:<rukuin relative path>@<version>`, e.g., `outline/Volume planning/volume 01/outline.md@1`. Use the current artifact's version.
        - `Source: Customized by the author` (author custom)
        - `Source: Dialogue and Co-creation` (dialogue co-creation)
        - Anchors, line numbers, absolute paths, bare artifact names are invalid.
        - Templates without marks won't pass confirmation;
3. **Revise candidates**: When adjustments needed after commit, use DSH's `edit` to replace unit by unit.
   - Replace one unit or subsection at a time; get old_string as that unit's complete multi-line original text.
   - After editing, read back with `read`.
   - Don't rewrite entire files or repeatedly polish for punctuation-level differences.
   - On confirmation failure with missing fields, only fill the missing units;
4. **Present confirmation**: Summarize positioning and plot points to author.
   - Upon explicit approval, call `novel_confirm_outline`. Parameters: volume, chapter, chapter name,summary, `batch file`.
   - Only pass chapter keys; don't retransmit body.
   - Chapter number must be consecutive with recent window and confirmed outlines. When uncertain, ask author first.

## Fine Outline Phase: Re-entry (Confirmed Outline Re-entry = Revision, Not Re-planning)

- True source has confirmed outline, draft area reappears with candidate = revision flow: after editing candidate, call `novel_confirm_outline` with version auto +1;
- **Confirmed chapter outline errata (typos/small fixes) also follow candidate → reconfirm.**
  - Consumed window entries don't affect confirmation; having a confirmed outline in true source = re-entry.
  - Version +1, parent version points to old version. Don't rewrite back to finalized chapter's frontmatter "outline source version."
  - When only design artifacts are modified, run impact analysis script and report; **no retcon compensation needed**.
  - When main body is affected, use separate proposal or retcon compensation;
- Run impact analysis script before editing for **pre-confirmation impact report**.
  - Script: This skill package's `scripts/impact analysis.mjs`, calculate only (no write). On failure, handle per "Workbench Control" script failure diversion table.
  - Affecting non-finalized downstream are revised in same batch. Revised files listed in `batch file`.
  - **Batch confirmation once, batch `design(chNNNN):` submit once**.
  - Finalized downstream use retcon compensation. When impact scope is too large, split into multiple proposals;
- **Idempotent replays**: Re-run confirmation when true source is placed and candidate deleted = only resubmit, no file rewrite; When tool reports "Committed but not submitted," reroute substitution.

## Materials Phase: Materials Pack (Ten-section fixed structure)

First run materials script `node <resourceBase>/scripts/Material preparation.mjs --book <bookRoot> --volume <Number of volumes> --Chapter <chapter number> --Chapter name <chapter name>` (calculate only, no write; output: full text of ten sections, missing-item list, and volume outline reference candidates). On completion, exit 0; incomplete materials still return normally; only calc errors or runtime exceptions trigger "Workbench Control" script failure diversion. Read the package and complete selection below; then call `novel_assemble_materials` to save to `Draft area/Material package/volume<NN>-<Chapter name>/` (calculation inside writer, idempotent rebuild):

1. Chapter task & confirmed outline
2. Hard constraint forbidden zones completion conditions
3. Current facts & continuity
4. Characters, relationships, places, organizations, rules, objects
5. Temporal position & information boundary
6. Story line promises & threads
7. Recent body connections
8. Writing style [entry slicing] (writing style [entry slices])
9. Tentative items & warnings  
10. Sources & version list

Each section is a **slice, not full text**: Recent body connections = last finalized paragraph of previous chapter + this chapter's closest summary; ledger sections use most recent entries and chapter hits; any section includes full text into the pack with no upper limit or truncation; `Material list.json` (materials manifest) records each section's `word count` (character count); pack records `Total word count` (total count); judge total size accordingly.

- **Re-entry = idempotent full-package overwrite**: Entries are fixed once consumed; updates must not silently invalidate finalized artifacts;
- Return value carries gap lists (outline & source level) and **readiness broadcast**; check each section's completeness per `Material list.json`'s `segment[].integrity` (section[].integrity); These ten sections are declarative organization, **not write barriers**; judge readiness based on your broadcast to author;
- `ok: true` means this calculation or save completed; doesn't mean sections are complete or review passed. After saving, check `dir`, `Status` (status), `gaps`, `readiness` together; normal rebuilds keep expiring excerpts when saving and mark as expired. When save fails, handle per actual cause; don't assume materials written;
- Author self-provided materials in Studio are forbidden from copying body into true-source area; citations only write source paths and versions.

## Selecting Volume Outline Reference

1. View `Outline Reference.Automatic positioning` (auto-located) and `candidate` (candidate). Candidates are original text of explicitly named entries with source ranges; used only for positioning, not auto-selected materials; what this chapter writes is still determined by confirmed outline.
2. When matched, verify against chapter task; when unmatched or outline missing, report first, then read relevant originals via `read`/`grep`. Macro paragraphs can cover multiple chapters; select basis needed for this chapter and explain rationale. Don't fabricate window content; don't mix unselected options.
3. Select selected text using below supplementary flow: set `Purpose: Reference for this chapter's outline` (purpose: volume outline reference), `Nature: Original text` (nature: original); source must be this volume's `outline.md`. Source ranges in candidates can preview; after verifying preview original, save return's operations and hash. Regular selection doesn't require item-by-item author approval.
4. Check `Outline Reference.Registered` (registered) number and validity. Keep records of automatic misses; valid purpose entries only solve volume outline references that are missing; regular supplements don't cancel it; judge semantic sufficiency yourself. Worldbooks or other originals also need regular registration, not just inline in draft messages.

When a chapter truly needs no reference, state honestly and proceed within authorized scope; don't false-sustain by filling missing sections. When original conflicts with outline or needs new direction, go design revision flow. Selected materials must be saved before drafting; recovery and review later use same materials list.

## Autonomous Supplementary Materials

The ten sections form the automatic assembly baseline. When early foreshadowing, relationship changes, or author decisions aren't covered, first read relevant originals, then invoke `novel_assemble_materials` to complete this chapter's materials. Regular selection doesn't require item-by-item re-approval.

1. Pass `Mode: Preview` (mode: preview) and `Supplementary operations` (supplement operations); each operation sets `Action: Setup`, stable `No.`, `Title` (title), `Reason` (reason), `Nature: Original text|Suggestions` (nature: original|suggestion); plus `Source:{ Domain: book | Study, path, departure?, Final trip?}` (domain: this book|studio; path; start line?, end line?). Volume outline selection also carries `Purpose: Reference for this chapter's outline`; other supplements omit this. Relative paths: this book relative to book repository; studio relative to `study room/` in same workspace scope. Don't use indexes or search results to substitute originals.
2. Check the returned `Supplementary preview[].Original text` (supplement preview[].original text). When saving, pass `Mode: Save` (save mode), preview's returned `bill of materials hash` (manifest hash), and bring back `Supplementary preview[].Operation` (supplement preview[].operations) as-is—they already include `source. Read hash` (source.read-hash). Only pass short citations and checksums; don't retransmit originals; don't compute hash yourself.
3. Modify by re-previewing with same number then setting; remove with `{Action: Remove, No.}`. Empty array means keep (retain), not clear. Removed items no longer registered; attached can't be read into model again.
4. Regular rebuild retains selected excerpts.
   - When source expires, list conflicts, attachments damaged, read/preview per prompt, and explicitly set or remove.
   - Don't manually edit lists or attachments. Don't quietly overwrite old bases with new sources.

Supplements and ten-sections coexist in same `Material list.json`; snapshots in `supplement/<No.>.md` (supplement/<number>.md). Count, origin, line range, hash, nature, and count all in list; supplementary originals veridical, suggestions not treated as fact. When scope reduction needed, Director adjusts explicitly; don't secretly truncate during drafting or review.

## Artifact Contract

| Artifact | Path | Attribute |
|---|---|---|
| Candidate outline | `Draft area/Chapter details/volume<NN>-<Chapter name>.md` | Draft area; frontmatter `Status: Candidate` + version field + `Source cited` (confirmation hard threshold; missing or invalid reports "Source citation is missing or invalid"—source citation missing or invalid) |
| Confirmed outline | `outline/Volume planning/volume<NN>/Chapter details/<NNNN>-<Chapter name>.md` | True source; `Status: Confirmed`; can only be written via `novel_confirm_outline` |
| Materials pack | `Draft area/Material package/volume<NN>-<Chapter name>/` (ten-section filenames `NN-Section name.md`, two-digit index; plus `Material list.json`) | Manifest: machine-state JSON, `schemaVersion: 1`; pack status belongs to cycle family |

## Off-limits

- Status values take from artifact family; don't invent synonyms: Candidate outline and confirmed outline's `Status` (status) belong to artifact family (candidate/Confirmed); Materials pack status belongs to cycle family (Assembling in progress, all sections are available, some sections are missing, conflicting, expired, and consumed—Assembling, section-complete, section-incomplete, conflict, expired, consumed; Duan Qibei/Duan Youque only mean sections missing or present; whether ready to write you judge after broadcast); Volume plan items belong to planned family (Confirmed/Tentative/Leave blank—confirmed/tentative/left);
- Involving unwritten chapter direction changes: output suggestion draft first; don't directly overwrite volume plan and worldbook;
- Draft area artifacts can be discarded or rebuilt; iterate boldly; Report status and section gaps accurately; don't disguise "ready";
- Directions settled at volume outline level: outlines inherit volume outline selected directions and author's explicit exclusions; don't alter directions arbitrarily; when changing needs separate proposal. Chapter shape is per-chapter choice; doesn't need external approval.


## Thread ledger snapshot (before the next volume outline)

Before writing the detailed outline for the next volume, generate a thread ledger snapshot (open, closed, abandoned threads: name, status, chapter, embedding point). Use `threadLedgerSnapshot` (or the `thread-snapshot` CLI). Closed and abandoned threads are loaded as a compact index (name, status, chapter, embedding point) instead of full text.

The new volume outline must reference this snapshot by name and chapter range. Every thread in the snapshot must be either carried forward, closed, or explicitly abandoned with a reason. No thread is dropped silently.


## Token spend in the materials pack

- Recent body connections: use only the last paragraph of the previous chapter plus recent chapter summaries. Do not inline full chapter text.
- Outline references: load only candidate excerpts and source ranges. Do not load the full volume outline.
- Re-entry: reuse cached slices when the manifest hash is unchanged. Rebuild only changed slices.
