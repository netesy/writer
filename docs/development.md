# Developed from open source

Use public v8 branch, use Node 24.22.3,pnpm 11.27.1(Align DSH `0.4.0-alpha.2` Desktop built-in runtime and CLI of `^24.22.3 || >=26.13.1` requirements). No private assignment documents or original books are required.

```text
git clone --branch v8 --single-branch https://github.com/netesy/writer.git
cd writer
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm test:release
pnpm build
pnpm --filter @netesy/writer typecheck
pnpm --filter @netesy/writer dump-config-check
pnpm --filter @netesy/writer pack-check
pnpm check:public
```

Routine inspection uses synthetic fixtures with fixed responses, eliminating the need for API key.`SCALE_BENCH=1` The capacity test and real model evaluation are run separately, which is not an ordinary PR premise. Large scale capacity report writing `.tmp/scale-benchmark/`.

## Directory

| Directory | Responsibilities |
| --- | --- |
| packages/core | Book warehouse, status inference, planning, ledger, memory, retrieval, export and secure writing |
| packages/bundle | Host wiring, native client, packaged skills and packaging |
| packages/drafting,review,polish | Implementation of writing, reviewing and revising manuscripts |
| packages/embedding-provider | Independent optional model providers and native settings |
| scripts/release | Open source code inspection, version, license, release and installation acceptance |

The number of tools, condition registration and full name of the current source code can be found in [Tool list](tool-catalog.md). The complete writing environment is 38 business tools plus 1 conditional delegation tools, total 39 indivual.

read [book warehouse contract](book-format.md) Then modify the code involving data. Change behavior with regression testing, file writing reuses existing transactions, paths and author authorization channels.

Install the built DSH After that, you can use `packages/bundle/scripts/start-local.mjs`, pass in the CLI actual `lib/bin.js` Path; launcher dynamically generates native patch, no absolute path file in the warehouse is required. for development patch Do not enable it at the same time as the official installation entrance.

Release builds only inline project implementation and common dependencies,Cordis/DSH/React Wait for the host shared module to remain peer identity. The build generates the original third-party declaration and passes the actual tarball Check the proof of package contents.

View before submitting [CONTRIBUTING](../CONTRIBUTING.md). Only the reviewed ones will be merged into the main line PR;See the first release and subsequent updates [Release Notes](maintenance/releasing.md).
