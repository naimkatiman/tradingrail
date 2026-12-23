// Keeps one remembered workspace in this browser's IndexedDB. Nothing leaves the
// device. Every call fails quietly where storage is unavailable or blocked.
const DB = 'tradingrail', STORE = 'workspace', KEY = 'last'

function open() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(Error('No storage'))
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function run(mode, action) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = action(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
export const remember = record => run('readwrite', s => s.put(record, KEY)).then(() => true, () => false)
export const recall = () => run('readonly', s => s.get(KEY)).catch(() => null)
export const forget = () => run('readwrite', s => s.delete(KEY)).then(() => true, () => false)
// Whether the first-visit welcome has been shown. Unknown storage reads as seen,
// so a blocked browser never shows it on every visit.
export const welcomed = () => run('readonly', s => s.get('welcomed')).then(Boolean, () => true)
export const markWelcomed = () => run('readwrite', s => s.put(Date.now(), 'welcomed')).then(() => true, () => false)
