// Lưu toàn bộ dữ liệu ngay trên máy bằng IndexedDB.
let db;
const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function openDb() {
  const r = indexedDB.open('flashcard', 2);
  r.onupgradeneeded = e => {
    if (e.oldVersion < 1) {
      r.result.createObjectStore('cards', { keyPath: 'id' });
      r.result.createObjectStore('kv');
    }
    if (e.oldVersion < 2) r.result.createObjectStore('audio'); // khóa là mã thẻ
  };
  db = await wrap(r);
  db.onversionchange = () => db.close(); // nhường cho bản mới đang mở ở tab khác
}
export const allCards = () => wrap(db.transaction('cards').objectStore('cards').getAll());
export const getKv = k => wrap(db.transaction('kv').objectStore('kv').get(k));
export const getAudio = id => wrap(db.transaction('audio').objectStore('audio').get(id));

// Ghi nhiều thứ trong một giao dịch: hoặc lưu hết, hoặc không lưu gì.
// audio: { [mã thẻ]: Blob để lưu, null để xóa }
export function save({ put = [], del = [], kv = {}, audio = {} }) {
  return new Promise((ok, no) => {
    const t = db.transaction(['cards', 'kv', 'audio'], 'readwrite');
    const cards = t.objectStore('cards'), sounds = t.objectStore('audio');
    put.forEach(c => cards.put(c));
    del.forEach(id => { cards.delete(id); sounds.delete(id); });
    Object.entries(kv).forEach(([k, v]) => t.objectStore('kv').put(v, k));
    Object.entries(audio).forEach(([id, b]) => b ? sounds.put(b, id) : sounds.delete(id));
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error);
  });
}
