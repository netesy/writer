/**
 * Make a single file ESM product,supply dsh with native ESM directLoad.
 *
 * Host and independence CLI respectivelybuild;SkillsthinentrancephaseYeslead lib/cli.js,Reusesamebusinesssourcecode,
 * Not required to be ordinary Node The process can parse DSH hostruntime.
 *
 * Why it is necessary to pack(2026-09-01 Evidence of real machine smoking):
 * dsh Use native ESM `import()` Eat plug-in entrance,And Node of ESM Parser does not complete extension;
 * Main warehouse tsconfig go moduleResolution: "Bundler",In the source code 229 Relative imports have no extension,
 * and `@webnovel/core` It's a direct quote from the source code -- dsh No end node_modules/@webnovel/*.
 * directly dsh-local.yml point to src/index.ts Will ERR_MODULE_NOT_FOUND Loadfailed.
 * Single file product solves these two problems at the same time:Relative import all inline,acrosspackageDepend ononeandinline.
 * Morphological alignment dsh own plug-in(@deepseek-ai/dsh-skill-filesystem:main=lib/index.js,Zero relative import within product).
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isBuiltin } from 'node:module'
import * as esbuild from 'esbuild'
import { writeNotices } from '../../../scripts/release/notices.mjs'
import { thinScripts as THIN_SCRIPTS } from './artifact-contract.mjs'
import { baseline } from './dsh-source.mjs'
import { buildCli } from './build-cli.mjs'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))

/** dsh Services provided by the host,Noenterproduct. */
const EXTERNAL = ['@deepseek-ai/cordis', '@deepseek-ai/dsh-tools', '@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-skill-filesystem', 'node:*']

function checkDependencies(result) {
  for (const output of Object.values(result.metafile.outputs)) {
    for (const entry of output.imports.filter(entry => entry.external)) {
      const packageName = entry.path.startsWith('@') ? entry.path.split('/').slice(0, 2).join('/') : entry.path.split('/')[0]
      if (!isBuiltin(entry.path) && !manifest.peerDependencies?.[packageName] && !manifest.dependencies?.[packageName]) {
        throw new Error(`Product running dependencies not declared: ${entry.path}`)
      }
    }
  }
  const shared = /node_modules\/(?:@deepseek-ai\/(?:cordis|dsh-tools|dsh-tool-registry-ptc|dsh-llm|dsh-session|dsh-skill-filesystem|dsh-client-ui-primitives)\/|react\/)/
  for (const input of Object.keys(result.metafile.inputs)) {
    if (shared.test(input.replaceAll('\\', '/'))) throw new Error(`Shared runtime is inlined: ${input}`)
  }
}

async function buildEntry(entry, outfile) {
  const result = await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22.19',
    format: 'esm',
    external: EXTERNAL,
    sourcemap: false,
    legalComments: 'inline',
    logLevel: 'warning',
    metafile: true,
    // inline CJS Depend on(yaml@2.9.0)internal require('process') will fall to esbuild of __require
    // gasket and throw the "Dynamic require of X is not supported"(2026-09-01 Real machine evidence).
    // inject true require Have such calls return Node Built-inparse.
    banner: {
      js: [
        "import { createRequire as __createRequire } from 'node:module'",
        'const require = __createRequire(import.meta.url)',
      ].join('\n'),
    },
  })
  const bytes = fs.statSync(outfile).size
  checkDependencies(result)
  const inlined = Object.keys(result.metafile.inputs).length
  console.log(`[bundle] ${path.relative(packageRoot, outfile)} ok (${(bytes / 1024).toFixed(1)} KB, inline ${inlined} modules)`)
  const leftover = /from\s*["']\.[^"']*["']/.exec(fs.readFileSync(outfile, 'utf8'))
  if (leftover !== null) throw new Error(`Product residue relative introduction:${leftover[0]}`)
  console.log(`[bundle] self-test:Zero relative import within product (${path.relative(packageRoot, outfile)})`)
  return result
}

const hostBuild = await buildEntry(path.join(packageRoot, 'src', 'index.ts'), path.join(packageRoot, 'lib', 'index.js'))
const presetBuild = await buildEntry(path.join(packageRoot, 'src', 'preset.ts'), path.join(packageRoot, 'lib', 'preset.js'))
const cliBuild = await buildCli(path.join(packageRoot, 'lib', 'cli.js'))
console.log('[bundle] lib/cli.js ok (Node builtins only)')
const writingPreset = fs.readFileSync(path.join(packageRoot, 'presets/writing.patch.yml'))
if (!writingPreset.equals(fs.readFileSync(path.join(packageRoot, '../meta/presets/writing.patch.yml')))) {
  throw new Error('The writing mode definitions of the main package and the full version are inconsistent')
}

// DSH's native client module loader supplies React and the shell-seeded ui-primitives instance.
const clientBuild = await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src', 'client', 'index.tsx')],
  outfile: path.join(packageRoot, 'lib', 'client.js'),
  platform: 'browser', format: 'cjs', bundle: true, external: ['react', '@deepseek-ai/dsh-client-ui-primitives'], target: 'chrome110',
  loader: { '.css': 'text' }, minify: true, legalComments: 'inline', metafile: true,
  banner: { js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}, factory: (require) => { const module = { exports: {} }; const exports = module.exports;` },
  footer: { js: 'return module.exports; } });' },
})
checkDependencies(clientBuild)
console.log('[bundle] lib/client.js ok (DSH native client module)')

/**
 * thinentranceseamsonlydoEarly daysDiagnosis;realpackageindependentprocessexecuteby pack-check Verify.
 */
const libText = fs.readFileSync(path.join(packageRoot, 'lib', 'cli.js'), 'utf8')
for (const [rel, fn] of THIN_SCRIPTS) {
  const abs = path.join(packageRoot, ...rel.split('/'))
  if (!fs.existsSync(abs)) throw new Error(`Script entry is missing:${rel}`)
  const text = fs.readFileSync(abs, 'utf8')
  if (!text.includes('lib/cli.js')) throw new Error(`The script entry is not quoted lib/cli.js:${rel}`)
  if (!libText.includes(fn)) throw new Error(`lib/cli.js Not exported ${fn},Thin entry will fail to load:${rel}`)
}
console.log(`[bundle] Script thin entry seam check ok (${THIN_SCRIPTS.length} thin entrance -> lib/cli.js)`)

writeNotices(packageRoot, [hostBuild, presetBuild, clientBuild, cliBuild])
fs.appendFileSync(path.join(packageRoot, 'THIRD_PARTY_NOTICES.md'), `\n## DSH writing preset basis\n\nThe writing preset is adapted from the DSH ${baseline.source.version} standard preset (MIT).\nCopyright (c) 2026 DeepSeek. [Original notice](licenses/dsh-preset.txt).\nSource: https://github.com/deepseek-ai/deepseek-harness/tree/${baseline.source.commit}/packages/bundle/web-app/presets\n`)
// Vendored diagram artwork is source input rather than an npm dependency.
fs.appendFileSync(path.join(packageRoot, 'THIRD_PARTY_NOTICES.md'), '\n## Archify artwork\n\nWriting workflow geometry and semantic styling derive from Archify 3.0.1 (MIT).\nCopyright (c) 2026 tt-a1i (Archify); Copyright (c) 2025 Cocoon AI.\n[Original notice](licenses/archify.txt). Source: https://github.com/tt-a1i/archify\n')
