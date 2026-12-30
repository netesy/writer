# v8 Maintenance and release specifications

## Branches and commits

public v8 Only topics based on public history will be accepted PR. Submit title using fix/feat/docs/chore etc., write down the final behavior clearly; do not upload internal development records.v6 Still with master As the default entrance, the two product lines will not merge with each other.

Maintainers with additional private development repositories must first add the public PR Reflow and synchronize new public changes. Synchronization should check additions, deletions and upstream HEAD;Do not cover unknown contributions, forcefully promote public threads, or use `push --all`,`--mirror`, batch label push publishing. The development warehouse is pushed by pre-push hook Hard interception by private path (`tools/git-hooks/pre-push`,`pnpm install` automatically enabled);`--no-verify` Bypassing is considered a breach of public boundaries.

## version

main bag `packages/bundle/package.json` It is the true source of the installation package version, the root workspace Sync this version.`pnpm check:version` Check CHANGELOG;When issued `RELEASE_TAG` must be equal to `writer-v<version>`.


tag,CHANGELOG, package versions and attachments must correspond. Do not replace bytes that have already been released with the same version; release a new version if there are errors. Source code/The reproducibility of the packaging bit level is not guaranteed. The same generated file must be used for acceptance and upload. tgz.

## small range GitHub beta version

When directed retesting has been incorporated into the repair, only the main plug-in can be provided `X.Y.Z-preview.N` Test package, not released npm. The official version, four-package dependencies and official installation tutorials in the source code maintain the same stable baseline;`build-test.mjs` Derive the main package version according to the public recipe in the temporary directory outside the source code, and put `publishConfig.tag` set to `preview`. List clearly differentiates `sourceVersion`, test version and public submission, the source code attachment contains the build recipe.

```text
pnpm exec node scripts/release/build-test.mjs --version 0.0.1 --out <new empty directory>
node scripts/release/install-smoke.mjs <The same test main package.tgz>
```

The build entry only accepts clean public source code and reuses the main package to build,`pack-check <tgz> --github-test`, eight independent skill entrances and corresponding third-party source code collection. Ordinary `pack-check` and official publishers still only accept official channels. The test package must be installed through the main package outside the source code, and the real Loader, uninstall and reinstall, and actual package diagnosis of target defects; no model services or real works required.

Test label usage `writer-test-v<beta version>`, bind the accepted public v8 Submit. it doesn't trigger `writer-v*` The four-pack formal workflow. Manually upload the same main package, public source code, third-party source code, build recipe, version list and SHA256SUMS, with GitHub `prerelease=true`,`latest=false` Release. Don't call formal on test tag npm workflow, and do not repackage and overwrite the uploaded original.

The test instructions must state the repair scope and applicable DSH Baselines, installation methods, and unproven environments. Installing a new package does not modify an existing book warehouse; readable output does not mean that all checks passed.

## Before release

1. publish PR Update version, lock file,CHANGELOG, support matrix and essential tutorials.
2. CI Fully green, discussed and resolved, public content scanned and dependent license verified before merged v8.
3. in clean public checkout Perform full tests, builds and live tarball Check. The root test covers the tests of all packages and is merged into v8 When `v8-required` Verify all test shards,Tag There is no need to repeatedly run four-shard unit tests during the release phase; the workflow regression checks the coverage list to avoid omissions or repeated executions.

## Generation and acceptance

```text
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm test:release
pnpm release:build
```

`release:build` Reject dirty source code, non-public files and non-empty output directories; check the statement after building,pack Once, check the main package and optional packages, and generate the corresponding source code, third-party source code materials, public version list and SHA256SUMS. The output defaults to `.tmp/release/<version>/`.

When only fixing release tools after tag creation, new public tools can be downloaded from the reviewed checkout run `pnpm release:build -- --source <Clean original label directory> --out <New empty directory>`, and set `RELEASE_TAG`. Source code HEAD Must be equal to the tag, version equal to manifest.publicCommit Still from the original source code. If the previous packaging has been completed and only the source code attachment collection failed, additional `--packages <Original four pack catalog>` reuse original tgz, re-perform real package checking; it is prohibited to use it to replace published attachments or bypass source code/Installation acceptance.

Third-party source code location from the reviewed tool upstream-sources.json. Accurate upstream commits must be provided by default; some old packages do only provide npm distributed TypeScript When source code, only the exact version can be explicitly recorded registry Original integrity, source code file number and content summary. Missing files, inconsistent content or bytes will still be rejected, the list is clear sourceKind and no upstream commits, no forgery gitHead.

Execute on the same main package, optional package and full version generated `pnpm release:smoke -- <main.tgz> <embedding.tgz> <full.tgz>`. It's newly installed and fixed DSH, create the main package and the full version of the independent Web profile, run real in an environment with unreadable permissions in the source directory. Loader, and then check to uninstall/Reinstall. first time npm Before publishing, temporary local registry Provide a full version of the same batch of two exact dependencies tarball, other public dependencies turn to npmjs;after release `--registry` Use throughout the acceptance process npmjs. need npm Follow Node provided CLI;The output directory is reserved for fault investigation, and the report cannot pretend to be a real model creation and acceptance.

