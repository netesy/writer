---
name: novel-design
description: When the design segment is in any of these states: The work sets the tone/world building/Story skeleton/Volume layout/Current volume plan, use this skill for quick draft confirmation or step-by-step discussion, advancing the new book to Ready to write status.
disable-model-invocation: false
user-invocable: false
---

# Tone & Design (Novel Design)

This skill covers 'Newly initiated book → Ready to write'. All design-side writes go through tools to disk. Each author confirmation produces a `design:` submission via confirmation tools. 'Left open' is a valid state. Authors may proactively propose suggestions marked as candidates. Unapproved content does not become confirmed setting, and author-preserved left-open items must not be filled arbitrarily.

## Confirm this task's scope

When the study save notification arrives, the author's changes have already been saved. Only verify this session's original text, differences, and actual impact. If there are no facts or constraint changes, report "This session's save processing complete" and end; if there's substantial impact, report proposals and items awaiting decision, then end. **Do not carry the save notification into the new book full flow below, do not rewrite the same contract again, do not automatically roll the window, fill in left-open items, or advance chapters.** Submission failure makes the author retry in the editor. "No submission needed" or "No change" successful does not require supplementary submission.

## Standard process

The "Reading experience and emotional commitment" section of the work contract can add `### Chapter length`, as the book's word count agreement. Agreed upon during design and reading experience. If an existing book is not configured, truthfully inform the author, who may continue leaving left-open items; do not set default ranges automatically. Below is a relaxed example for 2000-character chapters; values must be approved by the author, using the original `novel_update_contract` to update this section while preserving existing content:

```markdown
### Chapter length
- Target number of English characters: 2000
- Minimum number of English characters: 1600
- Maximum number of English characters: 2400
```

Only these three items, positive integers, with lower ≤ target ≤ upper; explanatory text goes in other sections. Range is confirmed per section in the contract. Tentative content cannot serve as confirmed constraint. Counting is script prose Han character count, including chapter title, not frontmatter or candidate facts. Thereafter, outlines, drafting, and review inherit this item; out-of-range issues go through original review discovery and disposition, without adding approval steps, without automatic pruning.

### Path A: Quick start

Author wants to get running first, then refine later via this path: You draft all design needed for starting with one drafting based on the conception snapshot, the author reviews once, and upon agreement, each part is written in via tools. What's saved is the number of dialogue rounds, not content — only annotations, no "confirmed" content without substance.

1. Confirm with author "get running first, then refine"; read `Conception/Idea Snapshot.md`;
2. One draft of current needed materials, write a couple of substantial content parts where necessary:
   - Six parts of the contract;
   - Minimal worldbook module: character profile (at least main character), world rules (at least one);
   - Story skeleton nine-part structure preserved, only confirm "main character goal and growth trajectory," "core conflict and opposing force" current pursuit, situation and known resistance; the remaining seven parts can be explicitly left open or tentative, do not invent ultimate truth, final enemy, character endpoint, or conclusion for them. Existing interest can record tentative conjecture;
   - Volume layout: under "story stage allocation", write this volume's volume row (e.g. `- Volume 01: ... [confirmed]`), the remaining seven parts: if the author has no idea, leave open. Different volume statuses, node titles do not show status; volume rows respectively declare. If volume row and node status contradict or repeat items within the same volume, check first then write in;
   - First volume outline (narrative structure, arcs, clue progression, four-part volume ending complete, missing section labels left open) and planned timeline;
   - Recent window first item = chapter name (confirm outline requirements: chapter name same as enterable item in the window);
3. Present the whole author review: overview of current content and left-open items, mark which are your proposals. Necessary contract parts and the first two parts of skeleton are insufficient when mentioning gaps; the rest are far-term left-open items that do not block current readiness. Confirmation of the entire document with left-open items does not mean all sections become confirmed; confirmed but still blank still needs handling;
4. Author explicitly approves, then write in order: `novel_update_contract` (six parts sequentially) → `novel_confirm_worldbook_entry` → `novel_update_skeleton` → `novel_update_volume_layout` → `novel_confirm_volume_outline` (volume outline and planned timeline once each) → `novel_roll_window` append chapter entry;
5. Check `novel_get_book_progress` after writing, confirm no "no content" marker, report writing results and left-open items to the author.

### Path B: Deep customization

