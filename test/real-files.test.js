// Files as people really have them: re-saved, re-encoded or opened in a spreadsheet first.
import test from 'node:test'
import assert from 'node:assert/strict'
import { decode, number, timestamp } from '../lib/files.js'

const ab = buf => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

test('UTF-16 with no byte order mark reads like UTF-16 with one', () => {
  const text = 'id,open_time,close_time\nA,2026-01-05 09:00,2026-01-05 10:00\n'
  assert.equal(decode(ab(Buffer.from(text, 'utf16le'))), text)
  assert.equal(decode(ab(Buffer.from(text, 'utf16le').swap16())), text)
  assert.equal(decode(ab(Buffer.from(text))), text)
  // A cut-off file that ends on half a character still reads.
  const cut = Buffer.from(text, 'utf16le')
  assert.equal(decode(ab(cut.subarray(0, cut.length - 1))), text.slice(0, -1))
  // Ordinary UTF-8 with an occasional accent is not taken for UTF-16.
  assert.equal(decode(ab(Buffer.from('Société,1\n'))), 'Société,1\n')
})

test('a decimal comma and a slash date say what changed the file', () => {
  assert.throws(() => number('0,15', 'lots'), /Invalid lots 0,15\. It looks like a decimal comma/)
  assert.throws(() => number('1,210', 'net'), /Invalid net 1,210\. Remove the thousands separator/)
  assert.throws(() => number('1.2.3', 'lots'), /Use a decimal point and no thousands separators/)
  assert.throws(() => timestamp('11/3/2025 09:00'), /could be day first or month first.*original export/)
  assert.throws(() => timestamp('yesterday'), /Use YYYY-MM-DD/)
  assert.equal(timestamp('2025-11-03 09:00', 480), Date.UTC(2025, 10, 3, 1, 0))
})
