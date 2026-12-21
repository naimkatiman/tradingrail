import { loadFiles } from './workspace.js'

// A remembered workspace keeps the original file texts and import settings, never
// parsed results, so a restore takes the same path as the first import.
export const SAVED_VERSION = 1
export const SAVED_LIMIT = 24 * 1024 * 1024
const KINDS = ['prices','signals','trades','equity']
const ROUTES = ['all','signals','lab','journal','risk','replay']

export function snapshot(files, options = {}, route = 'all', now = Date.now()) {
  const kept = {}
  let size = 0
  for (const kind of KINDS) {
    if (typeof files[kind] !== 'string') continue
    kept[kind] = files[kind]
    size += files[kind].length
  }
  if (!Object.keys(kept).length) throw Error('Nothing to remember.')
  if (size > SAVED_LIMIT) throw Error('Files are too large to remember on this device.')
  return {
    version: SAVED_VERSION,
    savedAt: now,
    route: ROUTES.includes(route) ? route : 'all',
    options: { offset: +options.offset || 0, interval: +options.interval || 0, symbol: String(options.symbol ?? '').slice(0,24) },
    files: kept
  }
}

// Returns null for anything that is not a complete record from this version.
export function restore(record) {
  if (!record || typeof record !== 'object' || record.version !== SAVED_VERSION) return null
  if (!record.files || typeof record.files !== 'object') return null
  const files = {}
  for (const kind of KINDS) if (typeof record.files[kind] === 'string') files[kind] = record.files[kind]
  if (!Object.keys(files).length) return null
  const data = loadFiles(files, record.options ?? {})
  const route = ROUTES.includes(record.route) ? record.route : 'all'
  return { data, view: viewFor(route, data), savedAt: Number(record.savedAt) || null }
}

// The same choice of first view as a fresh import.
export function viewFor(route, data) {
  if (route !== 'all') return route
  if (data.signals.length) return 'signals'
  if (data.market) return data.market.step ? 'lab' : 'replay'
  return data.trades.length ? 'journal' : 'risk'
}
