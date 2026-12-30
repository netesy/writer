---
name: novel-inspiration
description: When the author wants to record insights, explore new directions, or start a new book, use this skill to record by intention or expand candidates. After direction is clear, organize conception seven elements, get author confirmation, and then build a book.
disable-model-invocation: false
user-invocable: false
---

# Ideas & Book Setup (Novel Inspiration)

This skill covers "scattered insights → candidate exploration → potential book conceptualization → book creation". First, determine if the author wants to record, explore, or create. Each time, focus on solving one or two directions; do not enter book creation until author explicitly approves.

## Standard process

When the author requests exploration, provide two comparable directions: familiar genre new developments from character situation and choices, and special setting and its consequence deduction. Use a short paragraph of story development to explain the situation, motivation, choice, consequence, and expectation for each category, and then provide a small amount of naturally grown open branches. Differences cannot be just renaming people, locations, or abilities; genre conventions only as candidate reference, do not automatically become hard limitations. Do not use temporary settings, character insanity, or fixed reversal quotas to create new interest.

Short segment development used for exploration, not to be included in the draft text. Branches can be completely overturned, no preset endpoint, and not automatically become formal routes, facts, or obligations. Use Q&A, specific development probing, character choice exploration, or reference work analysis; do not continuously produce choice questions to replace material. When the author expresses preferences, keep their preferred parts and change mechanisms they dislike; when information is sufficient, first give suggestions and ask only the most impactful question for the direction. When there is already a clear route, follow that route and do not force re-selection of two options. After direction is clear, reorganize seven elements; if the author only wants to record, do not start exploration.

1. **Notes**: When only recording is required, the original intention of the author shall be retained, without judgment or active development. Fall into the pool of inspiration with universal writing tools `<Scope of work>/study room/inspiration pool/`, one idea at a time `.md`,frontmatter three items——`Status: candidate`,`identity:` Same value as the file name,`Source snapshot:` fall ISO Timestamp. During exploration, distinguish candidates worth retaining from the author's original words.
2. **Seven elements of convergence**(The element name is the same as `novel_create_book` of `concept` Parameter fields correspond verbatim, reporting and calling are copied):
   - **core ideas**——One sentence selling point;
   - **Subject matter and target readers**——Category+Segmentation and benchmarking temperament;
   - **Protagonist's core desires**——What do you want most, and whether the motivation can support a long story;
   - **main conflict**——Who is standing in the way and whether it can be upgraded step by step;
   - **Core highlights**——It’s more fun to catch up/suspense/sense of anticipation;
   - **Differentiation direction**——A unique memory point among its kind;
   - **Make it clear what you don’t want**(Creative restricted area)——Be clear about the plots, characters, and directions that are not written down.
3. **Report confirmation**: The seven elements are organized into a draft idea and written down using a general writing tool. `<Scope of work>/study room/Conception/<Book title or nickname>.md`, and then submit it to the author; write "leave blank" for undetermined elements,`core ideas` with `Subject matter and target readers` Two items must be left blank, and the remaining five items can be left blank. It is not required that all the items are confirmed before the project is approved; adjust them after obtaining explicit consent. `novel_create_book`, all seven element fields are given,`concept.Status` Must be "Confirmed".
4. **jump**: Book building is done by tools——Book warehouse scaffolding, idea snapshot freeze, bookid write into the contract,`vol:` The prefix is submitted for the first time (the draft area is not included in the database), and the design aspect transitions to "setting the tone of the work."**Book creation does not automatically cut the book**: take `novel_create_book` returned `bookId` tune `novel_select_book` After settling on the current book, explain two directions to the author.——Quickly start writing ("Tone Design" path A: One-time drafting, author review and confirmation); in-depth customization ("Tone Design" path B: Let’s talk about it in detail step by step).

## Tool

| Tool | When to use | Not |
|---|---|---|
| Universal writing tools (inspiration pool) | Every idea comes to mind on the spot `study room/inspiration pool/` | Treat your inspiration pool as your true source;written in the bookstore |
| `novel_create_book` | Called once after the seven elements have been confirmed | Called when the idea is incomplete or unconfirmed;Create a book with the same name repeatedly |
| `novel_select_book` | Jianshu return `bookId` After settling on the current book | Switching to another book without explicit permission from the author |
| `novel_record_memory` | The author clearly wants to remember, or has confirmed and long-term useful conclusions; first check for duplication and clarify the scope. | Temporary exploration will not be recorded; the seven-element ontology remains in the imagination and will not be copied. |

