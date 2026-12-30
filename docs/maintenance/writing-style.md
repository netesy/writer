# User documentation writing standards

`docs/user` Write according to the following English cultural abbreviation rules. The goal is for readers to follow steps step by step, use only one name for the same thing, and see warnings before risky actions. Do not declare ASD-STE100 coverage ratio.

Check script `scripts/release/style-check.mjs` Do a sentence length and terminology check. it is not STE Compliance Score.

- It reads the "Don't Write" column and the "Synonym Groups" table of the "Glossary" of this article.
- `pnpm docs:style` out docs/user report.`--skills`,`--tools` Check skill and tool output separately,`--all` Check them all.
- `--check` Do access control: each file must not be compared `scripts/release/style-baseline.json` Regress. Compare three items: sentence length target rate, number of required intensity words,CJK The number of half-width punctuation points between.
- When the required intensity words (strictly prohibited, never, forbidden, must not, always, must, must) are reduced, the access control fails. When it is really necessary to relax the `scripts/release/style-exceptions.json` Register exceptions and state reasons.
- Glossary forbidden words, in tool output `Error:` and `(Bnumbers`, failed directly.
- exceed 80 Word sentences, mixed synonyms, more than 6 Sentence paragraph, only prompts, does not fail.
- Run after improved content `--update-baseline` Update baseline. The baseline is not updated when strength words or the achievement rate decrease.

## Terms adopted

### 1. One word has one meaning

Only the names in the glossary are used for the same thing.

Before rewriting (`editor.md`): Let’s go back to the main dialogue of this book.

After rewriting: Return to the main conversation of the book first.

### 2. One step, one action

Operations are written as a top-level ordered list. An item does only one action and begins with a verb. Two actions performed at the same time can remain in the same sentence.

Before rewriting: Paste the logo in the input box of adding a plug-in, check the package name, version and source in the preview, and then confirm the installation.

After rewriting:

1. Paste the installation ID in the "Add Plug-in" input box.
2. Check the package name, version and source in the preview.
3. Confirm installation.

### 3. Put the conditions first

Write the conditions first, then the actions.

Before rewriting: Check whether the tool execution result actually appears on the interface; if not, you can ask to use the tool again to read it.

After rewriting: If the tool execution result does not appear on the interface, the workbench is required to use the tool again to read it.

### 4. Write visible results at each step

The result begins with "When successful," and is written in the same step.

Before rewriting: Create a book warehouse after confirmation, and then select this book.

After rewriting:

1. Confirm the idea.
   On success, the workbench creates the book warehouse.
2. Choose this book.
   When successful, you can see the book title, book id and current design status.

### 5. Warnings and cautions are placed before steps

Write what you want to avoid first, then why. Use when your work will be lost, your credentials will be revealed, or you will incur irrevocable charges. `[!WARNING]`. It will damage the configuration or cause rework, but it can be used when it can be restored. `[!CAUTION]`.

Before rewriting: read the specific reason when it fails; do not send "ignore error and continue" repeatedly.

After rewriting:

> [!WARNING]
> Do not send "Ignore error and continue" repeatedly.
> When it fails, read the specific reasons first. Sending again will not fix this step and will continue to incur charges.

### 6. Soft upper limit on sentence length

The step sentences should be no more than approximately 40 words, the explanatory sentence should probably not exceed 50 words. Access control is calculated based on the length limit of each type of sentence, and then combined into the document's compliance rate. Compared with the submitted baseline, there is no unified 80% Threshold.Markdown The text of the table is included in the explanatory sentence; the inline code and quotation mark content are each included in a placeholder word. The original text of commands, package names, and errors in the tool output are counted as they are, and there is no hard upper limit for single sentences.

Tool output usage TypeScript Syntax parsing, checking runtime strings (including message constants). The banned word check is not limited to six characters, and English incorrect prefixes are also checked. Type literals, property names, import paths, and direct comparison values ​​are not output.