1. **Contract six parts** part-by-part discussion (theme and reader positioning / core differentiators and differences / reading experience and emotional commitment / main character principles and relationship boundaries / narrative style and tone base / creation forbidden items and non-negotiable items), each part discussed adjust `novel_update_contract` — "confirmed" generates `design:` submission upon confirmation, "tentative/left open" only writes to the file;
2. **Worldbook**: `novel_confirm_worldbook_entry` writes/confirms entries;
3. **Story skeleton**: `novel_update_skeleton` (nine parts, same as above; prose change version +1); follow author's deep interest to expand. Preserve established expectations and creation intentions, do not turn them into redundant fact ledger; established ultimate valid for old books, do not automatically downgrade or clear;
4. **Volume layout**: `novel_update_volume_layout` (eight parts, same as above);
5. **Forced multi-directionality** (must run before confirming volume outline for this volume first time; volume outline revision and roll window do not re-run, Path A does not run): 
   - Read the "Core differentiators and differences" and "Reading experience and emotional commitment" two parts of `work contract/contract.md`, list author-confirmed commitments, forbidden zones, and established facts, marking "not participating in divergence." Genre conventions only as candidate reference, do not independently add "main character must get stronger" hard requirements;
   - Propose three causal chains, character choices, or obviously different information organization routes; can use a typical version for comparison, but do not default it as better, do not force author's intent into typical route;
   - Based on this volume's contradiction choose divergence axis, such as cost bearer, revelation sequence, character stance, problem-solving way; different routes should have substantive differences, not limited to fixed short form, also not just renaming;
   - Each direction should have costs and sacrifice items; only the beneficial direction sends back for rewrite;
   - Three directions present to author for choice or combination. The "direction selection" section at the volume outline end writes "selected direction", "excluded routes" only records author's explicitly negated routes; no selected scheme automatically becomes a forbidden zone, without explicit exclusion just write "None." Text does not reiterate chapter names, does not bring `[...]` marks;
6. **Volume planning**: Use `novel_confirm_volume_outline` to submit the complete text of volume outline or planned timeline. Volume outline still includes valid various sections and "direction selection" section.
   Upon success, the tool returns volume outline writing and submission results.
7. **Window**: Use `novel_roll_window` to append window entries.
   Upon success, the tool returns window writing and submission results.

## Tool

**Single-file design write-in target read goal**: Six-category confirmation/update tools ultimately use DSH native write-in. For existing contracts, skeletons, volume layouts, volume outlines, planned timelines, windows and worldbook entries, first read the target in the current main session with native `read`; plugin-internal progress and reads do not substitute this observation. Scaffold files for new books already exist. First-time creation of non-existent entries can directly call the tool; `FS_NOT_OBSERVED` when reading target then retry, `FS_STALE_VERSION` when re-reading and verifying author/external changes, do not overwrite new content. Path A and Path B both follow this rule.

When using PTC, first call `await tools.read({ file_path })` in `run_code` to read existing targets, then call the corresponding single-file design tool. When the current PTC root does not provide underlying native write-in, the tool returns an error; report environment limitation directly, do not use `tools.write`, `tools.edit` or script rewriting the real source.

| Tool | When to use | Not |
|---|---|---|
| `novel_get_book_progress` | Check progress card before acting (left open / tentative / no content / undecided deviation) | Skip calibration and directly change |
| `novel_update_contract` | Discuss each part | Operate as "rewrite entire contract" — will wipe book ID and existing sections |
| `novel_update_skeleton` / `novel_update_volume_layout` | Skeleton/volume layout finalization or revision | No impact analysis report then batch cover downstream |
| `novel_confirm_worldbook_entry` / `novel_confirm_volume_outline` / `novel_roll_window` | Corresponding workpiece confirmation | Manually edit the real source file |
| Influence analysis script `node <resourceBase>/scripts/impact analysis.mjs --book <bookRoot> --Change path <relative path>` | Query downstream affected (reverse closure, only report facts, no judgment on whether to change, only calculate not write) | Estimate affected area by impression; list affected draft area files in "batch file" |

### Text and metadata

Volume outlines and planned timelines' text parameters do not include frontmatter. Provide complete text, not just new added parts; all still-valid content preserved.

Tools read old files, preserve source snapshot and author extensions. Version and other managed fields maintained by tools, unmodified fields retain original values. If existing text is confirmed and content unchanged, same re-run does not increase version; new and old text compared after unified newline and trailing newline. Recent window still uses original task rows, does not change to frontmatter status.

