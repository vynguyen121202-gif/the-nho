// Lưu toàn bộ dữ liệu ngay trên máy bằng IndexedDB.
let db;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function openDb() {
  const r = indexedDB.open('flashcard', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('cards', { keyPath: 'id' });
    r.result.createObjectStore('kv');
  };
  db = await wrap(r);
}
export const allCards = () => wrap(db.transaction('cards').objectStore('cards').getAll());
export const getKv = k => wrap(db.transaction('kv').objectStore('kv').get(k));

// Ghi nhiều thứ trong một giao dịch: hoặc lưu hết, hoặc không lưu gì.
export function save({ put = [], del = [], kv = {} }) {
  return new Promise((ok, no) => {
    const t = db.transaction(['cards', 'kv'], 'readwrite');
    put.forEach(c => t.objectStore('cards').put(c));
    del.forEach(id => t.objectStore('cards').delete(id));
    Object.entries(kv).forEach(([k, v]) => t.objectStore('kv').put(v, k));
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error);
  });
}
