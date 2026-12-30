# GitHub Pages Site maintenance

Public repository product sites are hosted by `site/build.mjs` Generate: An introductory homepage (including video, workflow, installation steps) plus `docs/user/*.md` Rendered document page. Generator reuse `packages/bundle` locked markdown-it, no new dependencies are introduced; the version number and supporting host version are taken from `packages/bundle/package.json` and `dsh-baseline.json`, not hard-coded in the site source code.

## Local build and preview

```powershell
pnpm pages:build            # Output to .tmp/pages, missing link/The picture failed directly
node site/build.mjs --strict  # Missing anchor points are also considered failures (default only warns)
npx serve .tmp/pages        # or any static server
```

For custom output `--out <Directory>`. Only allowed in the warehouse `.tmp/` A dedicated subdirectory under the warehouse; an independent product directory can be selected outside the warehouse. The build will clear the selected output directory and rebuild. Warehouse root, ancestor, source code,`.git` and `.tmp` Neither is rejected as output itself; case and link aliases are checked against the actual path.

Linking rules: between documents `*.md` Link rewritten to correspond `.html`;point to `docs/user/` The link to the external warehouse file is rewritten as GitHub `blob/v8` Address; pictures and media are copied to the same relative location. Title anchor inheritance GitHub slug rules, already `#anchor point` No need to change.

The order of the document sidebar is in `site/build.mjs` of `NAV` Under maintenance; if the newly added user document is not in the list, it will be automatically added to the last group, but new documents should be considered for explicit grouping.

## deploy

`.github/workflows/v8-pages.yml` Only when pushing to v8 And when the site-related paths change, build and use the official Pages Actions Deployment, not in PR Repeat the run.Actions pin all to commit, deploy job only hold `pages: write` with `id-token: write`.

The first activation needs to be completed by the maintainer in the warehouse settings (one-time):

1. **Settings → Pages → Build and deployment**,Source choose **GitHub Actions**(not "Deploy from a branch").
2. **Settings → Environments → github-pages → Deployment branches and tags**, only the default branch is allowed by default (master); site from v8 Publish, need to add **v8** to a branch that allows deployment.
3. Push v8 After triggering deployment, the site address is `https://<owner>.github.io/writer/`. All builds use relative links, and there is no need to change the configuration when the address changes.
4. Optional: put the warehouse **About → Website** Set as site address.

The deployment only publishes the build products (home page, documentation HTML, pictures, introduction videos and subtitles); private development content will not enter the product——The generator only reads files in the public whitelist, and executes the same credentials as the public tree on all text products after construction./Personal path scanning.

## Relationship to the issuance process

The content of the site is pure documentation, not random npm Package distribution, there is no need to issue separate packages for the site. Version-related text (installation logo, download link, supporting host) is injected from the true source when building.`pnpm check:version` Still responsible for consistency of documentation examples. Documentation at PR After updating, merge v8 i.e. automatic republishing.

## Off-site entrance and online order

The unified site address is `https://netesy.github.io/writer/`. Use this address for external sharing, do not use local preview `127.0.0.1`.

| Source | entrance | Effective time |
| --- | --- | --- |
| v8 warehouse README | under the title“Product homepage / Beginner's Tutorial / Download the official version” | After integrating with the site |
| warehouse About | Website Set as site homepage | Setup after successful first deployment |
| Default master branch | README Join above the fold v8 Site entrance, keep the original v6 content | Separate synchronization after successful first deployment |
| npm and plug-in information | Four public packages `homepage`, and each package README top entrance | After the next official package release |
| GitHub Submit a question page | “Product homepage and documentation”Contact link | Issue After the template takes effect on the default branch |
| Release / Community introduction | At the beginning of the text, there are links to the product homepage and tutorials for beginners. | When introducing subsequent releases or maintenance |

Enable first Pages And complete the deployment, confirm the homepage and `docs/beginner.html` Return successfully, then set About and distribution entrance. The default branch of the warehouse is currently v6 of master, so only modify v8 README Users who directly access the warehouse homepage cannot be covered.

master README Can be added after the title:

```markdown
Use DeepSeek Harness writing workbench (v8)?[Visit product home page](https://netesy.github.io/writer/) · [Check out the beginner tutorial](https://netesy.github.io/writer/docs/beginner.html). This branch is reserved Claude Code version (v6).
```

