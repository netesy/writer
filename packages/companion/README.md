# Whale girl table pet

Writer 0.0.1 adapt DSH 0.4.0-alpha.2(No longer backwards compatible 0.3.x;For earlier versions, see the installation tutorial version correspondence table). The installation range is `>=0.4.0-alpha.1 <0.5.0-0`, plug-in package requirements Node.js `^24.22.3 || >=26.13.1`(The desktop version comes with its own runtime); actual verification is recorded according to the specific version.

[Product homepage](https://netesy.github.io/writer/) · [Installation tutorial](https://netesy.github.io/writer/docs/install.html)

independent DSH Plug-in helps you write in the window. Can be installed separately or with DSH Writer Used together with the novel plug-in.

0.0.1 Issued in the same batch, adapted simultaneously DSH 0.4.0-alpha.2,Cordis 4.2 with React 19, there are no new changes to the table pet function. Table pet is optional and not included full Medium; users who do not use Desktop do not need to install it due to the main package upgrade.

## Installation

Supporting DSH 0.4.0-alpha.2. in DSH sidebar“plug-in → add plugin”input `@netesy/writer-companion@0.0.1`, check the preview and install it, and follow the prompts to enable or restart.

The installation package carries all running materials, no need Dola network connection,Python,FFmpeg or additional model configurations. Desk pet is still there DSH Displayed in the window, not Windows Global floating window. old @linfengqaqtat/dsh-whale-companion Disable the installation entry first and do not enable it at the same time as the new package; see for details [Installation and migration](https://github.com/netesy/writer/blob/v8/docs/user/install.md).

## Use

- Appears by default in DSH Bottom right of the window; drag the character to adjust its position.
- Click the character to interact, right-click or next to the character `···` Open the menu. The keyboard can focus on the character,Shift+F10 Open the menu.
- Menus can be resized, rested, previewed in action, hidden and reset. settings → Universal → The Whale Girl table pet can be restored to display.
- Position, size, and display preferences are saved in the current client and retained after refresh.
- Conceiving, writing, and waiting for responses follow the current main session; successfully ending the playback completes the action. The writing action represents text output, not that the file has been saved.
- It will rest after two minutes of idle time and wake up when the operation interface or new work starts. Hide and pause animations in the background, and the system uses static drawings when reducing dynamic effects.
- If the animation fails to load, it will be downgraded to a static drawing; you can try again by redisplaying it.

Exit/Uninstalling only removes desktop pets, and works and conversations are not affected.CLI Close this before uninstalling profile Running example:

```sh
dsh plugin --profile writing remove @netesy/writer-companion
```

## develop

```sh
pnpm --filter @netesy/writer-companion typecheck
pnpm --filter @netesy/writer-companion test
pnpm --filter @netesy/writer-companion build
pnpm --filter @netesy/writer-companion pack-check
```

For the production method and source of the material, see MEDIA.md. This package is managed independently and is not automatically added to the novel. full Installation combination.
