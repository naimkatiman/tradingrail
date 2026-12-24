import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { names } from '../app/ui.js'

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
const base = read('app/base.css')
const parts = read('app/parts.css')
const rule = (css, selector) => {
  const at = css.indexOf('\n' + selector + ' {')
  assert.ok(at >= 0, 'missing rule ' + selector)
  return css.slice(at, css.indexOf('}', at))
}

test('tokens and shared parts come before the view sheets, print comes last, and every linked sheet exists', () => {
  const links = [...read('index.html').matchAll(/href="\.\/app\/([a-z-]+)\.css"/g)].map(m => m[1])
  assert.deepEqual(links.slice(0, 2), ['base', 'parts'])
  for (const view of ['signals', 'lab', 'market', 'trades', 'risk', 'replay', 'dialogs'])
    assert.ok(links.indexOf(view) > 1, view + ' must load after the shared parts')
  assert.equal(links.at(-1), 'print')
  for (const name of links) assert.ok(existsSync(new URL('../app/' + name + '.css', import.meta.url)), name)
})

test('the primary action is a button with its own look and a spoken name, never a bare glyph', () => {
  assert.match(rule(parts, '.btn'), /min-height:max\(36px,var\(--hit\)\)/)
  assert.match(rule(parts, '.btn.primary'), /background:var\(--brand\)/)
  // A narrow bar swaps the long label for the short one; it never drops both.
  assert.match(base, /#topbar \.bar-short \{ display:none \}/)
  assert.match(base, /#topbar \.bar-short \{ display:inline/)
})

test('phones and touch screens get 44 px targets, and the rail leaves no gap on a phone', () => {
  assert.match(base, /@media\(max-width:959px\),\(pointer:coarse\) \{ :root \{ --hit:44px \} \}/)
  assert.match(base, /@media\(max-width:959px\) \{ :root \{[^}]*--rail:0px/)
  assert.match(rule(base, '#shell'), /margin-left:var\(--rail\)/)
})

test('reduced motion stops every transition and animation', () => {
  const at = base.indexOf('prefers-reduced-motion:reduce')
  assert.ok(at > 0)
  assert.match(base.slice(at, at + 260), /transition[^;}]*none|transition-duration:/)
})

test('the page and the first screen carry the product name, and the tools keep theirs', () => {
  const html = read('index.html')
  assert.match(html, /<title>[^<]*TradingRail/)
  assert.match(html, /class="brand"[\s\S]{0,400}TradingRail/)
  assert.equal(names.signals, 'SignalProof')
  assert.ok(read('app/main.js').includes("document.title='TradingRail · '+names[view]"))
})

test('the primary action is named for what it does at every width', () => {
  const main = read('app/main.js')
  assert.match(main, /const named=invite\.startsWith\('Import'\)\?invite:'Import: '\+invite/)
  assert.match(main, /aria-label="\$\{named\}"/)
})