Local modifications to package home fields do not automatically update published npm 0.0.1 page, and there is no need to re-upload the existing version for the website. Just update the package metadata with the next official release.

## color matching

The only source for the three color sets is `site/palettes.mjs` of `PALETTES`(A Indigo rice paper,B Ink and red seal,C Pine, smoke, bamboo and green, each has its own `light` / `dark`).`site/build.mjs` Generate accordingly `assets/theme.css`, the selector is `:root[data-palette]`, explicit `data-theme="dark"`, and `prefers-color-scheme: dark` And the dark block when the light color is not locked.`site/assets/style.css` Only reference these variables; shadows and masks can be used `rgba(0,0,0,…)`, don't write anymore `#rrggbb`. Used for derivative colors such as light base `color-mix`, do not add token.

When changing the color, only change the `palettes.mjs`, then run `node --test scripts/release/tests/pages.test.mjs`. test button WCAG Relative brightness checks body text, secondary words, links, button words, accent colors, and five semantic colors; any group below 4.5:1 That is failure. browser tab `favicon.svg` fixed to A light color (dark blue background, white pages); the header icon uses the current color `--accent` / `--on-accent`.

## Appearance settings

The "Appearance" button at the top of the page selects color matching and light and dark at the same time. generated HTML Default `data-palette="A"`, and do not write `data-theme`, so without script it is A + Follow the system.`<head>` Here, inline scripts before stylesheets only accept whitelists:

- `localStorage['writer-palette']`:`A` / `B` / `C`, outliers are ignored.
- `localStorage['writer-theme']`:`light` / `dark`. Remove this key when following the system. Old visitors only saved light and dark, but the color scheme is still the same A, the light and dark remain the same.

## share Markdown Agreement

`docs/user/*.md` in GitHub remain as is; the site is `createMarkdown` Additional rendering. unknown `[!…]` type will cause the build to fail with an error of the form `Unknown alert type in <file>: [!X]`.

| Writing method | site results |
| --- | --- |
| `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`, mark a single line | `.callout`, English labels are instructions, tips, important, warning, attention |
| Without `[!…]` top-level reference block | "Send to workbench" bubble with copy button |
| top-level ordered list | `.steps` Step bar; retained using native list counter `start` continuation; nested lists remain ordinary lists |
| Inline code is modifier key combinations, named keys, or `/` | `<kbd>`. Individual letters or numbers are still `<code>` |
| There is only one picture in the paragraph | `.shot`,alt As legend; click to enlarge in dialog box,Esc Or click the mask to close |

Sidebar short title at `NAV` of `label` In the configuration, the first-level title of the document is not used. text column `max-width` for `40em`(approx. 40 English characters).

## Site address

`og:url` with `og:image` Use `https://<owner lowercase>.github.io/<repo>/`, from `packages/bundle/package.json` of `repository.url` derivation. Change the domain name when customizing it `readContext` this rule in it and check the shared card simultaneously. Document links, styles and scripts in the page still use relative paths;`404.html` Continue using the repository root path (`/writer/`), because it will be referenced by any address.

## Home page and screenshots

The homepage retains short sentences and necessary operation entries. Icons such as platform, license, video download, etc. have descriptions and accessible names; details are put into the corresponding documents. Client portal usage DeepSeek official website.Windows and Linux The verification scope is based on the installation page.

2026-10-06 Updated five screenshots of the workbench, study file tree, editor menu, suggestions, and comments. they come from DSH 0.2.0-rc.2 Web Duan and npm Writer 0.0.1, the original text is["Old Stories in Hebu"](examples/Old events in Hebu.md). Editorial suggestions and comments from DeepSeek official API, save the actual draft produced by the operation2; Example is not a canned response.

The screenshot only cuts out irrelevant areas and does not modify the interface content. The model has“By the window”written as“corner”, the editor tutorial retains this example and explains manual correction to avoid taking successful calls as correct content. Unupdated parts of old screenshots are still marked by the corresponding documentation.

“Sponsorship and communication”Provide public discussion and email access;README The partnership description clearly distinguishes between sponsored displays and advertising and does not automatically represent a product recommendation.
