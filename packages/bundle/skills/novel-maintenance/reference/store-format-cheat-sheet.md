# Repository Format Quick Reference

This reference explains common field structures, version meanings, and read-only environment troubleshooting. It is not a full book-repo template. Fields correspond to current parsing rules; whether a book is healthy still depends on the book's read-only checks.

When checking formats, read this reference; when checking ownership, read the target book's actual evidence. Do not read other works to find a format sample, and do not fill the current book with example values, another book's identities, or generic templates.

## Draft Identity and File Name

The following is a fictional example representing the fourth draft of chapter 17, volume 2. The numbers and chapter title are not this book's defaults.

Path: `Draft area/draft/volume02-Night talk on the bridge/manuscript4.md`

```markdown
---
identity:
  volume: 2
  Chapter: 17
  Chapter name: Night talk on the bridge
version: 4
parent version: 3
role: Manuscript to be reviewed
selected: true
---
# Night talk on the bridge

This position shows only where body text would go; it is not body text to write.
```

Identity may also use a valid inline mapping with the same meaning:

```yaml
identity: { volume: 2, Chapter: 17, Chapter name: "Night talk on the bridge" }
```

| Field or position | Meaning |
| --- | --- |
| `identity.volume` | Positive-integer volume number; must match the volume directory |
| `identity.Chapter` | Positive, continuous whole-book chapter number; does not restart at 1 per volume |
| `identity.Chapter name` | This chapter's name; must match the corresponding path and evidence |
| `manuscript4.md`, `version: 4` | Draft number and content version; cannot be used to infer the chapter number |
| `parent version: 3` | Content-version relationship; unrelated to chapter order |
| `role: Manuscript to be reviewed` | This draft's purpose; does not prove review completion or chapter settlement |
| `selected: true` | Selected-draft marker; does not represent review or finalization approval |

Normal draft roles use `draft` or `Manuscript to be reviewed`. The drafting staging path is `manuscriptN.Under drafting.txt`; staging does not mean complete delivery. Original drafts may also contain `Generate module`, `Source snapshot`, candidate facts, and author extensions — do not delete them just because they are absent from the example.

## What Each Version Number Means

| Name | Meaning and reporting |
| --- | --- |
| Plugin version | Installed software version, e.g. 0.0.1 |
| `work contract/contract.md`'s `Bookstore format version: 1` | This book's current format marker; written when the book is created |
| Draft/outline `version/parent version` | Content-revision relationship |
| Receipt's `schema` | Local maintenance evidence protocol number; not the book-repo format number |

A missing `Bookstore format version` should be reported as "unlabeled" — not that it defaults to zero or one. A format marker of one does not guarantee the whole repo is healthy. Report actual commit status, format check, and retained unfinished items separately.

## Read-Only Git and Environment Troubleshooting

First record the specific error returned by the tool, then use the terminal tools available in this session. The two commands below query only version and parameter support; they do not read or modify commit state:

```sh
git --version
git --no-optional-locks --no-lazy-fetch --no-pager -c core.fsmonitor=false -c log.showSignature=false --literal-pathspecs --version
```

`--no-lazy-fetch` has been available since upstream Git 2.45. A clear `unknown option` error is the only basis for concluding the parameter is unsupported; the conclusion cannot be drawn from macOS or Windows alone.

When you need to verify which executable the current terminal found, use one of the following, chosen for the actual terminal:

```sh
# Common shell on macOS or Linux
type -a git
```

```powershell
# Windows PowerShell
Get-Command git -CommandType Application | Select-Object Source
```

These results represent only that terminal environment. If the plugin still reports the capability unavailable, a successful terminal result does not prove the fault resolved; record both differences and continue verifying DSH's actual runtime environment. A successful version command does not prove commit history is readable, so do not run `status`, `log`, `show`, or `hash-object` without the safety parameters.

Continue to use the maintenance tool's checked results for repo state and history proof. When capability is insufficient, current book documents can still be read, but missing Git proof cannot be filled in as "committed" or "uncommitted". Do not update Git, modify PATH or Git config, delete hooks, fetch objects, or open a writable database to experiment. Do not output the full environment variables or full Git config; report only information relevant to this fault.

## Files and Related Evidence

- Start from tool-reported paths and distinguish missing, parse failure, type mismatch, and changes during read. An unreadable file is not by itself sufficient proof of content corruption.
- When comparing drafts, directories, confirmed outlines, and finalizations, keep each side's original fields and data types. Identical body text or similar chapter titles cannot substitute for unique ownership evidence; when a contradiction is found, state the contradiction — do not auto-select one to overwrite another.
- `.DS_Store` is usually Finder metadata. Only a standalone regular file named exactly `.DS_Store` is ignored by the current read-only check. Directories, symlinks, and hard links with that name are still reported. Older versions may treat it as text; record the plugin version and actual error first, and do not ask the author to delete it repeatedly.
- Hashes and statuses in receipts and lists are original declarations. Whether they match the current files or the same batch's historical commit is determined by what the tool actually verifies; the Director (lead agent) must not rewrite these fields to "restore consistency".

## Boundaries for Using This Reference

Body text, versions, sources, rulings, and author extensions follow the actual files. Maintenance tools execute only the scope listed in their previews; the Director (lead agent) does not rewrite files by following examples. Drafts still do not enter Git, and later author changes cannot be overwritten by old receipts.

Material lists, review records, prep packs, and receipts are maintained by their own tools; this reference provides no empty shells that can be hand-written in their place. When sources change, re-verify per impact and report; do not change hashes to reuse old approvals.