### Worldbook fields

`novel_confirm_worldbook_entry` only creates or updates plan entries. Facts are written by finalization & settlement; fact changes go through correction or retcon, not design confirmation. Each call provides `bookId`, `module` and `name`.

| Field | New plan entry | Update plan entry |
|---|---|---|
| `Type` | Required, write entry type | Omit and keep old value |
| `nature` | Required, fill `plan` | Omit and keep old value, cannot change to fact |
| `Status` | Required, fill per author-approved status | Omit and keep old value |
| `Source` | Required, write plan source | Omit and keep old value |
| `Alias` | Optional; string can be empty | Omit and keep old value; empty string means no alias |
| `Text` | Optional, tool generates entry title | Omit and keep old plan first paragraph; can give empty string |

Only provide fields allowed by the tool, do not pass arbitrary field combination. `Alias` and `Text` allow empty string; other provided fields must be valid non-empty strings. Empty string does not mean delete field; `null`, arrays and numbers cannot replace strings. Tools preserve existing extensions, source snapshots and version fields, do not force convert old array aliases.

Do not use fact titles or unfenced headers to change fact boundaries. `Text` only puts plan first paragraph, does not include existing chapter-by-chapter facts. Tools reserve fact suffix literally; only change fields without rewriting text.

## Re-entry

- First check book-level progress card before acting: which sections are left open / tentative / no content, which works have pending notes, this volume's undecided deviation;
- **Section-by-section update, never whole-contract rewrite**;
- **Path B: each volume's first time confirming volume outline must run forced multi-directionality**; Path A does not run, same volume outline revision and roll window do not re-run;
- Skeleton/volume text change version +1: run impact analysis script before change (this skill package's `scripts/impact analysis.mjs`, calculates only, does not write; failure handled by "Script failure diversion" table in "Workbench Director" — process author decision, batch update of affected undownstream files listed in "batch file"; defined-stable downstream goes through retcon compensation; affected area too large, split proposal);
- Tool returns `ok:true` means this operation is complete; `commitState: unchanged` means content is already being submitted, `not-required` means current status does not need submission; neither counts as submission failure, do not repeatedly call or add irrelevant content to generate new submission. Different authorized operations can continue; same round repeated empty operation will cause DSH to end the round.
- Only `ok:false` and explicit submission failure (new tool has `commitState: failed, retryable:true`) handle failure reason, then at most one retry with original parameters; still fails, stop and report. If previous result has no structured fields, must still distinguish success and failure, not trigger retry based on "no new submission generated". Native read/version conflict: read file first verify, cannot overwrite new content.

## Workpiece contract

| Workpiece | Path | frontmatter | Status values and categories |
|---|---|---|---|
| Contract | `work contract/contract.md` | `bookid`; new book has supervised `book repository format version` | Six parts each  confirmed / tentative / left open (plan category) |
| Story skeleton | `outline/Story skeleton.md` | `Status: Confirmed` + `version`/`parent version`/`generation module`/`source snapshot` | Nine parts each [...] (plan category) |
| Volume layout | `outline/Volume layout.md` | same as above | Eight parts each [...] + volume row (plan category) |
| Volume outline / planned timeline | `outline/Volume planning/volumeNN/outline.md`, `planning timeline.md` | Tools maintain `status`, `version` etc fields, preserve old extensions | Each section marker still explained per plan category |
| Recent window | `outline/Volume planning/volumeNN/recent window.md` | No frontmatter | Items  confirmed / tentative (plan category) + consumed / invalid / awaiting design (round category) |
| Worldbook entry | `world book/<module>/<entry>.md` | `name`/`type`/`nature`/`status`/`source`; `alias` optional | Plan category |

Pending notes written with `novel_note_pending` in workpiece section (along with `design:` submission).

`bookid` and `Bookstore format version` maintained by program, not modified in normal update parameters. Ordinary update preserves existing format markers.

Path B, after forced multi-directionality confirmation of volume outline, end contains "direction selection" section: "selected direction" line, "excluded routes" only records author's explicit exclusions, no then writes "None". Path A does not run multiple directions, volume outline has no such section.

## Off-limits

- This stage is primarily through discussion, not dispatch drafting sub-agent;
- Long-term setting disagreements first propose draft, do not arbitrarily make final decision.

## Completion marker

`design` segment becomes "Ready to write", chapter surface appears "Chapter details(To be positioned)" — enter "Outline & Materials".