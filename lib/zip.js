// Read files out of a plain ZIP archive with Node's own zlib. Enough for a freqtrade result,
// which newer versions save as a .zip holding the result .json, its config and the strategy.
// Stored and deflated entries only; no encryption, no ZIP64, no spanning.

import { inflateRawSync } from 'node:zlib'

export const ZIP_ENTRY_LIMIT = 64 * 1024 * 1024
const MAX_ENTRIES = 1000

export const isZip = bytes => bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04

/** The archive's entries as { name, size, read() }, from its central directory. */
export function zipEntries(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input)
  if (!isZip(buf)) throw Error('Not a ZIP file.')
  let end = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break }
  }
  if (end < 0) throw Error('The ZIP file is damaged: its directory is missing.')
  const count = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  if (count === 0xffff || at === 0xffffffff) throw Error('Large (ZIP64) archives are not supported. Unzip it and pass the file inside.')
  if (count > MAX_ENTRIES) throw Error('The ZIP file holds too many entries.')
  const entries = [], seen = new Set()
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) throw Error('The ZIP file is damaged.')
    const flags = buf.readUInt16LE(at + 8)
    const method = buf.readUInt16LE(at + 10)
    const packed = buf.readUInt32LE(at + 20)
    const size = buf.readUInt32LE(at + 24)
    const nameLength = buf.readUInt16LE(at + 28)
    const extra = buf.readUInt16LE(at + 30)
    const comment = buf.readUInt16LE(at + 32)
    const local = buf.readUInt32LE(at + 42)
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    at += 46 + nameLength + extra + comment
    if (seen.has(local)) throw Error('The ZIP file is damaged: two entries share their data.')
    seen.add(local)
    entries.push({ name, size, read() {
      if (flags & 1) throw Error(`${name} is encrypted.`)
      if (size > ZIP_ENTRY_LIMIT) throw Error(`${name} is larger than 64 MiB.`)
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw Error('The ZIP file is damaged.')
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const data = buf.subarray(start, start + packed)
      if (data.length !== packed) throw Error('The ZIP file is cut short.')
      const out = method === 0 ? data : method === 8 ? inflateRawSync(data, { maxOutputLength: ZIP_ENTRY_LIMIT }) : null
      if (!out) throw Error(`${name} uses a compression method other than deflate.`)
      if (out.length !== size) throw Error(`${name} did not unpack to its listed size.`)
      return out
    } })
  }
  return entries
}
