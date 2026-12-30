# Webnovel Writer · Online writing workbench

Writer 0.0.1 adapt DSH 0.4.0-alpha.2(No longer backwards compatible 0.3.x;For earlier versions, see the installation tutorial version correspondence table). The installation range is `>=0.4.0-alpha.1 <0.5.0-0`, plug-in package requirements Node.js `^24.22.3 || >=26.13.1`(The desktop version comes with its own runtime); actual verification is recorded according to the specific version.

[Product homepage](https://netesy.github.io/writer/) · [Beginner's Tutorial](https://netesy.github.io/writer/docs/beginner.html)

> Writer 0.0.1 Supporting **DSH 0.4.0-alpha.2**.

DSH plug-in `@netesy/writer` A writing workbench is provided.0.0.1contains12writing and maintenance skills and eight script entries.
Writer Plug-in package with DSH `0.4.0-alpha.2` CLI Unified requirements Node.js `^24.22.3 || >=26.13.1`(The desktop version comes with its own runtime).DSH The minimum compatible version is 0.4.0-alpha.1. license GPL-3.0-only.

open Markdown After the manuscript, in **Open method** Select **Markdown** View header fields and code blocks. switch back **edit mode** You can continue editing, and unsaved text will be retained.

## Installation

in DSH 0.4.0-alpha.2 Desktop sidebar opens“plug-in → add plugin”, input `@netesy/writer@0.0.1`, verify and install and apply the changes. The desktop version comes with its own runtime and does not require additional installation. Node/pnpm.

The following is an advanced user creation independent Web profile method, not reserved for desktop `desktop` profile:

```powershell
dsh --profile webnovel --from-default-profile web --dump-config
dsh plugin --profile webnovel add @netesy/writer@0.0.1
dsh --profile webnovel --host 127.0.0.1 --port 6104 --no-open
```

The output of this process is token The link opens the page. Create a new conversation and select **writing mode**, the packaged skills are automatically discovered in this mode, and there is no need to set up a skill directory.
Don't also enable old development file patch Entrance with formal installation. Models and credentials are configured in the hosting settings.
Embed provider `@netesy/writer-retrieval` Is an optional standalone package that provides semantic retrieval enhancements.
Executable `dsh plugin --profile webnovel add @netesy/writer-retrieval@0.0.1` Add an embed provider. You can also use the same versionfullInstall both together, do not enable single package andfull.

## Update and uninstall

Stop specifying first profile running instance, then install the target precise version and restart (this version is `@netesy/writer@0.0.1`).
After uninstalling, you can execute the above installation command to reinstall:

```powershell
dsh plugin --profile webnovel remove @netesy/writer
dsh --profile webnovel --dump-config
```

Uninstalling the plug-in will not delete the work library. Installation does not require source code, build on installation or npm Account number.tarball Place it in a directory without spaces and check the correspondence. Release provided SHA256. Downloading host dependencies for the first time may still require an Internet connection.

## 0.0.1 Version notes

This version adapts DSH 0.4.0-alpha.2 Directory monitoring interface is no longer backward compatible DSH 0.3.x;For earlier versions, see the installation tutorial version correspondence table. Pending packages prepared in older versions must be prepared again, rechecked, and then submitted for finalization. Back up data before installing. The installation does not migrate manuscripts or conversations.

Editor supports selections/Right-click to rewrite, continue, review comments and accept inline. You need to save it after adoption. See you in tutorial [New editor graphic description](https://github.com/netesy/writer/blob/v8/docs/user/editor.md).

**Confirm chapter length in the work contract.** Keep the existing “Reading experience and emotional commitment” content and add target and range values through the contract tool. Without configuration the tool still works, but range checking is disabled.

This search and table pet are simultaneously upgraded to DSH 0.4.0-alpha.2 with React 19, installation is still optional;full Aggregates the main package and search, does not include table pets, and does not repeat the installation with the single package entry.

## public documents

Current main package 0.0.1. For complete installation, configuration, first chapter and backup tutorial see [Public use documentation](https://github.com/netesy/writer/tree/v8/docs/user).

The original declaration of the third-party component can be found in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), the license text is placed with the package licenses/. The source code and checksum are determined by the corresponding GitHub Release provided.

Dismantling of reference novels: Authors are supported to bring their own TXT/EPUB, first pre-check and register the source, then select the scope and check the processing permission of the configuration model service; progressive disassembly, breakpoint recovery and version verification. Mechanics remain in the reference library, new ideas enter the inspiration pool through fixed version references, and old entries are compatible. The original reference text is not provided with the package and will not be downloaded or processed. DRM.
