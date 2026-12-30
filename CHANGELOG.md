# Changelog · DSH Writer (v8)

Record here DSH Workbench installation package version.v6 Update records are kept in master branch.

## [0.0.1] — 2026-12-26

> **Recommended combination DSH `0.4.0-alpha.2`**, the installation range is `>=0.4.0-alpha.1 <0.5.0-0`. Still used DSH 0.3.x Users please pin Writer 0.0.1. Upgrade DSH 0.4 Back up your work and originals before profile, upgraded workspaces and sessions cannot be returned directly. 0.3 Open.

### Restore original manuscript Markdown Preview entrance

Open from "Workspace Documents" or "Study" Markdown Manuscript, enter by default **edit mode**. in **Open method** Select **Markdown**, view saved files.DSH The native preview will show YAML File header fields, code block highlighting and copy button. switch back **edit mode** Continue editing, unsaved text will be retained. Switching views will not write to the disk or notify the master. Ordinary files outside the scope of the study still use native preview by default.

### DSH Compatibility

- The writing workbench adapts to the new version of workspace file coordinates, and restores change monitoring for bookshelf and expanded directories. Remote files are processed by the host to avoid confusion with local manuscripts with the same path.
- Development baseline updated to DSH `0.4.0-alpha.2` and Cordis `4.2.2-alpha.4`. plugins and CLI need Node.js `^24.22.3 || >=26.13.1`. This edition does not change the bookstore format.
- The four packages are unified into **0.0.1**. The full version includes a writing workbench and search enhancements, or you can choose to install it separately. Search enhancement and Whale Girl are updated for compatibility, and table pets are still available independently. table favorite npm The installation verification is performed separately and does not affect the main package release.

## [0.0.1] — 2026-12-24

> **Applicable DSH version**:**DSH `0.4.0-alpha.1`**(Installation compatibility range **`>=0.4.0-alpha.1 <0.5.0-0`**;Cordis `>=4.2.2-alpha.3 <5.0.0-0`,React `^19.0.0`,Node.js `^24.22.3 || >=26.13.1`).
> **No longer backwards compatible DSH `0.3.x`**: still in use DSH `0.3.x`(such as `0.3.0-rc.1`–`0.3.0-rc.5`) users please pin Writer **`0.0.1`**;Use DSH `0.2.2-rc.1`–`0.2.3-alpha.4` Users please pin **`0.0.1`**.
> **Backup reminder before upgrade**:DSH 0.4 will upgrade the workspace storage to v3 and write in session `environment/change` event, by 0.4 Run profile and sessions cannot be returned directly 0.3 Open the host; please make a complete backup of the original file before upgrading or trying it out. profile independent of works, or newly created profile.

This version is fully adapted **DSH 0.4.0-alpha.1**(`dsh-v0.4.0-alpha.1` / `e018ed8b99`), completely remove the oriented DSH `0.3.x` Compatible code, and strengthen multi-directory workspace access control and background indexing/Graph life cycle and `apply_patch` Write protection; the four installation packages are upgraded to **0.0.1**.

### DSH 0.4.0-alpha.1 Adapt with 0.3.x Compatible cleaning

- Adapt to workspace multi-directory environment API(`workspaceRegistry.environments`): Comprehensive removal of deleted `Workspace.path` access, changed to real-time through `environments.mainDirectory(defaultEnvironmentId)` Read the home directory and collect all directory resources of the default environment in file access and background indexing (`kind: 'dir'`).
- Full migration Cordis 4.2.2-alpha.3 The associated service key name starts with a dot (`.`) to colon (`:`): The client and settings panel are used uniformly `remote:workspaceFiles`,`remote:desktopFiles`,`remote:credentials`,`remote:models`, removal will trigger the true Cordis Unbinding exception attribute fallback.
- Synchronized writing mode presets (`writing.patch.yml`) to DSH `0.4.0-alpha.1` Standard default baseline: Remove upstream deleted `@deepseek-ai/dsh-workflow-ptc`,`@deepseek-ai/dsh-tool-workflow` and outer layer `delegation` Grouped packaging, flat retaining sub-agent control components.
- Synchronize browser probes with client-side style alignment DSH 0.4 LightningCSS Module naming (`[hash]_[local]`),`tools.getAll(agent)` Entrance to account menu settings.

### Multi-directory access control,`apply_patch` Protection and Index Lifecycle Hardening

- complete `apply_patch` Write-Protect Access: Overrides the standard presets that are enabled by default `apply_patch` Tools, path parsing and DSH `fs-patch` Be consistent (preserve path leading whitespace, check `Add File`/`Delete File`/`Update File`/`Move to` with `*** End of File`, reject empty `@@` block and malformation patches); file access control path parsing takes precedence `filesystem.processPath(resolved)`, prevent POSIX Symbolic link coordination `..` Bypass.
- Reinforce multi-directory workspace same-round protection: start capturing in each round `turnManagedRoots` and deactivate it in the same session/Retain the snapshot when re-installing the writing ability and merge the real-time directory with `sandboxPolicy` A writable root prevents simultaneous removal of additional directories or nested directories before allowing private reads or managed final writes to the reference library.
- Reinforce the background search index and relationship graph life cycle: verify the physical directory before normalizing the original directory (skip symbolic links/junction Redirect, compatible Windows 8.3 short path); strictly constrained by the real-time workspace whitelist, remove directories or concurrency `refresh` Immediately synchronize write-off records, abort tasks in progress, close file monitoring, and reject old `status` / `control` / `graphs.control` Retracking has been moved out of the workspace.

### Dependency threshold and four-package description

- four packs `engines.dsh` with DSH peer Unified update to **`>=0.4.0-alpha.1 <0.5.0-0`**,`engines.node` maintain `^24.22.3 || >=26.13.1`(Built-in on desktop `24.22.3`),Cordis peer updated to `>=4.2.2-alpha.3 <5.0.0-0`, client three guarantees React peer keep `^19.0.0`.
- `@netesy/writer`,`dsh-writer-full`,`writer-retrieval`,`writer-companion` The four packages will be upgraded to **0.0.1**(Search enhancement and synchronization adaptation with Whale Girl DSH 0.4.0-alpha.1,Cordis `:` Key name and React 19, no new product features).
- The development tool chain passes the qualification `vite@0.0.1` override Clean up high-risk dev Audit Announcement (`GHSA-p4f5-76q4-ffq7`, only affects development/Test environment, do not enter plug-in products); full warehouse `pnpm audit --prod` 0 loopholes,`pnpm audit --audit-level=high` Zero high risk/Seriously.

## [0.0.1] — 2026-12-14

This version is fully adapted **DSH 0.3.0-rc.1**(`dsh-v0.3.0-rc.1` / `bb6cdc38`,Cordis `4.2.0`,Schemastery `3.20.0`,Cosmokit `1.10.0`,React `19.3.1`,Node `^24.22.3 || >=26.13.1`), and remove previously compatible DSH `0.2.x`,Cordis `4.1` with React `18` All historical compatible codes retained; the four installation packages are unified into 0.0.1. Still using DSH `0.2.2-rc.1`–`0.2.3-alpha.4` Users of please continue pinning Writer `0.0.1`.