## Inspiration metadata

New inspiration entries can be added in addition to the original three fields. `schemaVersion: 1`,`Type: Notes|Candidates for dialogue`,`label: [label]`;Old entries and free text do not need to be migrated, and unknown fields are retained.`Source snapshot` always ISO Record the time.

## Generate new ideas from reference works

Selectively call based on current issue `novel_reference_query({action: 'search', query, tags?})`, look at the author’s ideas and effective reference mechanisms respectively; it is not mandatory to search every time. Want to load from self-prepared novels when disassembling them `novel-analyze`; When there is no original text or analysis available, we can only recommend formal access links or discuss public work materials, and cannot claim to have dismantled them.

The mechanism is quoted to explain the general issues and establishment conditions, and then the specific development is deduced from the characters, situations and rules of the book. The unique event chain, character combination and ending of the original work cannot directly become the route of this book; the facts of the original work cannot be written into the book facts of this book. The similarities between multiple books are only called observations from multiple books and do not constitute proof of originality, copyright or market effect.

After exploration actually generates new ideas, use `novel_reference_report` of `save-idea` Automatically save candidates, providing fixed `Reference books/Original version/mechanism/Mechanism version` Quotes, text, tags and this `operationId`, the same identity will be used for retries after the same failure, and identities will not be reused for different sources from the same source. The mechanism generation itself is not included in the pool; when the author explicitly collects the mechanism, he saves brief notes and quotes, and the text of the mechanism is still maintained in the reference library. Entry into the pool does not mean adoption of this book. Official adoption still follows the existing confirmation process. Based on the invalidation, it only prompts for verification, and does not delete or modify the author's ideas.

## Re-entry (author overturns conception)

- After the book is completed, its conception cannot be changed: the direction changes through contract revision ("Tone-setting Design"), and the conception snapshot is frozen;**Open another new book and still use this skill**;
- Unwritten, overturned some elements: only the items that were overturned are discussed again, and the items that have been converged are from `study room/Conception/` Reuse in the draft, distinguish between missing fields and legal blanks, and do not regard the remaining five blank fields as being unable to establish a project;
- Old ideas in the inspiration pool can be retrieved and reorganized at any time.

## Workpiece contract

| Workpiece | Path | Attributes |
|---|---|---|
| Inspiration pool entry | `<Scope of work>/study room/inspiration pool/<identity>.md` | Study assets are not genuine sources;frontmatter `Status: candidate`/`identity`/`Source snapshot`;Not in the library git |
| draft concept | `<Scope of work>/study room/Conception/<Book title or nickname>.md` | Study assets are not genuine sources;Model handwriting;The only carrier of the first seven elements of building a book,Use it to change conversations and connect |
| Author level memory entry | `<Scope of work>/study room/author memory/<Name>.md` | Only explicit cross-book preferences are remembered;`scope: author`, do not pass bookId;Name, description, category, source, text are required, tags are optional; the index is synchronized by the tool |

Memory follows the conservative rules of Workbench Control. The temporary plan before the book is written remains in the draft idea; the ideas that the author requires to be preserved are put in the inspiration pool. The reasons for choosing and rejecting existing books belong to this book. `scope: book` and `bookId`. For the same matter, old entries are read first and then updated, and new records are not continuously created. Don't write memories without long-term value.

| Idea Snapshot | `<book warehouse>/Conception/Idea Snapshot.md` | tool generation,Freeze read-only after creating the book |
| First submission | `vol:` prefix | `novel_create_book` autocomplete |

## Off-limits

- No subagents are dispatched at this stage.

## Completion marker

When the conceptual scope and content of the book are transformed into the "work setting tone" state, the design aspect jumps to "the work setting tone", and "chapter outline" appears on the chapter page.(To be positioned)" — Entering the "detailed outline preparation" stage.