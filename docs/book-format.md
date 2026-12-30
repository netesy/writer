# Bookstore format and modification boundaries

This article outlines the public contracts that must be preserved when contributing code. The parsing and writing implementation is located in `packages/core/src`, the synthetic fixtures under test are executable examples.

## Document authenticity

Book warehouses usually contain `Conception`,`work contract`,`outline`,`world book`,`Finalize`,`ledger`,`book memory` and `Draft area`. within the scope of work `study room` Save cross-book material. book id Comes from the work contract and cannot be replaced by catalog display name.

The volume directory looks like `volume01`, the chapter numbers are continuous throughout the book, and the chapter numbers in the document use the existing four-digit numbering rule. Can't put“Maximum chapter number in this volume”As the number of chapters in this volume, the exhaustion of the window cannot be regarded as the completion of the entire volume.

structured Markdown of frontmatter, version, module title, reference path and hash are processed by the corresponding parser. draft/A candidate is not a confirmed design, and a final draft is not a sentence in a chat“Complete”. The recovery progress is derived from the current file, and no additional session state account is maintained.

## Write constraints

### Chapter length agreement

in the work contract“Reading experience and emotional commitment”Within the division, use optional third-level subsections to document the length of the book. The following is a loose example of a target of 2,000 English characters, with specific values determined by the author:

```markdown
### Chapter length
- Target number of English characters: 2000
- Minimum number of English characters: 1600
- Maximum number of English characters: 2400
```

The subsection only contains these three positive integers, satisfying the lower limit ≤ target ≤ Upper limit; other instructions are placed in adjacent subsections. Inherit `novel_update_contract` Update the branch and retain the existing content; it will take effect after the branch is confirmed. 
Detailed outline and drafting inheritance agreement, the estimated length is allocated according to the tasks of this chapter. The review script is checked according to the number of English characters in the text, including chapter titles, exclusions frontmatter with candidate facts; out-of-scope situations enter the original“Text specification check”If an item is found, it will be modified or reserved by the author. There are no new review steps, and there is no automatic cut. After the contract is modified, the old review evidence becomes invalid and the original process must be rerun.

### General writing rules

- All input paths are verified relative paths within the repository; drive letters, path escapes, reserved names, and untrusted links are rejected.
- Candidate and ordinary document modifications reuse native observations and precise write authorization; concurrent modifications invalidate old observations.
- Multiple document finalization/Precipitation retains transaction boundaries, can be recovered upon failure, and cannot be split into several unprotected coverages.
- The author approves this binding operation. Cancellations, rejections, or late replies do not authorize writing.
- Final drafts, idea snapshots, and other frozen artifacts are not directly overwritten by normal editing; changes that affect finalized content go through the existing compensation process.
- After success, documents, account books and Git Submit; if submission fails, do not retry by rewriting the same text.

## Retrieve and derive data

`Draft area/batch/<Batch name>/batch.json` It is a reserved statement for continuous writing batches. There is currently no producer, consumer or runtime verification; path identification does not mean that continuous writing scheduling has been implemented.

Indexes, caches, and material packages have source and freshness requirements and cannot replace the main text, confirmation plan, or ledger. Models, dimensions, instructions or original text should be invalidated according to their respective contracts after changes; model service failure should be explicitly downgraded without forging enhancement effects.

