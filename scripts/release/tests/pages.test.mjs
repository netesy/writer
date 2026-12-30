import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { buildSite, createMarkdown, createSlugger, srtToVtt } from '../../../site/build.mjs'
import { PALETTES } from '../../../site/palettes.mjs'
import { root } from '../version.mjs'

function channel(value) {
  const s = value / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance(hex) {
  const n = Number.parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

function contrast(foreground, background) {
  const left = luminance(foreground)
  const right = luminance(background)
  const lighter = Math.max(left, right)
  const darker = Math.min(left, right)
  return (lighter + 0.05) / (darker + 0.05)
}

const CONTRAST_PAIRS = [
  ['Text / Bottom', 'text', 'bg'],
  ['secondary word / Bottom', 'soft', 'bg'],
  ['secondary word / shallow bottom', 'soft', 'bgAlt'],
  ['link / Bottom', 'link', 'bg'],
  ['link / card', 'link', 'panel'],
  ['Button word / main color', 'onAccent', 'accent'],
  ['Button word / Main color hover', 'onAccent', 'accentStrong'],
  ['embellishment / Bottom', 'mark', 'bg'],
  ['embellishment / shallow bottom', 'mark', 'bgAlt'],
  ['Description / Bottom', 'note', 'bg'],
  ['Tips / Bottom', 'tip', 'bg'],
  ['important / Bottom', 'important', 'bg'],
  ['warning / Bottom', 'warning', 'bg'],
  ['Note / Bottom', 'caution', 'bg'],
]

test('palette contrast meets WCAG AA for every scheme and mode', () => {
  const failures = []
  for (const [id, palette] of Object.entries(PALETTES)) {
    for (const mode of ['light', 'dark']) {
      const tokens = palette[mode]
      for (const [name, foreground, background] of CONTRAST_PAIRS) {
        const ratio = contrast(tokens[foreground], tokens[background])
        if (!(ratio >= 4.5)) failures.push(`${id} ${mode} ${name} ${ratio.toFixed(2)}:1`)
      }
    }
  }
  assert.equal(failures.length, 0, failures.join('; '))
})

function renderFixture(source, file = 'docs/user/fixture.md') {
  return createMarkdown(root).render(source, { file })
}

test('markdown renders alerts, prompts, steps, shortcuts and captions', () => {
  const alerts = renderFixture('> [!NOTE]\n> Description text\n\n> [!TIP]\n> Prompt text\n\n> [!IMPORTANT]\n> Important text\n\n> [!WARNING]\n> warning text\n\n> [!CAUTION]\n> Pay attention to the text\n')
  for (const [kind, label] of [['note', 'Description_2'], ['tip', 'Tips'], ['important', 'important'], ['warning', 'warning'], ['caution', 'Note']]) {
    assert.match(alerts, new RegExp(`class="callout callout-${kind}"`))
    assert.match(alerts, new RegExp(`callout-${kind}[\\s\\S]*${label}`))
  }
  assert.doesNotMatch(alerts, /\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/)

  assert.throws(
    () => renderFixture('> [!NOPE]\n> No\n', 'docs/user/bad.md'),
    /Unknown alert type in docs\/user\/bad\.md: \[!NOPE\]/,
  )

  const prompt = renderFixture('> Continue to write the next chapter\n')
  assert.match(prompt, /<figure class="prompt">/)
  assert.match(prompt, /<figcaption>Send to workbench<\/figcaption>/)
  assert.match(prompt, /data-copy-prompt/)
  assert.match(prompt, /Continue to write the next chapter/)

  const steps = renderFixture('1. first step\n   1. Nested\n2. Step 2\n')
  const lists = [...steps.matchAll(/<ol\b[^>]*>/g)].map(match => match[0])
  assert.equal(lists.filter(tag => tag.includes('class="steps"')).length, 1)
  assert.ok(lists.some(tag => !tag.includes('steps')))

  const resumedSteps = renderFixture('3. Then check the text\n4. save file\n')
  assert.match(resumedSteps, /<ol start="3" class="steps">/)
  const css = fs.readFileSync(path.join(root, 'site/assets/style.css'), 'utf8')
  assert.match(css, /ol\.steps > li::before\s*\{\s*content: counter\(list-item\)/)
  assert.doesNotMatch(css, /counter-reset:\s*(?:step|list-item)\b/)

  const keys = renderFixture('use `Ctrl+K` open,Singlea `A` stillcode,SearchYes `/`.\n')
  assert.match(keys, /<kbd>Ctrl\+K<\/kbd>/)
  assert.match(keys, /<code>A<\/code>/)
  assert.doesNotMatch(keys, /<kbd>A<\/kbd>/)
  assert.match(keys, /<kbd>\/<\/kbd>/)

  const shot = renderFixture('![study bookshelf](images/beginner/09-study-bookshelf.png)\n')
  assert.match(shot, /<figure class="shot">/)
  assert.match(shot, /<figcaption>study bookshelf<\/figcaption>/)
  assert.match(shot, /alt="study bookshelf"/)
})

test('site stylesheet keeps palette colors in variables', () => {
  const css = fs.readFileSync(path.join(root, 'site/assets/style.css'), 'utf8')
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(css, /SimSun|Songti|STSong|Source Han Serif|Noto Serif|(?<!sans-)serif/)
})

test('theme boots from storage before stylesheets', () => {
  withTempDir(out => {
    buildSite({ root, out })
    const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
    assert.match(home, /<html[^>]* data-palette="A"/)
    const head = home.slice(0, home.indexOf('</head>'))
    const boot = head.indexOf("localStorage.getItem('writer-palette')")
    const sheet = head.indexOf('<link rel="stylesheet"')
    assert.ok(boot >= 0 && boot < sheet, 'palette script must run before the first stylesheet')
    assert.match(head, /writer-theme/)
    const theme = fs.readFileSync(path.join(out, 'assets/theme.css'), 'utf8')
    for (const id of ['A', 'B', 'C']) {
      assert.match(theme, new RegExp(`:root\\[data-palette="${id}"\\]\\{`))
      assert.match(theme, new RegExp(`:root\\[data-palette="${id}"\\]\\[data-theme="dark"\\]`))
      assert.match(theme, new RegExp(`:root\\[data-palette="${id}"\\]:not\\(\\[data-theme="light"\\]\\)`))
    }
    assert.match(theme, /--bg:#f6f4ee/)
    assert.match(theme, /--bg-alt:/)
    assert.match(theme, /--accent-strong:/)
    assert.match(theme, /--on-accent:/)
    const js = fs.readFileSync(path.join(out, 'assets/site.js'), 'utf8')
    assert.match(js, /writer-palette/)
    assert.match(js, /writer-theme/)
    assert.match(home, /property="og:url" content="https:\/\/netesy\.github\.io\/writer\/"/)
    assert.match(home, /property="og:image" content="https:\/\/netesy\.github\.io\/writer\/docs\/images\/video-poster\.png"/)
    assert.match(home, /name="twitter:card" content="summary_large_image"/)
    assert.match(home, /data-appearance/)
    assert.match(home, /role="dialog" aria-label="Appearance settings"/)
    assert.doesNotMatch(home, /data-theme-toggle/)
    assert.match(home, /class="editor-mock"/)
    assert.match(home, /Special tool writing/)
    assert.match(home, /Author approval/)
    assert.match(home, /class="timeline"/)
    assert.match(home, /Only access control/)
    assert.match(home, /When something is found/)
    assert.match(home, /data-gallery/)
    assert.match(home, /docs\/images\/editor-8\.2\/menu\.png/)
    const install = fs.readFileSync(path.join(out, 'docs/install.html'), 'utf8')
    assert.match(install, /property="og:url" content="https:\/\/netesy\.github\.io\/writer\/docs\/install\.html"/)
    assert.match(install, /href="\.\.\/docs\/install\.html" aria-current="page">Installation<\/a>/)
  })
})

function withTempDir(fn) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'writer-pages-')))
  try { return fn(dir) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

test('output guard refuses repository data before reading inputs or deleting files', () => {
  withTempDir(directory => {
    const repo = path.join(directory, 'repo')
    for (const name of ['docs/user', 'site', '.git', '.tmp', '.tmp-backup']) {
      fs.mkdirSync(path.join(repo, name), { recursive: true })
      fs.writeFileSync(path.join(repo, name, 'keep'), name)
    }
    const targets = [repo, directory, ...['docs/user', 'site', '.git', '.tmp', '.tmp-backup', 'docs/new-output'].map(name => path.join(repo, name))]
    if (process.platform === 'win32') targets.push(repo.toUpperCase(), path.join(repo, '.GIT'))
    for (const out of targets) {
      assert.throws(() => buildSite({ root: repo, out }), /Unsafe Pages output/, out)
      for (const name of ['docs/user', 'site', '.git', '.tmp', '.tmp-backup']) {
        assert.equal(fs.readFileSync(path.join(repo, name, 'keep'), 'utf8'), name)
      }
    }
    // A custom input root must not allow deletion of the generator's own inputs.
    assert.throws(() => buildSite({ root: repo, out: path.join(root, 'site') }), /Unsafe Pages output/)
  })
})

test('output guard resolves links and nonexistent tails before applying the temp exception', () => {
  withTempDir(directory => {
    const repo = path.join(directory, 'repo')
    fs.mkdirSync(path.join(repo, '.tmp'), { recursive: true })
    fs.mkdirSync(path.join(repo, 'site'))
    const link = path.join(repo, '.tmp', 'source-link')
    fs.symlinkSync(path.join(repo, 'site'), link, process.platform === 'win32' ? 'junction' : 'dir')
    const alias = path.join(directory, 'repo-alias')
    fs.symlinkSync(repo, alias, process.platform === 'win32' ? 'junction' : 'dir')
    for (const out of [link, path.join(link, 'new'), alias, path.join(alias, 'site')]) {
      assert.throws(() => buildSite({ root: repo, out }), /Unsafe Pages output/, out)
    }
    assert.ok(fs.lstatSync(link).isSymbolicLink())
    assert.ok(fs.existsSync(path.join(repo, 'site')))
  })
})

test('dedicated repository temp output can be built and rebuilt', () => {
  fs.mkdirSync(path.join(root, '.tmp'), { recursive: true })
  const directory = fs.mkdtempSync(path.join(root, '.tmp', 'pages-output-'))
  const out = path.join(directory, 'not-created', 'pages')
  try {
    buildSite({ root, out })
    fs.writeFileSync(path.join(out, 'obsolete'), 'old output')
    buildSite({ root, out })
    assert.ok(fs.existsSync(path.join(out, 'index.html')))
    assert.ok(!fs.existsSync(path.join(out, 'obsolete')))
  } finally {
    assert.ok(path.relative(path.join(root, '.tmp'), fs.realpathSync.native(directory)).startsWith('pages-output-'))
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

function listFiles(directory) {
  const files = []
  const walk = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, entry.name)
      if (entry.isDirectory()) walk(file)
      else files.push(path.relative(directory, file).replaceAll('\\', '/'))
    }
  }
  walk(directory)
  return files.sort()
}

test('github slugger keeps English anchors compatible with existing links', () => {
  const slug = createSlugger()
  assert.equal(slug('Old projects need to update the work contract'), 'Old projects need to update the work contract')
  assert.equal(slug('9. The number of full text and the number of English characters in the main text'), '9-The number of full text and the number of English characters in the main text')
  assert.equal(slug('Switch from standalone to full version'), 'Switch from standalone to full version')
  assert.equal(slug('why to fix DSH version'), 'why to fix-dsh-version')
  assert.equal(slug('why to fix DSH version'), 'why to fix-dsh-version-1')
  assert.equal(slug('Saving and checking results'), 'Saving and checking results')
})

test('srt subtitles convert to webvtt cues', () => {
  const vtt = srtToVtt('﻿1\r\n00:00:01,199 --> 00:00:05,310\r\nfirst sentence\r\n')
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:01\.199 --> 00:00:05\.310\nfirst sentence\n$/)
})

test('site build renders every guide and keeps links inside the artifact', () => {
  withTempDir(out => {
    const result = buildSite({ root, out })
    assert.deepEqual(result.warnings, [], `unexpected anchor warnings: ${result.warnings.join('; ')}`)
    const files = listFiles(out)
    const guides = fs.readdirSync(path.join(root, 'docs/user')).filter(file => file.endsWith('.md'))
    assert.equal(result.pages, guides.length + 1)
    for (const guide of guides) assert.ok(files.includes(`docs/${guide.replace(/\.md$/, '.html')}`), `missing page for ${guide}`)
    for (const required of ['index.html', '404.html', 'assets/style.css', 'assets/site.js', 'assets/theme.css', 'assets/search-index.js',
      'assets/favicon.svg', 'docs/media/intro.mp4', 'docs/media/intro.srt', 'docs/media/intro.vtt']) {
      assert.ok(files.includes(required), `missing ${required}`)
    }
    const home = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
    const version = JSON.parse(fs.readFileSync(path.join(root, 'packages/bundle/package.json'), 'utf8')).version
    assert.ok(home.includes(`@linfengqaqtat/dsh-writer@${version}`), 'home installs the current package version')
    assert.ok(home.includes(`/releases/tag/writer-v${version}`), 'home links to the matching release')
    assert.match(home, /docs\/media\/intro\.mp4/)
    assert.doesNotMatch(home, /<(?:script|link|img|video|source|iframe)\b[^>]*\s(?:src|href)="https?:/i, 'home page must not load third-party resources')
    const install = fs.readFileSync(path.join(out, 'docs/install.html'), 'utf8')
    assert.match(install, /href="beginner\.html"/)
    assert.match(install, /href="https:\/\/github\.com\/netesy\/writer\/blob\/v8\/docs\/maintenance\/cli-install\.md"/)
    assert.match(install, /id="dshCompatibility range and verified versions"/)
    assert.match(install, /id="Switch from standalone to full version"/)
    assert.doesNotMatch(install, /href="(?!https?:)[^"#]+\.md(#|")/, 'no raw .md links remain')
    // Every relative href/src in every page resolves inside the artifact.
    // 404.html intentionally uses repository-scoped absolute URLs (served at
    // arbitrary paths), so local resolution only covers non-absolute targets.
    for (const file of files.filter(name => name.endsWith('.html') && name !== '404.html')) {
      const html = fs.readFileSync(path.join(out, file), 'utf8')
      for (const match of html.matchAll(/(?:href|src|poster)="([^"#]+?)(?:#[^"]*)?"/g)) {
        const target = decodeURIComponent(match[1])
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue
        const resolved = target.startsWith('/') ? path.join(out, target) : path.resolve(out, path.dirname(file), target)
        assert.ok(fs.existsSync(resolved), `${file}: broken reference ${target}`)
      }
    }
    // The search index stays offline-consumable and escapes script terminators.
    const indexJs = fs.readFileSync(path.join(out, 'assets/search-index.js'), 'utf8')
    assert.match(indexJs, /^window\.__WRITER_SEARCH__=/)
    assert.ok(!indexJs.includes('</script'), 'search index must escape closing script tags')
  })
})

test('site build refuses to read or emit private paths', () => {
  withTempDir(out => {
    buildSite({ root, out })
    for (const file of listFiles(out)) {
      assert.ok(!/(^|\/)(\.trellis|session[^/]*\.jsonl|\.credentials|\.env|\.webnovel)(\/|$)/.test(file), `private path leaked: ${file}`)
      if (/\.(html|js|css|vtt|srt)$/.test(file)) {
        const text = fs.readFileSync(path.join(out, file), 'utf8')
        assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{30,}/.test(text), `credential-shaped content in ${file}`)
        assert.ok(!/[A-Z]:[\\/](?:Users|wk)[\\/]/.test(text), `absolute path in ${file}`)
      }
    }
  })
})

test('site build fails on broken guide links', () => {
  withTempDir(dir => {
    const repo = path.join(dir, 'repo'), out = path.join(dir, 'out')
    fs.mkdirSync(path.join(repo, 'packages/bundle'), { recursive: true })
    for (const file of ['package.json', 'packages/bundle/package.json', 'dsh-baseline.json']) {
      fs.copyFileSync(path.join(root, file), path.join(repo, file))
    }
    fs.cpSync(path.join(root, 'docs/user'), path.join(repo, 'docs/user'), { recursive: true })
    for (const guide of fs.readdirSync(path.join(root, 'docs/user')).filter(name => name.endsWith('.md'))) {
      const text = fs.readFileSync(path.join(root, 'docs/user', guide), 'utf8')
      for (const match of text.matchAll(/\]\(([^)#]+)/g)) {
        const raw = match[1]
        if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) continue
        const target = path.posix.normalize(path.posix.join('docs/user', decodeURIComponent(raw)))
        if (target.startsWith('docs/user/') || target.startsWith('../') || target === '..') continue
        const src = path.join(root, ...target.split('/')), dest = path.join(repo, ...target.split('/'))
        if (fs.existsSync(src) && !fs.existsSync(dest)) {
          fs.mkdirSync(path.dirname(dest), { recursive: true })
          fs.cpSync(src, dest, { recursive: true })
        }
      }
    }
    const bad = path.join(repo, 'docs/user/__pages_broken_link_probe.md')
    fs.writeFileSync(bad, '# temporary probe\n\n[Missing](missing-target.md)\n', 'utf8')
    assert.throws(() => buildSite({ root: repo, out }), /Broken link/)
    fs.unlinkSync(bad)
    buildSite({ root: repo, out })
  })
})

test('pages workflow only deploys pushes and keeps minimal permissions', () => {
  const workflow = path.join(root, '.github/workflows/v8-pages.yml')
  const text = fs.readFileSync(workflow, 'utf8')
  assert.match(text, /branches: \[v8\]/)
  assert.doesNotMatch(text, /^\s*pull_request:/m, 'pages workflow must only run on pushes to v8')
  assert.match(text, /if: github\.event_name == 'push'/)
  assert.match(text, /pages: write/)
  assert.match(text, /id-token: write/)
  assert.doesNotMatch(text, /secrets\./, 'pages workflow must not use secrets')
  // Actions stay pinned to full commits like the rest of the repository; the
  // pins are resolved against the live remote only when CI provides network.
  if (process.env.CI) {
    for (const match of text.matchAll(/uses: ([^\s]+)@([0-9a-f]{40})/g)) {
      // ls-remote patterns match ref names, not commit ids. Fetch the pinned
      // object so valid historical commits do not fail merely for lacking a tag.
      withTempDir(cwd => {
        const run = args => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
        run(['init', '--quiet'])
        run(['fetch', '--quiet', '--depth=1', '--filter=blob:none', '--no-tags', `https://github.com/${match[1]}`, match[2]])
        assert.equal(run(['rev-parse', 'FETCH_HEAD^{commit}']), match[2], `unresolvable action pin ${match[1]}@${match[2]}`)
      })
    }
  }
  const unpinned = [...text.matchAll(/uses: ([^\s]+)@([^\s#]+)/g)].filter(match => !/^[0-9a-f]{40}$/.test(match[2]))
  assert.deepEqual(unpinned, [], 'every action reference must be a full commit pin')
})
