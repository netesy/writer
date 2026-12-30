# DSH Writer · Webnovel Writer v8

**[🌐 Product homepage](https://netesy.github.io/writer/) · [📖 Beginner's Tutorial](https://netesy.github.io/writer/docs/beginner.html) · [Download the official version](https://github.com/netesy/writer/releases/latest)**

> Writer 0.0.1 Supporting **DSH 0.4.0-alpha.2**(No longer backwards compatible DSH 0.3.x;0.3.x please fix 0.0.1,0.2.2-rc.1–0.2.3-alpha.4 please fix 0.0.1, see earlier versions[Version correspondence table](docs/user/install.md#dshCompatibility range and verified versions)).

The installation range is `>=0.4.0-alpha.1 <0.5.0-0`.Writer Plug-in package with DSH `0.4.0-alpha.2` CLI Unified requirements Node.js `^24.22.3 || >=26.13.1`;The desktop version comes with its own runtime (built-in `24.22.3`). Downloadable versions and originals are available as GitHub Release shall prevail.

Based on [DeepSeek Harness](https://www.deepseek.com/harness/) A novel writing workbench. Put conception, setting, outline, writing, reviewing, revising, finalizing, memorizing and exporting into a workflow that can be paused and resumed, and the work is saved as a local file.

**The corresponding version of this article:0.0.1.** Windows First release; please back up important works before use. The model service is configured by you, and calls may incur charges.

[![DSH Writer Project introduction video](docs/user/images/video-poster.png)](docs/user/media/intro.mp4)

> 📹 **2 Quick video in 1 minute DSH Writer**:[Click to play or download the video (1080P/MP4)](docs/user/media/intro.mp4) · [subtitle file](docs/user/media/intro.srt)  
> The video demonstrates the core design concept, the whole writing process closed loop, lossless recovery from broken updates, and the interactive operation of the manuscript editor.

DSH Writer is a local-first fiction writing workspace for DeepSeek Harness. Version 0.0.1 supports DSH 0.4.0-alpha.2 and restores native Markdown preview in the manuscript tab. Preview shows the saved file, including YAML frontmatter and fenced code blocks. Unsaved edits stay in the editor.

**The manuscript can be previewed directly.** open Markdown Manuscript, in **Open method** Select **Markdown**, you can view the saved file header fields and code blocks. switch back **edit mode** Continue editing, unsaved text remains. See details[Editor tutorial](docs/user/editor.md).

## Creative workflow

Writer Split the production of full-length novels into**Work design**with**Chapter closed loop**Two stages, each step has clear source artifacts and Git Submit record:

```
┌───────────┐     ┌───────────┐     ┌───────────┐     ┌───────────┐
│ Inspiration and project establishment │ ──► │ work contract  │ ──► │  world book   │ ──► │ Chapter Outline  │
│ (Open to exploration) │     │ (Setting the Tone and the Forbidden Zone)│    │(characters/rules/location)│   │ (skeleton/Divide into volumes/window)│
└───────────┘     └───────────┘     └───────────┘     └───────────┘
                                                            │
┌─────────────────────────── The creative closed loop of each chapter ───────────────▼───────────┐
│                                                                        │
│   ┌────────┐     ┌────────┐     ┌────────┐     ┌────────┐              │
│   │ Confirm details│ ──► │ Writing preparation│ ──► │ Text drafting│ ──► │ Eight-dimensional reading│ ──┐           │
│   └────────┘     └────────┘     └────────┘     └────────┘   │ (There are items found) │
│                                                     ▲       ▼          │
│   ┌────────┐     ┌────────┐                    ┌────┴──────────┐       │
│   │ Finalized and archived│ ◄── │ Author's verdict│ ◄──────────────────┤ Process revised manuscripts    │       │
│   │(ch:Submit)│    │ (Only access control)│   (All reviews passed)   └───────────────┘       │
│   └────────┘     └────────┘                                            │
└────────────────────────────────────────────────────────────────────────┘
```

## Core design and solving pain points

- **Three-zone governance, true source of discipline**:
  - **Draft area**: Free creation and trial and error, supporting the evolution of multiple draft versions.
  - **True source area**: The work contract, world book, outline, story ledger and book memory are only updated with special tools to prevent setting drift.
  - **Finalization area**: Read only and do not change; correct historical settings and follow the standard compensation process (retcon), the entire process is traceable.
- **Lossless recovery after broken updates, bid farewell to context forgetting**:
  - The creation progress is completely controlled from the book warehouse Markdown actual document vs. Git Submit record derivation without relying on easily lost session chat context. No matter if you stop updating for a few days or a few months, return to the main dialogue and say something“continue”, instantly and accurately locate progress and current to-dos.
- **AI Assisted creation, the author is firmly at the helm**:
  - Master control strictly“Do not ghostwrite the text, do not falsify review conclusions, and do not approve on behalf of the author.”principle. The drafting and polishing of the text is left to Zhongzi's agent; the final decision on the draft and plot direction is always left to the author.
- **Manuscript Editor and Writing Mode**:
  - Visualize selection in place: right click or shortcut key (Ctrl+K) Initiate polishing, expansion, streamlining, continuation or review of comments; in-line suggestions support one-by-one adoption, rejection or revision, and real-time preview of modifications.
- **Eight-dimensional multi-module rigorous review**:
  - It covers eight dimensions: chapter structure, character creation, plot rhythm, world view, theme and mood, foreshadowing and suspense, writing style and text specifications. Combined with deterministic English character count statistics in the main text, it ensures stable quality of long-form serialization.

## Select version

| product line | Operating environment | entrance |
| --- | --- | --- |
| v6 | Claude Code plug-in | [v6 Documentation and installation](https://github.com/netesy/writer/tree/master) |
| v8(this branch) | DeepSeek Harness workbench | [Version release page](https://github.com/netesy/writer/releases/tag/writer-v0.0.1) · [Installation tutorial](docs/user/install.md) |

The installation methods of the two versions are different. There are currently no verified v6/v7 Book warehouse direct migration solution.`v8` is the product line name,`0.0.1` Is the installation package version.

## what can be done

- Gradually converge from open-ended inspirational explorations to work contracts, world books, and chapter outlines.
- Import local TXT/EPUB, progressively analyze reference novels after confirming scope and model services, retaining evidence and mechanisms.
- Generate chapter drafts and carry out the review, revision and finalization process; critical writing is retained for author confirmation.
- Calibrate progress from actual documents, pause and resume, record story ledger and book memories.
- View, edit, and cite material in the study, and browse chapters, story maps, and the status of your writing process for the current session.
- Retrieve finalized content; optionally install embedding/scene/Reorder provider.
- Generate volume summary candidates, check end-of-volume status, and export final collections and source lists.

The main package contains 12 operational skills and 8 A script entry. The embedding provider is an independent optional package, and basic writing does not require configuring the vector service first. Model creation quality, long-form consistency, and cost will vary depending on the model and operation method, and there is no commitment to complete the entire book unattended.

## Get started

> [!IMPORTANT]
> **Applicable DSH version**:Writer `0.0.1` Recommended **DSH `0.4.0-alpha.2`**(Compatibility range `>=0.4.0-alpha.1 <0.5.0-0`);DSH `0.3.x` Please use it regularly `0.0.1`.
> DSH 0.4 will upgrade the workspace storage to v3 and writes in the session log `environment/change` event in 0.4 run in profile and sessions cannot be rolled back directly to `0.3.x` The host is open; please back up the original version before upgrading. profile with a book warehouse, or use a new standalone profile.

1. Install matching **DSH 0.4.0-alpha.2**, open the sidebar **plug-in → add plugin**.
2. input `@netesy/writer@0.0.1`, check the preview and install, and follow the prompts to apply changes.
3. Configure chat model and credentials, create a new conversation and select **writing mode**, open the work workspace, press [Book One and Chapter One](docs/user/first-book.md) Start.

For step-by-step instructions see [Installation tutorial](docs/user/install.md) and [Beginner's Tutorial](docs/user/beginner.md). The official version is released to npm latest, the tutorial uses the exact version to facilitate checking the host.

| Optional plug-ins | Installation ID | Purpose |
| --- | --- | --- |
| Search enhancement | `@netesy/writer-retrieval@0.0.1` | Embedding, scene recognition, rearrangement, respectively configured and enabled |
| whale girl | `@netesy/writer-companion@0.0.1` | In-window companionship and session status feedback, without calling the model |
| full version | `@netesy/writer-full@0.0.1` | Install Writing Workbench and Search Enhancement at the same time, do not install them repeatedly with the single package |

See [Backup and uninstall](docs/user/upgrade-backup.md); do not enable the old retrieval package and the new retrieval package at the same time.

This time the four packages are unified as0.0.1;Search enhancement and Whale Girl are simultaneously upgraded to DSH 0.4.0-alpha.2 with React 19. Only update the components you actually use; there is no need to install them without retrieval or desktop support. The verified recommended combinations are of the same version.full The main package and retrieval are updated together by dependencies, and the table pet is always independent.

## Documentation

- [Beginner's Tutorial: From Installation to Chapter 1](docs/user/beginner.md)
- [New editor: rewrite, annotate, adopt and save selections](docs/user/editor.md)
- [Interface and button reference](docs/user/ui-reference.md) · [Enhanced Index Operation Guide](docs/user/enhanced-index.md)
- [Reference novel analysis](docs/user/reference-analysis.md)
- [Daily writing and pause and resume](docs/user/workflows.md)
- [Backup and uninstall](docs/user/upgrade-backup.md)
- [Troubleshooting](docs/user/troubleshooting.md)
- [Model fees, data flows and privacy](docs/user/privacy.md)
- [Build from source](docs/development.md) · [Bookstore format and modification boundaries](docs/book-format.md)
- [Contribution and PR normative](CONTRIBUTING.md) · [Distribution Specifications](docs/maintenance/releasing.md) · [Update record](CHANGELOG.md)

## Sponsorship and communication

Welcome at [Discussions](https://github.com/netesy/writer/discussions) Exchange usage experiences. For matters of communication or cooperation that are inconvenient to be disclosed publicly, you can send an email to [ksdflisjdf@gmail.com](mailto:ksdflisjdf@gmail.com).

### Sponsors and Advertising Cooperations

Welcome to support the continued maintenance of the project and also welcome negotiations README Sponsored Display and Advertising Partnerships. If you are interested in cooperation, please introduce the brand or product, the content you want to display and the cooperation period through the above email address. The specific form will be communicated separately. Collaborative presentations will be clearly marked as sponsorship or advertising.

## Feedback and License

[Bug / Feature suggestions](https://github.com/netesy/writer/issues/new/choose) Please indicate **v8 and precise installation package version**. Use exchange to [Discussions](https://github.com/netesy/writer/discussions). Security question button [SECURITY.md](SECURITY.md) Report privately, do not post keys or works publicly.

Project inheritance [GPL-3.0-only](LICENSE), can be used, modified and distributed in accordance with the license, including commercial use; necessary statements shall be retained and obligations such as corresponding source code shall be fulfilled when distributing. Simply using this tool to create will not automatically require your novel to use GPL. Model services and third-party materials are subject to respective terms.

Reserve Webnovel Writer Project source and contributor signature. Main package [Third party statement](packages/bundle/THIRD_PARTY_NOTICES.md) Supplied with distribution.
