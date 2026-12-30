# Maintainer command line installation and package name migration

Use by novices [DSH Plug-in management page](../user/install.md). This page is currently under maintenance Web profile Or for users of offline packages, supporting **DSH 0.4.0-alpha.2**.

> [!WARNING]
> DSH `0.4.0-alpha.2` will upgrade the workspace storage to v3 and writes in the session log `environment/change` event, run profile Unable to return directly to `0.3.x` host. Be sure to back up before upgrading or verifying, or create a new independent profile.

Node.js Requirements:Writer 0.0.1 Plug-in package with DSH `0.4.0-alpha.2` CLI Unified requirements `^24.22.3 || >=26.13.1`(Desktop version comes with Node 24.22.3 runtime).

```powershell
dsh --profile writer --from-default-profile web --dump-config
dsh plugin --profile writer add @netesy/writer@0.0.1
dsh plugin --profile writer add @netesy/writer-retrieval@0.0.1
dsh plugin --profile writer add @netesy/writer-companion@0.0.1
dsh --profile writer
```

Already profile No longer initialized.Desktop use your own desktop profile, do not apply Web Templates; priority is given to management on the desktop plug-in page. Offline installation of single package `.tgz` when placed in a directory without spaces.

Use full version `@netesy/writer-full@0.0.1`, choose one of the above writing and retrieval entry points; the two dependencies are from npm Download; Desk Pets are always independently selectable.

## Old package migration

Stop the instance first and back up profile and works. Only uninstall the old entry that was actually installed:webnovel-embedding-provider,@linfengqaqtat/dsh-whale-companion, or old full. Then install the new version. Do not keep old and new packages in the same enablement configuration.

if cordis.patch.yml explicit in name Override, reference the module webnovel-embedding-provider(and /scenes,/reranking) replaced by @netesy/writer-retrieval Corresponding to the entrance, the table pet module is replaced by @netesy/writer-companion. entry id still webnovel-embeddings,webnovel-scenes,webnovel-reranking,whale-companion;reserved config and credential references, do not globally replace these stable id. Check first dump-config, restart and verify the settings.

Windows Replacing a loaded package may encounter occupancy. Use the application menu to completely exit and then reinstall the same distribution original, verify the actual installation files; do not delete profile Or works to solve missing packages.