### DSH 0.3.0-rc.1 Adaptation and historical compatibility code cleaning

- adapt `0.3.0-rc.1` Perform host rename (`refactor(exec-host)!`):`ToolExecution.host`,`ToolCallParent.host`(`{ token, host }`) and `PtcToolRegistry` of `host: 'bound'` The option synchronizes to switch to the new version of the field and removes the old `environment` field and naked `ToolExecutionToken` Parent credential branch.
- Total elimination `0.2.x` Runtime and test fixture compatibility layer:
  - Remove deleted packages `@deepseek-ai/dsh-tool-executor-native` Optional peer and its delayed rollback branch, the writing sub-agent directly passes `NativeToolRegistry` Mount; remove `nativeToolRuntime` Old oriented `0.2.2` of `tools.execute` Direct write rollback, lossless JSON snap gasket vs. `tools.executable` / `toolSet` old branch.
  - Remove `AgentRegistry.roots()`(`0.2.2-rc.1`) old branch,`KNOWN_SESSION_EVENT_TYPES.has('workspace-root/change')` old detection branch, and real Loader Old actuator in fixture with isolated smoke/Old session conditional branch.
  - Full client access `0.3.0-rc.1` Native interface: document opening and interceptor are only bound `remote.desktopFiles.open`(reserved Cordis 4.2 getter Proxy's caller scope, exact descriptor restoration, and uninstall safety), removed `remote.session.openWorkspacePath` Fallback; retrieval enhancement read only `remote.models.catalog`, remove `remote.session.modelCatalog` Fallback; Whale Girl Desk Pet only subscribes `uiSession.pendingInteractions`, remove old `uiSession.sessionStatus` Fallback.
- Synchronized writing mode presets (`writing.patch.yml`) to DSH `0.3.0-rc.1` Standard Default Baseline: New `@deepseek-ai/dsh-time-context`, remove `0.3.0-rc.1` Default web bundle Offline `tool-ralph` with an external subagent placeholder entry and place `tool-subagent-control` Align the new default configuration.

### Dependency Thresholds and Release Notes

- four packs `engines.dsh` with DSH peer The scope is uniformly updated to `>=0.3.0-rc.1 <0.4.0-0`,`engines.node` Alignment DSH `0.3.0-rc.1` of `^24.22.3 || >=26.13.1`(Built-in on desktop `24.22.3`),Cordis peer updated to `^4.2.0`, client three guarantees React peer converges to `^19.0.0`.
- `@netesy/writer`,`dsh-writer-full`,`writer-retrieval`,`writer-companion` The four packages will be upgraded to 0.0.1;Full position `pnpm audit --prod` 0 loopholes,`pnpm audit --audit-level=high` Zero high risk/Seriously.

## [0.0.1] — 2026-12-08

This version will be developed with CI Baseline upgraded to **DSH 0.2.3-alpha.4**(Node `24.22.3`,React 19,Cordis `4.2.0-alpha.3`), while maintaining the **DSH 0.2.2-rc.1–0.2.2-rc.5** The runtime is backwards compatible (four packs of `engines.node` maintain `>=24.21.0`, desktop official version and development version/Beta can be installed directly) and include optional `@netesy/writer/ptc` Entrance; the four installation packages are unified into 0.0.1.

### DSH 0.2.3-alpha.4 Compatibility and online fault repair

- Repair #225: Remove the pair `0.2.3-alpha.3+` Package deleted `@deepseek-ai/dsh-tool-executor-native` The top-level static import of peer And automatically select a new version according to the host's capabilities at runtime `NativeToolRegistry` or old version `NativeToolExecutor`, solved in DSH `0.2.3-alpha.4` Enable the workbench to report errors directly.
- Repair #224: for `nativeToolRuntime` with private `trustedWriteRuntime` of `ToolExecutionPipeline` complete `source` parameters and adapt `0.2.3-alpha.4` of `ToolCallParent`(`{ token, environment }`) and `0.2.2-rc.x` of `ToolExecutionToken` Dual-form nested authorization solves the problem of design true source tools (contract, skeleton, volume layout, volume outline, planning timeline, recent window, world book entry) reporting `Cannot read properties of undefined (reading 'get')` problem.
- adapt `0.2.3-alpha.4` Changes in client and session splitting: client three-package synchronization support React 19(peer `10.0.1 || ^19.0.0`) and `remote.models.catalog`(Compatible with older versions `remote.session.modelCatalog`),`remote.desktopFiles.open`(Compatible with older versions `remote.session.openWorkspacePath`); session workspace root follows `sandboxPolicy` / `workspace-root/change`, real host test fixture synchronous adaptation `@deepseek-ai/dsh-session-store` with `@deepseek-ai/dsh-session-data-persisted`.

### Optional PTC Entry, issuance, acceptance, repair and security/CI Alignment

- Add optional entrance `@netesy/writer/ptc`(`ptc.mjs`): in explicitly configured PTC profile Controlled `novel_delegate` Delegation of writing roles and trusted nested writing for six categories of single-file design tools; standard `tool-registry-ptc` Roots and Publicity `nativeToolRuntime` Maintains isolation boundaries and does not affect default configuration.
- Fix issue isolation installation smoke probe in Windows 8.3 Short path environments (e.g. GitHub hosted runner of `RUNNER~1` with `runneradmin`) under physical path normalization: unified use `fs.realpathSync.native` Expand the isolation directory and host peer Parsing and skill paths will no longer falsely report the same physical file as a duplicate peer.`0.0.1` The installation acceptance of the label failed due to a false positive of the short path and was not created. GitHub Release or upload npm;This version contains all product updates for this label.
- will develop/CI Node baseline alignment DSH `0.2.3-alpha.4` Desktop built-in runtime **`24.22.3`**, four packs `engines.node` maintain `>=24.21.0` Not blocking `0.2.2-rc.5` Desktop users; full position `pnpm audit --prod` 0 loopholes,`pnpm audit --audit-level=high` Zero high risk/Seriously.
- `@netesy/writer`,`dsh-writer-full`,`writer-retrieval`,`writer-companion` The four packages will be upgraded to 0.0.1;Search enhancement and synchronization with Whale Girl React 19 with `0.2.3-alpha.4` Client compatible.

## [0.0.1] — 2026-12-08(unreleased)

The label isolates the mounting probe at Windows hosted runner 8.3 short path (`RUNNER~1` with `runneradmin`) not used under `fs.realpathSync.native` Expand the comparison, the installation access control false alarm failed; not created GitHub Release, not uploaded npm. All DSH `0.2.3-alpha.4` Compatible,#224/#225 Release acceptance of repairs and corrections will follow 0.0.1 provided.

## [0.0.1] — 2026-12-04

This version strengthens the sealing of finalized chapters, submits alternative manuscripts to the study room for review and confirmation, adds boundaries between book-eating compensation traceability and author opinions, cleans up development dependence on high-risk audit announcements, and will Node Operational requirements are aligned to DSH Desktop consistent **`>=24.21.0`**;Continue matching **DSH 0.2.2-rc.5**(Compatibility range `>=0.2.2-rc.1 <0.3.0-0`), the four installation packages are unified into 0.0.1.

### Bookstore consistency and editor interaction

- Finalized chapter write protection and renewal: Check the logic and real path according to the volume and chapter name after the transaction is restored and before placing the disk. If any object has been finalized and sealed, the entire batch of writing will be rejected. Adjacent chapters that have not been sealed and only reading room browsing will not be affected; public finalization tool conditions Git When the first submission fails, the original list, receipt and final text can be preserved if the same decision is submitted again.
- Protection of submission of old alternative manuscripts for review: Ordinary saving of alternative manuscripts retains the existing manuscripts to be reviewed, risk lists, and selected status, and clearly displays the manuscripts to be reviewed actually used downstream; when opening the right-click menu of old alternative manuscripts, the file hash and the version of the same chapter are first read-only, and when there is a higher version, multiple manuscripts to be reviewed, or archived, submission for review is directly disabled and the reason is displayed; only the author explicitly approves in the confirmation dialog box and the status of pending review is switched atomically.
- Compensation for eating books and author’s opinions:`retcon` Compensation and renewal preserve original source snapshots and corrected text count, and re-sign and replay without losing source drafts and archived summaries;`novel_record_review_findings` The "Author's Opinion" module is changed to retain the existing numbers and dispositions (repeated content returns to the original number).

### Security patching and operational compatibility

- Development dependency security advisory cleanup: will `packages/bundle` Development dependencies not inlined `dompurify` from `3.4.17` Upgrade to **`3.5.1`**(Fix `GHSA-hrxw-jjj6-2g2j`), and pass `pnpm-workspace.yaml` override Upgrade development tool chain `cross-spawn`(`7.1.2`) and development SDK chain `@deepseek-ai/dsh-api-gateway>ws`(`0.0.1`); constructed metafile Check that none of the three items enter the client or host runtime products.`pnpm audit --prod` keep 0 Loophole, full position `pnpm audit --audit-level=high` Zero high risk/Serious announcement.
- Runtime alignment:**DSH `0.2.2-rc.1`–`0.2.2-rc.5` The built-in runtimes on the desktop are all Node `24.21.0`**, this version combines four packages with internal packages `engines.node` and CI The benchmark uniformly converges to **`24.21.0` / `>=24.21.0`**;Simplify CI with the release pipeline (single Node test,Pages Only when merged `v8` time to run,tag There is no need to re-run repeated sharding during the stage, and at the same time, the concurrent test write warehouse race condition is fixed.`vi.waitFor` Short timeout jitter and cold install online revalidation delay).
- `@netesy/writer`,`dsh-writer-full`,`writer-retrieval`,`writer-companion` The four packages will be upgraded to 0.0.1; There are no new functional changes in Search Enhancement and Whale Girl, only compatible versions are synchronized.

## [0.0.1] — 2026-11-19

This version fixes the blocking of the opening of the finalized compensation catalog (#218) and old memory index parsing diagnostics (#219), and synchronize adaptation **DSH 0.2.2-rc.5**. The minimum compatible version remains **0.2.2-rc.1**,Node.js lowest24.9;The four installation packages are synchronized as0.0.1.

### Book warehouse maintenance and memory index

- Repair #218: Read-only position opening scan `finalizedChapters` It is now possible to identify the files generated by retrospective finalization `Finalize/volumeNN/compensation/` Directory and its legal `compensation-NNNN.md` records (including `.gitkeep`), no more false positives `There are non-chapter sub-items in the final volume table of contents` and block `inspectBook` With the entire warehouse upgrade preview; unexpected subdirectories and illegal file names continue to be blocked.
- Repair #218 Association blocking: old version of dual-file volume chapter `Summary-NN.md` If the final draft is forwarded due to retroactive `> [Abstract expired]...` Prompt line, verify `# No.NChapter summary` Skip the expiration prompt line at the beginning to avoid affected Chapter in `C1-v1` The whole warehouse cannot pass the inspection before upgrading.
- Repair #219:`book memory/Index.md` When parsing fails,`memoryIndex` combine `parseLegacyMemoryIndexLinks` Output specific line number diagnosis——Distinguish between legacy unencoded targets (`No.Nrow old index target not encoded (<filename>); Please run the whole warehouse format upgrade preview and execution first (C3-v1) Migrate old memory index links`) is linked to an invalid or unclear format (`No.NRow link is invalid or unclear`).
- Repair #219 Error code:`novel_record_memory` in `book memory/Index.md` Or returned when memory entry parsing fails. `code: 'parse-error'`(originally `'invalid-argument'`); cooperate #218 Repaired, the blocked book warehouse can be passed through `novel_preview_book_upgrade` / `novel_apply_book_upgrade`(`C3-v1`) to complete the old memory index migration.

### DSHCompatibility and installation packages

- Synchronize development baselines and fixed dependencies to **DSH 0.2.2-rc.5**(`dsh-v0.2.2-rc.5` / `9c2670d3`), reserved `>=0.2.2-rc.1 <0.3.0-0` Installation compatibility range and Node `>=24.9.0`.
- `@netesy/writer`,`dsh-writer-full`,`writer-retrieval`,`writer-companion` The four packages are unified and synchronized to 0.0.1; Search enhancement and Whale Girl have no new features, only compatible versions are synchronized.
- continue through `pnpm-workspace.yaml` Dependency links will be developed `@deepseek-ai/dsh-http-proxy@0.2.2-rc.5` of `undici` override Pin to 0.0.1(Affects development only/Verification environment, not distributed with plug-in products); root development tool chain (`eslint`/`vitest` -> `picomatch <=4.0.7`) There is no upstream patch yet `GHSA-fc5q-39xc-vjpf` in `pnpm-workspace.yaml` Medium explicit limited time exemption (`pnpm audit --prod --audit-level=high` for 0 vulnerability), plug-in products do not include `picomatch`.

### Upgrade and verification scope

- Before upgrading, back up the complete book warehouse, draft area and DSH profile; Installing the plug-in does not automatically migrate book manuscripts or historical index links. Upgrades need to be performed through warehouse maintenance preview and approval (to-be-finalized packages prepared for old versions must be prepared again and rechecked before submission for finalization).
- Covered DSH `0.2.2-rc.5`,`0.2.2-rc.4` with `0.2.2-rc.1` Fixed source code type checking and truthfulness Loader verification,0.0.1 full build/audit/Release boundary and unit testing; synthetic fixture testing does not replace the author's real book warehouse and real model quality acceptance.

## [0.0.1] — 2026-11-14

This version fixes the problem of book warehouse maintenance and draft retention, and adapts it **DSH 0.2.2-rc.3**. The minimum compatible version remains **0.2.2-rc.1**,Node.js lowest24.9;The four installation packages are synchronized as0.0.1.

### Book warehouse maintenance and draft archiving

- Repair #213: Upgrade preview in identity,GitWhen blocked due to status or abnormality in the process, readable diagnosis will still be returned and will no longer be blocked due to default fields.DSHto“Not losslessJSON”Reject.
- Drafting and polishing unified the identity of volumes, chapters and chapter titles in the complete manuscript. If the identity or directory is abnormal after original saving, keep the text and word count; if the identity of the old manuscript is unknown, return it for verification.
- GitWhen secure read is unavailable, separate file and identity diagnostics are retained and executable approvals are not generated. Maintenance skills can continue to read-only troubleshooting environments and source evidence.
- Ordinary `.DS_Store` Files no longer interfere with book warehouse scanning; abnormal types, changes in real business files andGitDirty status will still block.
- Final draft approval includes a complete draft retention checklist. Confirmed and unchanged half-drafts or unselected drafts can be retained, and new additions or changes must still be checked; old chapters can be previewed and clearly confirmed as currently retained.
- Improve the prompts for missing archives and recovery paths, isolate the diagnosis in shared reading, and batch checkGitIgnore rules and reduce duplication of processes.

### DSHCompatibility and interface

- Correctionrc.3Primary session identification and native delegation receipt reading. The failure of the original task will not be overwritten by the subsequent successful wake-up, and the old log will be retained for verification if there is insufficient evidence.
- Fixed the scroll wheel binding, cropping of the last row of the workspace, and toolbar offset after switching between the study room and the workspace; maintaining the normal height when the search results are few or empty.
- Search Enhancement and Whale Girl are only synchronized compatible versions and have no new features. The full version is bundled with the same moderator package and search, and Whale Girl is still available independently.
- fix developmentSDKin dependency chainundiciHigh-risk advisory; the library is not inlined into the plugin and does not changeDSHDependencies of the program itself.

### Upgrade and verification scope

- First back up the complete book warehouse, draft area andDSH profile, and then update the components actually used.**Pending packages prepared in older versions must be prepared again, rechecked, and then submitted for finalization.**
- Installation does not automatically migrate manuscripts or approval history; old formats must still be inspected, previewed, and explicitly approved. Old that cannot meet safe reading conditionsGitIt will still be blocked and cannot be released by ignoring the diagnosis.
- rc.1andrc.3Both complete the fixed source code type andLoaderCheck; the four-pack isolated installation and the real interface have been verified. Synthetic testing does not replace the author's actual bookstore or real model quality acceptance.
- Desk petregistryThe installation verification is independent and does not block the main package, retrieval and full version release; users who do not use it do not need to install it.

## [0.0.1] — 2026-11-12(GitHub beta version)

- Repair #213: Book warehouse upgrade to preview the identity of the book or Git Omit unobtained fields in blocking scenarios such as status unverifiable and exceptions in the process to avoid DSH to“Not lossless JSON”Reject the entire result; the actual blocking reason will continue to be returned.
- Tool exit adds guards to default fields on common objects, retaining existing maintenance checks and author approval boundaries.
- This time only the main plug-in test package is provided for upgrade preview and retest; it will not be released. npm, nor does it replace the official version download entrance. The installation does not automatically upgrade the manuscript. Whether the actual book warehouse can be upgraded is still subject to the complete preview.

## [0.0.1] — 2026-11-07

- Character relationships and progress are combined into two pages, adding a thousand chapter star clusters, independent paging, recent records and limited chapter-by-chapter tracks, and accurate original text positioning.
- The map chat model is independently configured and enabled by book. The precipitation extraction is only used as auxiliary evidence that can be reconstructed and is rechecked when the source changes. The map, scene recognition and book opening output follow the host model settings, and the plug-in no longer sets a model quota.
- Normal reads no longer restore old threads/Timeline text prefix, old memory classification with content and old special character index target; old sources must first undergo clear maintenance diagnosis and whole warehouse upgrade. Legally empty categories and current format are retained.
- The installation does not automatically upgrade the manuscript; the old format check, upgrade preview and execution are reported separately, and the active cancellation after a successful upgrade is not in this version.


- adaptDSH 0.2.2-rc.1withCordis4.1, migration tool executor, configuration verification and input reference interface; minimumNode.jsRaise to24.9.
- The compatibility range of four-pack installation is changed to `>=0.2.2-rc.1 <0.3.0-0`, allowing subsequent versions of the same series; development dependencies are still accurately fixed, and the installation scope and verified versions are recorded separately.
- Saving notifications and result cards supports compact summaries and complete original texts, and files can be opened in one step; original text citations andDSHNative chat references coexist, and preservation, deduplication, and authorization rules remain unchanged.

- Writer Preferences are concentrated on the plug-in page, which provides three entry switches, view default values, and global automatic index settings; temporary switching in the view does not overwrite the default values.
- Embedding, scene recognition and rearrangement forms are moved to the corresponding components on the plug-in page, retaining the original configuration and credentials. The corresponding settings can be opened directly in the study room, visualization, index panel and search results card.
- The automatic index switch is moved from the old book warehouse state to the host profile; If the save fails, the old value will be retained, and version verification will be used to protect the author from concurrent modifications.

- Added whole warehouse format upgrade preview, approval execution and failure renewal. Pause writing,Git It is executed when it is clean, has no pending transactions, and the entire warehouse can be upgraded; verified unfinished drafts and materials can be retained, and no partial repair writing or active withdrawal is provided.
- Upgrades are bound to file differences and source fingerprints, and files, format marks and maintenance receipts are placed in the same batch. If the submission fails, the original operation number will be retained. If the submission is continued, only the original interrupted batch will be restored or the original submission will be supplemented.
- New“Book warehouse maintenance”Skills and corresponding result cards are distinguished between pending approval, written and submitted, restored and submitted, and the maintenance results are not regarded as completion of the writing process.

### Authentication and restrictions

- Current format maintenance, host model settings, and synthetic maps have beenWebAcceptance; the quality of relationship extraction from real works still needs to be checked by the author, and model responses may be judged beyond the original text evidence.
- Migration of old test configurations is not provided; the diagram is only an auxiliary reading evidence, does not return to the source of the photo, and does not replace the author's confirmation.
- Windows CIThe tag test is divided into four pieces in parallel, and the build check is executed independently; failure to upload diagnostic attachments only prompts, and failure in testing, building, licensing, and installation still blocks release.

## [0.0.1] — 2026-10-24

This version is **DSH 0.2.1-rc.3** compatible updates. Writing, search enhancement, full version and whale girl unified into **0.0.1**, reserved 0.0.1 features and fixes.

### Host compatible

- Update the plugin's host compatibility declaration, precise dependencies, and third-party declarations so that DSH rc.3 This batch of plug-ins can be installed and loaded normally.
- There are no new features for writing, searching, and desktop editing; writing defaults, tool protocols, and work file formats remain the same. 0.0.1.
- Fix development dependency chain Zod known high-severity vulnerabilities; no changes DSH Dependencies of the program itself.
- DSH rc.3 When the width of the session label is insufficient, you can put“Visualization”take in“More conversation views”, can be opened from this menu.

### Upgrade

- Back up and upgrade first DSH to **0.2.1-rc.3**, and then update the used Writer component and restart. New“writing mode”dialog, open the original workspace and continue; there is no need to migrate the work or reconfigure the existing chapters.
- Still in use DSH 0.2.1-rc.2 reserved Writer **0.0.1**;DSH 0.2.0-rc.2 Continue to package **0.0.1**.
- full It includes writing and retrieval in the same edition, and you can choose between installing them separately; Desktop Pet is still optional. Desk pet registry Installation verification is handled independently and does not block the main package, retrieval and full version release.

## [0.0.1] — 2026-10-23

This version fixes the two problems of skill script startup and sidebar shrinkage, and continues to support them. **DSH 0.2.1-rc.2**. Writing, search enhancement, full version and whale girl unified into **0.0.1**; There are no new features for search and table pets, only compatible versions are synchronized.

### Repair

- Fixed determinism check and other eight skill scripts in normal Node The process cannot be found due to DSH The framework package cannot be started. Word count verification, review, impact analysis, material preparation, finalization package preparation, volume summary candidate and export are now executed through an independent runtime library, and the original commands and result formats remain compatible.
- Differentiate between runtime loading failures and script execution exceptions, and improve failure diversion instructions; when encountering errors about missing framework packages, users will no longer be directed to profile reinstall DSH components.
- Fixed an issue where the native workspace browser exceeds the container when the sidebar is narrowed, causing buttons or content to be cropped.
- update DOMPurify,markdown-it Security patches and fixes to the testing toolchain Vite High-risk dependencies; do not change existing functional interfaces.

### Verification and upgrade

- Release access control actually executes all eight scripts in the installation package to verify that there is no development warehouse/DSH Dependency results and read-only behavior.Windows with Linux verified,Linux Cover simultaneously Node 22.19.0 and 24;original version 0.0.1 As a negative control, startup failure can be reproduced.
- Already used 0.0.1 with DSH 0.2.1-rc.2 users, simply update the Writer component and restart. No need to reinstall DSH, manually reinstall the framework package or migrate the book warehouse; keep a backup before updating.
- full Includes same-edition writing and retrieval, but does not include table pets;full Writing with separate installation/Search for one of the two options. old DSH 0.2.0-rc.2 User continues to pin Writer 0.0.1.
- The visualization of character relationships and writing process remains current, and the redesign will be provided in subsequent versions.

## [0.0.1] — 2026-10-17

This version adapts **DSH 0.2.1-rc.2**, improving writing delegation, material selection, and polishing fidelity. Writing, search enhancement, full version and whale girl unified into **0.0.1**.

### Writing and Reading

- The writing master dispatches drafting, polishing, revising, reviewing, and sedimentation reconciliation through a unified portal. Each executor only receives the rules and tool permissions of its own role; ordinary research still uses the host's original capabilities.
- Correctly differentiate between task initiation and final delivery. After receiving the completion notification from the host, the master will check the manuscript and advance the process to avoid taking the start-up receipt as completion of writing.
- The outline automatically matches the candidate original text and source location, and the selected content is registered in the material package; if there is no hit, a clear prompt is given to continue selecting materials, and unselected candidates are not regarded as the basis for writing the manuscript.
- Improved handover of material gaps, material selection status and review results, making preparation and write-back results easier to check.

### polish

- Check the source of information and the degree of certainty, reference, negation, time relationship, intensity of intention and dialogue effect to reduce the risk of editing to change the original meaning.
- When the original text does not need to be modified, the source manuscript is reused and no additional versions with the same content are generated; when there is only one batch of modifications, only the corresponding new manuscript is produced. When there are pending fidelity risks, the original process will still be followed and the risk draft will not be automatically upgraded.

### Host compatible

- Alignment RC2 independent presets, current directory, native file tools,PTC and session recovery; full writing mode available 32 a Writer tools and 11 A package skill.
- Fixed the issue where the old default configuration affects the first request under the new version of the host.
- Search Enhancement and Whale Girl are synchronized and compatible versions this time, and there are no new independent functions.full Includes writing and retrieval, but does not include table pets.

### Upgrade

**Back up first, then upgrade DSH to 0.2.1-rc.2, and then update the current Writer components.** Still in use DSH 0.2.0-rc.2 Users of please continue pinning Writer 0.0.1.

After upgrading and restarting, create a new“writing mode”Conversation, open the original workspace to continue. Work files are not automatically migrated;full Writing with separate installation/Choose one of the two search options, and choose the table pet independently.

Passed locally 1259 Item tests, fixed source code Loader, independent installation and Web Interaction and cold recovery. The test uses a synthetic adapter and does not treat protocol regression as a model creation effect evaluation. Please see this for the original installation files and corresponding source code. Release of SHA256SUMS and release-manifest.json.

## [0.0.1] — 2026-10-12

This version improves writing session isolation, drafting word count feedback, memory saving, and bookstore write recovery. The four distribution packages are synchronized as **0.0.1**, continue matching **DSH 0.2.0-rc.2**.

### Writing and length

- New“writing mode”. in new conversation Agent Select it from the presets to gain access to novel tools, writing skills, and editors AI Collaboration. Normal conversations retain host behavior and default presets are not automatically changed.
- After drafting is saved via a supported native file tool, the true character count, contract scope and margin of the snapshot are reported. It can be temporarily saved for review at natural plot points; the temporary file will not be treated as a complete manuscript to be reviewed.
- The master can use a read-only script to verify the word count, version, and hash of a specified complete manuscript. When the first draft is too short or too long, the drafting process will guide up to one round of length adjustment, save a new draft and keep the old draft; if there are still gaps, the handover will be made clear, and the reviewer will continue to review independently.

### memory

- clear distinction“Author preference”and“This book decides”, save the result and display the attribution. The progress of this book is determined by reading this book first to reduce memory mixing between different works.
- Separate additions and updates: the same content will not be saved repeatedly, new additions with the same name will not overwrite old entries, and expired updates will be rejected when old articles have changed. Entries are saved with the index and reviewed again for memory modifications that occurred after the final draft was prepared.
- Tighten automatic memory guidelines, prioritize the retention of confirmed conclusions that are explicitly required to be remembered or are useful in the long term, and reduce the long-term retention of ad hoc discussions, process logs, and plot retellings. Old memories are retained and are not automatically migrated or deleted in batches.

### Repairs and reliability

- Fixed the book warehouse lock residual recovery and concurrent waiting: it is recovered only after confirming that the holding process has exited, and active writes will not be preempted due to heartbeat timeout.
- Unrecoverable write batches are backed up and isolated; native writes and business tools work together to protect conflicting targets, and writes are suspended when the target is unknown. Strengthen atomic write placement synchronization and Git Directory verification.
- Repair tool failed and lost error code or next step prompt after multi-layer transfer. Book warehouse progress supplementary diagnostic information, finalized/For formatting errors in the revised manuscript, the location, legal values, and correction methods are given.
- “Proposal forwarded”Check the correlation between chapters, findings and approved proposals to avoid mistakenly marking unsolved issues as completed.
- Fix tool after writing ability is disabled/Notification residue; ordinary conversation AI The writing operation prompts you to select the writing mode. The reason for editor request failure is displayed, collaboration controls escape dynamic properties, and manuscript references are clearly distinguished from operation instructions.
- Updated and unified guidelines for review, revision, finalization and platform formatting“master control”and other terms, retaining author discretion and overwriting boundaries.

### Documentation and distribution

- Fix release installation probe to verify packaged skills within a real writing session and check for normal session isolation.0.0.1 The installation acceptance of the label failed and was not published to GitHub Release or npm;This version contains product updates for this label.

- Supplementary product site, installation/Upgrade tutorial, editor graphic description, introduction video and troubleshooting. Part of the content is already in 0.0.1 Updated to the website after release, this time provided with the source code.
- Protect the site construction output path to avoid overwriting the input directory; strengthen copywriting/issue check,Linux Inclusion required CI,macOS Observation mission reserved.
- There are no new features in Search Enhancement and Whale Girl, only compatible versions are synchronized.full Contains same edition writing/Search and writing mode entrance, desktop pet installed independently.

### Upgrade tips

**After upgrading and restarting, please create a new conversation and select“writing mode”, then open the original workspace and continue writing.** Old conversations will not automatically change to writing mode, and the original book warehouse and manually edited content will be retained; editors such as polishing, expansion, continuation, and review will be retained. AI Operation requires writing session.

Just update the used components;full Writing with separate installation/Search for one of the two options. When the old project has not configured chapter length, please press[Upgrade guide](docs/user/upgrade-backup.md)Add and confirm.If it is not configured, it will be displayed as it is, and the word count receipt will not replace the review and pass.

Please back up before installation. The original and corresponding source code can be found in this Release of SHA256SUMS and release-manifest.json.

## [0.0.1] — 2026-10-12(unreleased)

The isolation installation probe of this tag is still mounted and verified according to the global skills, and the installation access control has not passed; it has not been created. GitHub Release, not uploaded npm. Release acceptance of product updates and revisions will follow 0.0.1 provided.

## [0.0.1] — 2026-10-05

Writing, search enhancement, whale girl and full version are synchronized as **0.0.1**, continue matching **DSH 0.2.0-rc.2**.

### Added

- New Manuscript Editor: Edit directly with Markdown In-place preview, floating selection bar, right-click menu, find and replace, title outline, layout preferences and unsaved change mark.
- Editor and Master Agent Collaboration: polish, expand, streamline, revise as required, continue writing and review; in-line selection, annotation, and item-by-item adoption/Reject, cancel requests and save after acceptance. Supports swapping dialogue and manuscript positions on demand.
- The deterministic review script provides the number of English characters, characters and non-blank characters in the text, binds the manuscript version, hash and review fingerprints; eliminates candidate facts, and shares the count between review and final draft preparation packages.
- The work contract can stipulate the chapter length target and loose upper and lower limits; the detailed outline and drafting inheritance agreement are too short./Items found in existing text specifications that are too long will be modified or retained by the author without increasing the review process.

### Fixed

- After the world book entry is confirmed, the minimum module and the current module are automatically registered, and the statement is submitted together with the entry. This fixes the problem that the missing module statement in the old book caused the world construction to be unable to advance.
- Fixed the read-only editor's write operations, repeated requests, late suggestions after cancellation, save target and suggestion identity boundaries; save conflicts to retain the author's unsaved content.
- File tree expansion and monitoring refresh remain stable, and first read prompts and file type icons are fixed./Sidebar style.
- The review and finalization report quotes script real numbers to avoid using model estimates or editor full-text character numbers as the number of English characters in the text; changes in the length of the contract invalidate old review evidence.

### Upgrade

**After the old project is upgraded, please supplement and confirm the work contract“Chapter length”child.** Back up first, keep“Reading experience and emotional commitment”The original content is added with the target number of English characters, the lower limit of the number of English characters, and the upper limit of the number of English characters, and is confirmed by the original contract update tool. For examples and review steps, see [Upgrade guide](docs/user/upgrade-backup.md#Old projects need to update the work contract). It will still be compatible if not configured, but range checking will not be enabled and compliance will not be automatically determined. Chapters that have been finalized will not be rewritten as a result; if the review evidence for the current unfinalized version changes, the original process will be rerun.

Update used plugins and restart the host. Search Enhancement and Desktop Pet only synchronize compatible versions this time, and installation is still optional;full Includes writing and retrieval, but does not include table pets. See the new editor operation [Graphic tutorial](docs/user/editor.md).

## [0.0.1] — 2026-10-04

Writing, search enhancement, whale girl and full version are synchronized as **0.0.1**, continue matching **DSH 0.2.0-rc.2**.

### Fixed

- Repair official DeepSeek The interface rejects an entire round of dialogue due to the missing parameter object root type for the four reference novel tools (#185); even if only sending“hello”Model requests can also be entered normally.
- Reference tool compatibility DSH of schema Subsets and tool parameter types are generated, required fields and types are verified by operation before execution, and original processing permissions and original text disclosure constraints are retained.
- Fixed the problem that the master control prompt word only gives English skill titles, causing the model to“Workbench master control”Call the skill and receive `invalid skill name` question; explicit use `novel-director`, complete the loading names of all node skills.

### Upgrade

from 0.0.1 Upgrade without replacement DSH or transfer the work. Update the used plug-ins and restart the host; retrieval enhancements and desktop pets only synchronize versions, and the functions remain unchanged.

## [0.0.1] — 2026-10-03

Writing, search enhancement, whale girl and full version are synchronized as **0.0.1**, continue matching **DSH 0.2.0-rc.2**. from 0.0.1 Upgrading does not require changing the host.

### Added

- Reference novel analysis: import locally TXT/EPUB, pre-check the catalog and coverage gaps; check the original text scope and actual model services and analyze them in batches after explicit permission, supporting pause, resume, short original text evidence, versioning mechanism and inspiration citation.
- Story map: five types of entities, relationships and directed references, supporting chapter history, disclosure and plan filtering, search, neighborhood, path, drag, zoom, full screen and source reading.
- Writing process status: Displays the actual tool execution, pending confirmation, interruptions and results of the current session; supports viewing by chapter, and the final mark is based on the book warehouse facts.

### Changed

- Inspiration exploration retains multiple open directions; current plans and long-term blank spaces are checked separately, and candidates will not automatically become official settings.
- Unify the creative boundaries and delivery protocols for master control, drafting, polishing, review, revision, and sedimentation, clean up the visible development instructions of the model, and retain the author's confirmed constraints and original approvals.
- The main package contains 11 a skill,17 stage/base document and 7 A script entry. Diagrams and process displays do not require additional model calls.

### Fixed

- Fixed the problem of the study sidebar packaging causing the native session menu to be empty (#178), retaining rename, pin, archive and inline operations.
- Map search hits remain visible after clicking or dragging, and the history view does not display records after the target chapter.
- update Markdown Rendering with HTML Clean up dependent security patches and remove them lint Known high-risk indirect dependencies in the tool chain.

### Upgrade and limitations

First back up your works, study and profile, and then update the used plug-ins to the same version;full with master package/You can choose one of the two single-package searches, and the table pet can be selected independently. No automatic rewriting or migration of old works v6/v7 Book warehouse.

Reference analysis only covers the selected text that has been verified and does not process it. DRM, do not refer to pictures or other uninterpreted content as a complete book. The analysis uses the selected model service and may incur fees; acceptance of the program and fixed response does not represent a guarantee of the quality of the real model creation. The map is a read-only view of the existing record, and the process status does not replace the text, review, and finalization.

## [0.0.1] — 2026-09-30

first 8.x Official version, matching **DSH 0.2.0-rc.2**. Writing, search enhancement, whale girl and full version are unified into 0.0.1,npm Use latest,GitHub Published as official Latest;The default branch of the warehouse is still master,v8 The source code continues to be located at v8.

### Added

- The independent Whale Girl plug-in provides dragging, size and hiding preferences, session status feedback, continuous writing animation and playback failure fallback; the materials are included in the package and no additional model calls are required.
- Native draft and export file cards, click to enter the manuscript editor; study room editing, citation and verification after saving are integrated into the writing process.

### Fixed

- Study room request DSH Official link forwarding, support Desktop with Web, retaining host authentication, session ownership, conflict detection, and request size limits.
- Original text quotation is opened through native file preview and repaired Desktop Link and browser source judgment.

### Changed

- Search enhanced by webnovel-embedding-provider renamed @netesy/writer-retrieval; Desk pet by @linfengqaqtat/dsh-whale-companion renamed @netesy/writer-companion. main package with full The package name remains unchanged.
- Configuration entries id, credential reference and desktop pet local preference identification remain stable; when upgrading, first back up and uninstall the old package entry, then install the new package, do not enable the old and new packages at the same time.
- Novice passed DSH sidebar“plug-in → add plugin”Install; the full version only includes writing and retrieval enhancements, and Desk Pet is still optional.

### Upgrade

The host interface of the old preview version is different from that of this version. Please follow the upgrade document to synchronize the update. DSH and plugins. Migration does not automatically rewrite old book designs or convert v6/v7 Book warehouse. The retrieval auxiliary function is turned off by default, and the model service is configured by the user and bears the call cost.

## [0.1.0-preview.7] — 2026-09-28

The main package is upgraded simultaneously with the full version, and the embedding provider is upgraded to 0.0.9. This edition is intended for DSH **0.1.7-rc.2**,Cordis **4.0.4** and session format v4;Old version preview.6 / Provider 0.0.8 of DSH 0.1.5 The combination remains unchanged. Please back up and stop the instance before upgrading.

### Fixed

- **Conversation style fidelity (#164)**: The reading is judged according to the author's agreement, context and expressive intention. Direct quotations and paraphrases can coexist; the unified direction is not determined according to the number of quotation marks. Revision and polishing cannot be unified and removed in format. AI Taste or omitting speaking tags is caused by deleting quotation marks, changing the person's pronoun, or changing the narrative method.
- **Design content and readiness recommendations (#165)**: Progress card and status query shared content check, it is no longer recommended to start writing when the necessary design is empty or the status conflicts; real short text and long-term planning that allows blank space are still available. old seed Unmatched plans of the complete template are separately listed as suspected placeholders to be checked, and are not automatically deleted, nor are real plans filtered by event names.
- **Archiving failed and retrying**: The book-eating tool identifies the original business request before upgrading, packaging, and generating events; it only submits the original package if it is consistent with all outputs, and retains the evidence to reject when the author makes modifications or the receipt conflicts, and no repeated compensation is given.
- **Author Editor and Book Warehouse Boundary**: Save and replay to retain existing dirty buffers; book id Ambiguity, overlap between shared study room and book warehouse,Windows Manuscript aliases and other circumstances clearly protect the original document.
- **Audit, sedimentation and index consistency**: Review and bind the current input to distinguish between module completion and pending issues; the latest record with the same name is used for ledger correction, and old memory collisions are not overwritten; the status is updated truthfully after index cancellation and cache isolation.

### Changed

- adapt DSH 0.1.7 original source of information,tool-role The results are bound to the sidebar of the main session, and the author's memory directory is retained for deduplication, save notifications, and repeated no-operation termination.
- Provider configuration moved to native profile The form retains three independent setting entries; hot update cancels old requests, conflicts retain unsaved drafts, and credentials continue to be stored independently.
- #168 The round-by-round rules injection switch has not been added for the time being; it is still recommended to change the dialogue after each chapter is finalized and settled, and then continue after checking from the book warehouse.

### Documentation

- **Impact check after saving (#167)**: Distinguish between study room saving, external editing, notification delivery and actual verification completion, and follow-up steps after notification failure and interruption. The original loop repair is retained, and external file changes or file tree refreshes are not considered to have been notified to the master.
- #162 The review backlog comes from the same source and #163 of production seed Remove, keep and review.

## [0.1.0-preview.6] — 2026-09-25

Fixed repeated design calls, review write-backs and rapid design processes after the author saves them, and completed graphic tutorials for novices. The main package is upgraded simultaneously with the full version; the embedding provider maintains 0.0.8. The upgrade will not automatically rewrite the placeholder design or historical deviation of the old book, and the real content needs to be added according to the progress prompts.

### Fixed

- **Repeatedly update the contract after saving the study**(#167): Save notification convergence for verification and report; six types of design tools clearly distinguish between successful no-change and failed submission. The same round ends when the same successful no-operation is repeatedly performed, retaining the author's ability to continue modifications in the next round. Retest for synchronization constraint failure and disable automatic window rolling.
- **npm publisher's `latest` Judgment**:npm The first version of the package will also be marked as `latest`(Whether or not specified `--tag preview`), and the tag is not allowed to be deleted.preview.5 When first launched, all three packages were successfully uploaded, but the publisher regarded this fixed behavior as pollution and failed in the verification phase after uploading. only now registry There is an official version, and `latest` Reject only if it is still pointing to the preview version; hold it at the same time as the first release `preview` with `latest` considered normal.
- **Review write-back to-do list**(#162):`novel_record_review_findings` The "Module to be written back" was previously only filtered from the module keys that already have audit records. Both the first round and the reset round returned empty, with "Complete": false"Contradiction, Lord Agent If you see "Module to be written back: None", it will stop early. Now it has the same origin as "Complete" (the complete set of registered modules minus the write-back), and a new "number of dispositions to be inherited": after reset, the number of temporary dispositions to be inherited and the inheritance rules of the previous round of dispositions are clearly displayed.
- **without experience seed The book I built is stuck in "World Building"**: Open writing threshold only recognizes modules registered in the module declaration. Previously, it was only used for testing. seed It will be registered, and books whose world book entries have been confirmed by tools cannot pass this step. It was here when the book was built `world book/module declaration.md` Register the minimum module (character profile, world rules).
- **Window threshold prompt for confirmation details**(#163): When the chapter name does not match the window entry, the currently accessible entry names will be listed in the prompt, so there is no need to retry the window.
- **Paragraph boundaries for empty design tips**: Unmarked sibling titles also end the previous part, and empty subtitles are HTML Comments no longer pretend to be text; design skills supplement native reading requirements and speed/Differences in step-by-step paths.

### Changed

- **seed Test instead/For walk-through only**(#163,#165):`novel_seed_min_design` Only the placeholder confirmation status is written (each section is only marked with "Confirmed" and no text), but it was previously the author's "quick start writing" entrance. Now the default is not to register: test experience `testTools` Turn on, check and set environment variables `WEBNOVEL_TEST_TOOLS=1`. "Tone Design" Path A Change to Agent The entire design is drafted at once based on a snapshot of the idea. The author reviews and confirms the design and then writes it using existing design tools.
- **Mark "Confirmed but no content"**(#165): The progress card is marked "No content" line by line and summarized at the beginning of the card.`novel_get_story_status` A new "Confirmed No Content" list has been added to the design interface; it only prompts for supplementary content and does not change the derivation.

### Documentation

- Added graphic tutorials for beginners, interface button reference and enhanced index guide, supplemented the field-by-field configuration of the main model; corrected the cost instructions for background indexing, query outgoing and re-identification scenarios. The tutorial uses the installation command of this version and indicates the demo version with pictures, and the storyboard is moved out of the reader's text.

## [0.1.0-preview.5] — 2026-09-21

preview.4 The distribution is built on Windows runner failed. This version only fixes the release link. The product code is the same as preview.4 Same.

### Fixed

- **Issued and accepted Windows Permissions**:Isolate loading acceptance to Node The read authorization previously only had one spelling, hosting runner The temporary directory of 8.3 short name (`RUNNER~1`) and the standard long name, if they do not match after standardization, they will be rejected (`ERR_ACCESS_DENIED`). Now the four spellings of short name, canonical name, trailing delimiter and temporary directory wildcard are granted respectively according to reading and writing, ordinary permissions and hosting runner All can pass.
- **Full version uninstallation acceptance**:`pnpm remove` No `--registry` option, remove meta The package will re-parse the dependency tree, so go to registry Failed to find the unreleased main package. in isolation instead profile of npmrc middle point to temporary local registry.

## [0.1.0-preview.4] — 2026-09-21

Prepare for the first time npm Preview version released, restore full version meta Package release and complete installation acceptance.

### Added

- **npm Issuance process**: for `@netesy/writer@0.1.0-preview.4`,`webnovel-embedding-provider@0.0.8`,`@netesy/writer-full@0.1.0-preview.4` increase Release Automatic upload after publication (dist-tag `preview`). Check all packages with SHA256 Upload the same later tarball;Rerun only skips registry Byte-identical version.npm The workflow can be executed after success `dsh plugin add @netesy/writer@preview`,GitHub Release Keep the same byte tarball.
- **Full version recovery**:increase DSH combination configuration,`dsh plugin add @netesy/writer-full@preview` Install and enable both the main plug-in and optional embedding providers; add independent profile Loading, unloading and reinstallation acceptance.

### Changed

- **Build tool upgrade**: Source code construction and host plug-in management are unified into pnpm 11.27.1, eliminate pnpm 9.x 25 Exposed build environments with unfixed security advisories (including lock file integrity bypass);`allowBuilds` Release only esbuild/koffi.
- **Windows test**: Connect each dependency according to the real path. Normal permissions can run host integration tests and no longer require directory creation. symlink.
- **Embed settings client**: The module registration name is read from the actual package name, fixing the problem that the old internal name is still registered after the name is changed.

## [0.1.0-preview.3] — 2026-09-21

The first development preview for public installation.`writer-v0.1.0-preview.1` with `writer-v0.1.0-preview.2` Tag exists but has no corresponding Release: The distribution of the former is built on GitHub Windows runner superior cause `core.autocrlf` Check out the generated license text as CRLF while being rejected by the clean tree check; the latter in the same runner Install isolation on DSH Host exceeds 4 Minutes are terminated by the acceptance script's own timeout. This version only corrects the release process, product code and preview.1 Same.

### Changed

- **Unified package naming**: Optional embed provider provided by `@webnovel/embedding-provider` renamed `webnovel-embedding-provider`, public distribution packages no longer use the internal scope
- **full version meta Package temporarily available**:`@netesy/writer-full` The dependencies (main package and embedded package) have not yet been published to npm, local tarball The installation will be pnpm parse to registry And 404;Package to be released to registry will be provided later with the release

### Migration

If you have installed the old `@webnovel/embedding-provider`:
1. Uninstall:`pnpm remove @webnovel/embedding-provider`
2. Install new version:`pnpm add path/to/webnovel-embedding-provider-0.0.8.tgz`


### Fixed

- `.gitattributes` Cover `.txt`,`.css`,`LICENSE` With dot files, generated third-party license text can be used in any Git The end of line setting is consistent with the warehouse.
- Release workflow disabled before checkout `core.autocrlf`;Installation acceptance relaxes the host installation steps to 15 minutes.
- Death lease recovery test interrupts child process outside bookstore lock; fixture cleanup timeout relaxed to 60 seconds.
- Backup guide supplement Windows Whole directory recovery and read-only Git Object handling.

### Added

- Local novel book warehouse, work design, chapter outline, writing, reviewing, revising, finalizing and memorizing processes.
- Native study room editing, final draft retrieval, chapters/Associative views and final export.
- Volume summary candidates, end-of-volume reconciliation, and file status recovery after suspension.
- Open source code construction, automated inspection, installation package verification, contribution specifications and usage tutorials.

### Packaging

- main bag `@netesy/writer`, running skills and scripts are delivered with the package.
- Optional `@webnovel/embedding-provider` 0.0.8: Embedding, scene recognition and rearrangement; disabled by default during first installation.
- inheritance GPL-3.0-only, complete the actual inline dependency license and source code materials.

### Compatibility

- Windows;Node 22.19.0 from 22.x or 24.x, recommended 24.15.0;pnpm 11.27.1(Source code construction and host plug-in management are unified);DSH 0.1.5-rc.2.
- The configuration and book warehouse contract may change during the preview period, so back up before upgrading.v6/v7 Book Warehouse has no automatic migration commitment.
- tarball Use the installation path without spaces; keep the main package npm Release protection, via GitHub Release Distribute.

### Known limitations

- Linux/macOS Product installation and browser acceptance have not yet been completed.
- API Connections, model effects, rate limits, and billing are determined by the service selected; unit tests are not representative of real model quality.
- Not supported Web The workbench is directly exposed to the public network without protection.

## [0.1.0-preview.2] — 2026-09-21

Not produced Release(See preview.3 illustrate).

## [0.1.0-preview.1] — 2026-09-20

Not produced Release(See preview.3 illustrate).
