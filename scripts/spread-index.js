#!/usr/bin/env node
// Rebuild data/spread-index/INDEX.md from every committed receipt.
// Usage: node scripts/spread-index.js [--check]
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { aggregateSpreadIndex } from '../lib/spread-index.js'
import { formatIndexMarkdown } from '../lib/cli-format.js'

const dir = new URL('../data/spread-index/', import.meta.url)
const names = (await readdir(dir)).filter(n => n.endsWith('.json') && n !== 'SCHEMA.json').sort()
const receipts = []
for (const name of names) receipts.push(JSON.parse((await readFile(new URL(name, dir), 'utf8')).replace(/^\uFEFF/, '')))
const markdown = formatIndexMarkdown(await aggregateSpreadIndex(receipts))
const target = new URL('INDEX.md', dir)
if (process.argv.includes('--check')) {
  const current = await readFile(target, 'utf8').catch(() => '')
  if (current !== markdown) {
    console.error('data/spread-index/INDEX.md is out of date. Run: npm run spread-index')
    process.exitCode = 1
  } else console.log(`INDEX.md is current (${receipts.length} receipts).`)
} else {
  await writeFile(target, markdown)
  console.log(`Wrote INDEX.md from ${receipts.length} receipts.`)
}