Exceptions must be provided `file`,`check`,`from`,`allow`,`reason`.`from` Fixed to the original baseline when the exception was approved,`allow` It is the amount of regression allowed this time; updating the baseline will not reset the amount. proportional use 0 Arrive 1 Use non-negative integers for numeric values, intensity words, and format numbers. Only one exception is allowed for the same file and the same check.



### 7. One topic per paragraph

One paragraph at most 6 sentence. The conclusion is placed at the beginning of the paragraph.

Before rewriting: Put installation, configuration, book creation and recovery into the same paragraph.

After rewriting: First use a paragraph to explain that this page only talks about installation. Configuration, book creation and recovery are put into subsequent sections respectively.

### 8. use active voice

Use the word "being" sparingly and avoid double negatives. When a noun is used with a modification, it does not exceed 3 One, take apart the long trim.

Before rewriting: The key is handed over to the host credential service for safekeeping and will not be written into the work file.

After rewriting:DSH Put the key into the credential service. This key does not exist in the work file.

## relaxed terms

- No English controlled dictionary is used. The terms used are subject to the glossary of this article.
- Sentence length is not a hard upper limit. Tables, commands, package names, and error text can remain intact.
- English articles, verbs -ing The other form clauses are not used in English.
- Interface text, error messages, codes, commands, and examples sent to the workbench are all retained as they are.

## English rewriting checklist

When rewriting skills, prompt words, or tool output, check the following items one by one. 8 item. The inspection script only measures sentence length, terminology, intensity words and half-width punctuation, but not semantics. The following items must be checked by a person.

- [ ] **Fidelity**: First understand the original meaning, then simplify. Facts, conditions, negations, ranges, exceptions, sequences, comparisons, values, units, and identifiers are all preserved. If there is no basis, the reason, frequency, mechanism or operation will not be supplemented.
- [ ] **executor and verb**: Write clearly who does what, using direct verbs ("check the log", do not write "check the log"). When the original text does not specify the executor and the context cannot be determined, the executor is not specified.
- [ ] **One sentence, one thing, the conditions come first**: Each sentence expresses only one action or one main judgment. The necessary conditions are written before the action, such as "Only delete the source file when the backup is completed and the verification passes." When splitting the sentence, keep "and / or / only if / Unless". Don't write conditional requests as unconditional commands.
- [ ] **Risk first**: Risks and prohibitions are written before relevant operations. Preserve severity, occurrence conditions, and likelihood. Security restrictions must not be removed for brevity. If the original text lacks necessary safety conditions, indicate the absence and do not make it up.
- [ ] **Requirements strength and confidence remain unchanged**: "Must / "must not" "should" / Suggestion" "can" "possible" / Usually / Confirmed" has different meanings. Don't change "should" into a mandatory command, and don't change "may" into a necessity. "Strictly prohibited", "never" and "never" must not be weakened into "don't" or "don't". Delete duplicate moderators only if they are synonymous and no information is lost.
- [ ] **accurate wording**: Use accurate, commonly used words. Keep necessary professional terms and explain them according to the readers' needs. Don't replace names with specific technical meanings for colloquial use. Keep "already / are / will / "Zeng" and other time, status and uncertainty information.
- [ ] **paragraphs and order**: A paragraph only talks about one topic. Multi-step operations are listed in execution order, and parallel conditions maintain the original combination relationship. Sentences that are too dense will be split first, but there is no mechanical word limit, and English semicolons can also be used. Precision takes precedence over short sentences.
- [ ] **No judgment**: Delete clichés without information. Do not rewrite unquantified evaluations (such as "reasonable" and "relevant") into newly compiled indicators or criteria. When the original text is unclear, retain the ambiguity and point out areas that require clarification from the author.