Manually re-check the browser entry, configuration and synthesis of the first chapter tutorial. The cost of calling model services is recorded separately; program regression is not used to replace model quality judgment.

## Tags and drafts

from accepted public v8 Submit create unique `writer-v*` tag, explicitly push the tag.v8 Release The workflow will confirm the submission's ownership and verify that the submission has been passed. `v8-required` Check and execute version/audit/Publish the test, generate and accept attachments, and then create draft. Workflow does not overwrite existing Release.

Issue/PR template in default master Take effect.v8 of CI Use push/pull_request;Issuance and use tag push. only put v8 of workflow_dispatch/schedule It cannot be used as a regular operation entry on the default branch.

Maintainer check draft of tag, public SHA,version,SHA256, attachments and instructions will be released later. Official version prerelease=false,latest=true,README Download links point to explicit releases; default branches remain master,v6 The history and installation entries remain unchanged.

## npm Official package release

from 0.0.1 Starting from now, there are four public package synchronized versions: Writing, Search Enhanced, Whale Girl, and Full Version.publishConfig Fixed public/latest/npmjs. root workspace with @webnovel/* Not published. old preview Tags retain history and will not be updated again.

Release When a draft is generated, the publisher checks the public SHA,tag, four packages of identity, version, checksum, license and full Accurate dependencies, for all packages to be released first dry-run, and then allow uploading. The same version can only accept byte-consistent retries and cannot be repackaged and overwritten.

formal Release Set prerelease=false,latest=true. Release for use v8-npm-publish.yml, by warehouse NPM_TOKEN secret Inject in publish step NODE_AUTH_TOKEN;setup-node for npmjs Configure authentication.token Four packages must be allowed to be released directly and meet the package requirements 2FA Requirements, cannot use temporary permissions only token.id-token: write only for provenance Proof of origin. Verify npm latest with SHA512 After that, run blank again profile of registry Installation, uninstallation and reinstallation acceptance.token Release drafts and products are retained when missing, expired or without permission, and the release cannot be declared complete.

The local default is only preflight:node scripts/release/publish-npm.mjs --assets <Attachment directory>.--verify-only Check registry;--publish only in Actions Available in .

publish workflow `phase=publish` Submit four original packages, followed by inspection of the master package, search and full versions registry Visibility.npm Processing may continue for nearly an hour after receiving the upload; a three-pack version is required or latest When not ready, the summary displays **Release pending registry processing**, the installation and public draft steps are skipped. The table pet is processed independently, and it is not polled to block the main release; the release instructions must make it clear that the table pet is not waiting for registry Installation verification. Completion of uploading does not mean that the required three packages have been released and verified.

After confirming that the version is visible, run it under the same label `phase=verify`:

```text
gh workflow run v8-npm-publish.yml --ref v8 -f release_tag=writer-v0.0.1 -f phase=verify
```

verify stage not running npm publish, do not carry npm token. Four packs of accessories and manifest Still fully verified;registry Checked and passed `--exclude-companion` Only check the main package, search, full version version,latest with SHA512, and then make independent decisions on these three packages. registry After installation and acceptance, the draft will be made public only after success. Any required packages are missing, hash mismatches,HTTP Errors or failed installations still fail the process. This exclusion option cannot be used in upload mode, and submitted table pets will not be retransmitted. new Release Titled `DSH Writer v<version>`, the label is still `writer-v<version>`.

CI For fragmentation, diagnosis and historical failure analysis, see [CI Maintenance instructions](ci.md).

Manual process requires downloading unpublished draft attachment, therefore publish and installation job of GITHUB_TOKEN need contents: write(Only read permission will be reported release not found). This is related to npm token separate:NPM_TOKEN Still only inject publish The upload steps,installation Not carried npm Credentials; after installation verification passes finalize Just made public draft.

tag The original installation acceptance during the build phase must be passed in --companion <Desk favorites from the same batch.tgz>.npm after release registry Installation acceptance only verifies the main package, retrieval and full version; Desktop registry The installation is independently verified and does not block the main distribution.full It only relies on writing and retrieval, and Desktop is installed independently. Users install it through the sidebar plug-in page. For advanced commands, see [CLI Maintenance instructions](cli-install.md).

### Early days preview Release record

The following content remains for early preview releases registry experience, no 8.x Release steps.

### After the first `latest`:npm fixed behavior

npm Will wrap it up**first version**Also marked as `latest`, even if the upload specifies `--tag preview`;registry Delete not allowed `latest`(`npm dist-tag rm <package> latest` Return 403), can only be used `npm dist-tag add <package>@<version> latest` Move to another version ([npm/cli#8490](https://github.com/npm/cli/issues/8490)). Therefore:

- After starting `latest` with `preview` It also means that the first preview version is in a normal state and does not need to be "restored". Publisher only in registry There is an official version, and `latest` It is considered contaminated only if it still points to the preview version.
- When the first official version is released npm will automatically `latest` Move over; use it for future previews `--tag preview` Upload will not be touched again `latest`.
- Always write user-oriented installation commands `@preview` or a precise version;`dsh plugin add @netesy/writer` Will be installed without label `latest`, it happens to be a preview version during the initial launch period, and will be installed into the official version after the official version is released.

2026-09-22 The real first release (`writer-v0.1.0-preview.5`) Confirmed two registry Behavior: Pre-release 404 can be CDN cached for five minutes; three new packages were explicitly `--tag preview` All appear at the same time after uploading `preview` with `latest`. The publisher at that time regarded the latter as pollution and failed in the verification phase after uploading (three packages have been uploaded, the bytes are consistent with the attachment,provenance OK) and then try to clear `latest` The recovery workflow is in registry at 403, both of which have been corrected according to the above rules. The publisher now uses independent query parameters to bypass the old cache and perform up to 40 wheel, interval 3 Visibility check in seconds (single request timeout 30 Second). cannot rely solely on CLI The upload success line or the specified `--tag preview` It is announced that the issuance acceptance has been passed.

### Trusted Publishing Historical configuration and first initialization

2026-10-03 Restore as requested by the maintainer npm token Certification, the previous section is the current process. The following remains the same as before OIDC Configuration and first initialization experience; existing trust Does not replace current workflow requirements NPM_TOKEN.

npm >=11.5.1,Node >=22.14.0 support GitHub-hosted Actions of OIDC Publish; Workflow fixed installation npm 12.0.1, granted id-token: write, publisher requirements Actions of OIDC environment rather than long term npm token.

for each package npm Settings → Trusted Publisher Use GitHub Actions,owner for netesy,repository for writer,workflow for v8-npm-publish.yml,environment Leave blank. enable Allow npm publish, can be published directly; only stage publish Candidates still need to be approved by the maintainer.

The package must exist before it can be configured trust.npm Latest [staged publishing](https://docs.npmjs.com/staged-publishing/)(2026-09-29 Update) Support for new packages: staging real releases after interactive login tgz, will be created publicly 0.0.0-stage Placeholder; maintainer via web page or CLI add 2FA Candidate content is published only after approval.npm stage request >=11.15.0. cannot be from GitHub OIDC Direct initialization does not exist at all and has not been configured yet. trust packages; don’t release fake code as placeholders.

For the generated immutable tag, cannot move tag Or repackage. Registerable from the default branch workflow_dispatch Entrance selection v8 branch and original release_tag: Tool from Reviewed v8 Obtained, the source code is as it is tag checkout, check manifest.publicCommit Yohara tag HEAD Original attachment after consumption.registry After the installation acceptance is passed, it will be released by the workflow. draft for Latest;GitHub token Publishing will not trigger the publishing process in the old tag again.

Browsers may require passwords and 2FA. Maintainers complete account verification themselves and do not write passwords or verification codes into the warehouse or logs.npm whoami only reflect CLI Login does not mean Actions OIDC The configuration is valid. Actual four-pack release vs. registry Installation verification is proof of success.

Official information:[Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) · [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/) · [Staged publishing](https://docs.npmjs.com/staged-publishing/).

## Failure and recovery

The release acceptance of skill scripts must be finalized tarball, cannot just check the file or Host Loading.`pack-check` The synthesized book warehouse will be prepared outside the source code and called `check-standalone-cli.mjs` Traverse eight entries; child process clears `NODE_PATH`,`NODE_OPTIONS` and `DSH_*`, prohibits reading from the development warehouse, and does not provide host dependencies or write permissions. Check CLI Quote only Node Built-in modules, valid outputs, parameters/Missing input failures and bookstore snapshots. Failure of any entry will block existing CI with `release:build`;Host Installation and shared instance verification are still performed independently.

In case of failure, check records and drafts will be retained and the release will not be declared successful. Use new submissions and new preview versions when source code needs to be changed; workflow checkout yes tag, publisher fixes on the branch do not automatically roll into the old tag rerun, nor can you rewrite the old tag. Post-release issues are addressed with fixes and known issue notes. 

## community and dependence

External contributions are reviewed by the maintainer; a single maintainer does not set up a second person that cannot satisfy the requirement for review. protect v8 Required checks, resolved discussions, and push bans/No deletion rules.Actions Use fixed commit, minimum permissions,fork PR No secret or publishing rights granted.

Dependency change review lockfile, actual inline manifest and original license; high-risk vulnerabilities need to be fixed or given a verifiable scope/Disposal Records. If regular updates are enabled in the future, in master Configure and explicitly point to v8, to avoid accidentally modifying old product lines.
