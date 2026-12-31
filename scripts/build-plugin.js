#!/usr/bin/env node
// Copies the engine the check-backtest skill runs into plugins/tradingrail, from the real source.
// The skill folder must stand alone once installed, so it carries the command line and every
// module it imports, nothing else. `--check` builds into a temporary folder and fails when the
// committed copy differs, so CI catches a plugin left behind by a change to the engine.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync, mkdtempSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const plugin = join(root, 'plugins', 'tradingrail')
const target = join(plugin, 'skills', 'check-backtest', 'scripts')
const ENTRIES = ['bin/tradingrail.js', 'records.js', 'examples/peek-strategy.mjs']
const MAX = 256 * 1024

// Every local module reachable by a static or dynamic import, or a new URL('…', import.meta.url).
function closure() {
  const seen = new Set(), queue = [...ENTRIES]
  while (queue.length) {
    const rel = queue.shift()
    if (seen.has(rel)) continue
    seen.add(rel)
    if (!/\.(m?js)$/.test(rel)) continue
    const text = readFileSync(join(root, rel), 'utf8')
    const refs = [...text.matchAll(/(?:from|import)\s*\(?\s*['"`](\.{1,2}\/[^'"`$]+)['"`]|new URL\(\s*['"`](\.{1,2}\/[^'"`$]+)['"`]\s*,\s*import\.meta\.url/g)]
    // An import whose path is built at run time can't be followed, so it fails the build.
    const opaque = text.match(/\bimport\(\s*(?!['"`]\.{1,2}\/[^'"`$]+['"`]\s*\))(?!['"`]node:)[^)]*\)/)
    if (opaque) throw Error(`${rel} has an import the build can't follow: ${opaque[0]}. Use a fixed relative path.`)
    for (const m of refs) {
      const dep = relative(root, resolve(dirname(join(root, rel)), m[1] ?? m[2]))
      if (dep !== 'package.json' && existsSync(join(root, dep))) queue.push(dep)
    }
  }
  return [...seen].sort()
}

function packageJson() {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const { name, version, description, type, license, engines } = pkg
  return JSON.stringify({ name, version, description, type, license, engines, private: true }, null, 2) + '\n'
}

function build(out) {
  rmSync(out, { recursive: true, force: true })
  for (const rel of closure()) {
    const text = readFileSync(join(root, rel))
    if (text.length > MAX) throw Error(`${rel} is over 256 KB, the most a plugin script may be.`)
    mkdirSync(dirname(join(out, rel)), { recursive: true })
    writeFileSync(join(out, rel), text)
  }
  writeFileSync(join(out, 'package.json'), packageJson())
}

function files(dir, base = dir) {
  return readdirSync(dir).flatMap(n => statSync(join(dir, n)).isDirectory() ? files(join(dir, n), base) : [relative(base, join(dir, n))]).sort()
}

const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
for (const manifest of ['.claude-plugin/plugin.json', '.codex-plugin/plugin.json']) {
  const v = JSON.parse(readFileSync(join(plugin, manifest), 'utf8')).version
  if (v !== version) { console.error(`${manifest} says ${v}, package.json says ${version}.`); process.exit(1) }
}

if (process.argv.includes('--check')) {
  const tmp = mkdtempSync(join(tmpdir(), 'tr-plugin-'))
  build(tmp)
  const want = files(tmp), have = existsSync(target) ? files(target) : []
  const differ = [...new Set([...want, ...have])].filter(f => !want.includes(f) || !have.includes(f) ||
    !readFileSync(join(tmp, f)).equals(readFileSync(join(target, f))))
  rmSync(tmp, { recursive: true, force: true })
  if (differ.length) {
    console.error(`The plugin's copy of the engine is out of date (${differ.slice(0, 5).join(', ')}${differ.length > 5 ? ', …' : ''}). Run: node scripts/build-plugin.js`)
    process.exit(1)
  }
  console.log(`Plugin copy is current (${want.length} files).`)
} else {
  build(target)
  console.log(`Built ${relative(root, target)} (${files(target).length} files, version ${version}).`)
}
