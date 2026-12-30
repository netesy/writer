# DSH Writer full version

Writer 0.0.1 adapt DSH 0.4.0-alpha.2(No longer backwards compatible 0.3.x;For earlier versions, see the installation tutorial version correspondence table). The installation range is `>=0.4.0-alpha.1 <0.5.0-0`, plug-in package requirements Node.js `^24.22.3 || >=26.13.1`(The desktop version comes with its own runtime); actual verification is recorded according to the specific version.

[Product homepage](https://netesy.github.io/writer/) · [Installation tutorial](https://netesy.github.io/writer/docs/install.html)

> Writer 0.0.1 Supporting **DSH 0.4.0-alpha.2**.

`@netesy/writer-full` Install both the main plugin and optional embedding providers via DSH Load one copy of each combination configuration.

open Markdown After the manuscript, in **Open method** Select **Markdown** View header fields and code blocks. switch back **edit mode** You can continue editing, and unsaved text will be retained.

## Installation

Supporting DSH 0.4.0-alpha.2. in sidebar“plug-in → add plugin”input `@netesy/writer-full@0.0.1`, verify and install and apply the changes. See the steps[Installation tutorial](https://netesy.github.io/writer/docs/install.html).

Full version bundled with writing workbench and search enhancements 0.0.1, excluding Whale Girl. It is written with separate installation/Choose one of the two search options, do not enable both entrances at the same time. Back up the old version first, uninstall the old entry, and then install the new version. For details, see [Installation and migration](https://github.com/netesy/writer/blob/v8/docs/user/install.md).

The retrieval assistance function is turned off by default, and you need to configure the model and credentials yourself; the main chat model is also configured by the user, and the package does not include model quota.

## Update and uninstall

0.0.1 adapt DSH 0.4.0-alpha.2 Directory listening interface is no longer compatible DSH 0.3.x;For earlier versions, see the installation tutorial version correspondence table. The pending package prepared in the old version must be prepared and rechecked again. updatefullThe main package and retrieval will be updated simultaneously. Back up data first. See [Editor tutorial](https://github.com/netesy/writer/blob/v8/docs/user/editor.md) and [Backup and uninstall](https://github.com/netesy/writer/blob/v8/docs/user/upgrade-backup.md).

stop this profile After the instance, install the new exact version and reboot. Uninstall the full version:

```powershell
dsh plugin --profile writer remove @netesy/writer-full
dsh --profile writer --dump-config
```

only through full When installed (or the switch above has been completed), uninstall full The combined configuration of the main package and provider will be removed. If you still have independent installation items, uninstall them. full They will not be removed; not installed full , you cannot use delete full command to uninstall the standalone package. A complete uninstall requires removing the profile For actual installed entrances, see [Uninstall and reinstall](https://github.com/netesy/writer/blob/v8/docs/user/upgrade-backup.md#Uninstall-and-reinstall).

Uninstalling does not delete works, settings, and credentials, nor does it clear pnpm shared download cache.
GitHub Release Also available in full version tarball; Its two dependencies still need to be derived from npm Download, cannot be regarded as a completely offline all-in-one package.

Complete installation and usage tutorial:[Public use documentation](https://github.com/netesy/writer/tree/v8/docs/user). See the upstream default statement [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
License:[GPL-3.0-only](LICENSE).
