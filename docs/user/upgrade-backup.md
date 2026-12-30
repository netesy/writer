# Backup and uninstall

## Backup

1. Stop the running DSH profile instance.
2. Copy the full workspace directory and the DSH profile directory to a safe place.
3. To restore, stop DSH first, move the damaged directories aside, then copy the backup back.
   On Windows, `.git/objects` files may be read-only; clear the read-only attribute or use `robocopy /MIR`.
4. After restoring, run `git -C <book directory> status` and `git -C <book directory> fsck`.

## Uninstall and reinstall

1. Stop this first profile instance.
2. run `dsh plugin --profile writer list --depth 0`, view the direct installation items.
   `remove` Removes only specified direct installs. full You cannot uninstall a single package.

| Actual installation combination | `dsh plugin --profile writer remove` parameters after |
| --- | --- |
| only full, or the switch has been completed | `@netesy/writer-full` |
| Main package only | `@netesy/writer` |
| Provider only | `@netesy/writer-retrieval` |
| The main package and provider are installed separately | `@netesy/writer @netesy/writer-retrieval` |
| full Mixed with single packs | full plus the name of the single package that actually exists in the list |

For example, two single packages have been installed and you want to uninstall the entire package:

```powershell
dsh plugin --profile writer remove @netesy/writer @netesy/writer-retrieval
dsh --profile writer --dump-config
```

> [!CAUTION]
> Do not pass uninstalled package names together. Otherwise pnpm This uninstallation will be rejected.
> Delete only full Afterwards, the independently installed master package or provider will remain. Not installed at all full when, delete full The command will report an error and will not remove the single package.

3. After uninstalling the entire set, check that it is no longer in the configuration. `webnovel`,`webnovel-embeddings`,`webnovel-scenes`,`webnovel-reranking` and `webnovel-graph`.
4. Check that the above three packages are not included in the direct installation list.
5. Follow the installation tutorial to reinstall.
   Uninstalling does not delete or clear the author's library, study, settings, or model credentials. pnpm shared cache. The preserved author information does not belong to repeated installations.