This list is adapted from [asd-ste100-zh-skill](https://github.com/timwhitez/asd-ste100-zh-skill) "English rewriting rules", according to MIT Licensed use:

> Copyright (c) 2026 Dustin Yuchen Teng
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## share Markdown Agreement

These writing methods are in GitHub remain readable. The site will additionally render prompt boxes, sample speech bubbles, step bars, buttons and legends.

| content | Writing method |
| --- | --- |
| Instructions, tips, important, warning, attention | `> [!NOTE]`,`> [!TIP]`,`> [!IMPORTANT]`,`> [!WARNING]`,`> [!CAUTION]`. Mark a separate line and start the text on the next line |
| Example phrases to send to the workbench | Ordinary quotation block, do not add `[!…]`. The content is the original words sent to the model, do not rewrite them |
| Operation steps | Top-level ordered list, one action at a time. It can be seen that the results are written in the same item, starting with "when successful," |
| Shortcut keys | Inline code such as `` `Ctrl+K` ``,`` `Esc` `` |
| screenshot | Make it a separate section and put only one picture.alt text written as legend |

`[!WARNING]` For operations where work may be lost, credentials compromised, or irrevocable charges incurred.`[!CAUTION]` Used for operations that may damage the configuration or require rework, but are recoverable. Both are placed before the corresponding step.

unknown `[!…]` type will fail the site build. Do not use ordinary quotations except for examples.

## Glossary

| Terminology | meaning | don't write | Remarks |
| --- | --- | --- | --- |
| DSH | DeepSeek Harness Desktop, run Writer host program | host | The fixed term "host version" can be retained. The original text of the interface "Refresh the host model list" remains in quotation marks. |
| workbench | Writer Writing workbench plug-in overall | — | "Writing Workbench" appears for the first time |
| main session | The main conversation session corresponding to the work in a workspace | main dialogue | The original text of the interface is "Main Session" |
| master control | The master responsible for scheduling in the main session Agent | Lord Agent | The original text of the interface is "has been handed over to the master" |
| workspace | The work root directory selected by the session, which can contain multiple books | Catalog of works | Write the workspace when selecting or creating this root directory |
| subagent | An agent that controls dispatch and performs drafting, review, or polishing in an isolated context | son Agent,Subagent | Skills, prompt words, and tool output also use this name |
| Author approval | The author’s clear position on the content of the report | Author agrees | It means "approval" is used when the author expresses his/her position. "Confirm" is only used for confirm Tool-like actions, such as confirming details |
| Pending package | A set of files in the final preparation directory awaiting the author's decision | — | Don’t abbreviate it as “final package” |
| special tools | written into the true source area novel_* Tools | Book storage writer | When denying writing to a file tool, indicate the corresponding dedicated tool |
| book warehouse | Table of contents of a book, containing `work contract/contract.md` | — | Don't turn the bookstore into a workspace. A book is a bookstore |
| review | Check the operation of the text by dimension at one time, including comprehensive review, card review, and fingerprint review | — | Unlike "audit", do not interchange |
| review | The review stages in the chapter process, as well as review records and review conclusions | — | Unlike "review", do not interchange |
| Troubleshooting | Locate and fix problems | Troubleshooting | Link text also uses this name |
| Finalize | Chapters archived after approval by the author.The verb also uses "final draft" | — | "Draft has been generated" and "Clicked to approve" do not mean finalized |
| Discovery | Read the individual questions given | — | |
| profile | DSH A combination of plug-ins and settings | — | Keep it in English and be consistent with the interface |

## Synonyms

The same concept can only be written in one way in one file. When the checking script finds that the same file uses two or more writing methods of the same group, a prompt will be given.

| concept | Writing in the same group |
|---|---|
| Author approval | Author approval, author approval, author approval, author nod |
| return | Return, fight back, reject and rewrite |
| report | Report, report to the author, report to the author |
| candidate | candidate draft, alternative draft |
| Discovery | Discovery items, problem items, review problem items |
| book warehouse | Book warehouse, library catalog, works warehouse |
