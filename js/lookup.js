// Tìm bản phát âm trên mạng, chỉ chạy khi người dùng bấm nút.
// Nguồn: Wikimedia Commons (nhiều ngôn ngữ) và Digital Pāḷi Dictionary (tiếng Pali).
const COMMONS = { de: ['De-'], en: ['En-us-', 'En-uk-'], fr: ['Fr-'], it: ['It-'], es: ['Es-'], ru: ['Ru-'], ja: ['Ja-'] };
const MAX = 2e6;
const pause = ms => new Promise(ok => setTimeout(ok, ms));

export const canLookup = voice => voice === 'pi' || !!COMMONS[voice.slice(0, 2)];

// Các dạng của từ để thử lần lượt. note khác rỗng khi âm thanh không đọc đúng y mặt trước.
export function soundWords(front, voice) {
  let w = front.normalize('NFC').replace(/[’‘'`]/g, '').replace(/[.!?…]+$/, '').trim();
  if (voice === 'pi') {
    w = w.toLowerCase().replace(/ṁ/g, 'ṃ');
    if (/[^\p{L}]/u.test(w)) return []; // cụm nhiều từ
    const root = /o$/.test(w) ? w.replace(/o$/, 'a') : /aṃ$/.test(w) ? w.replace(/ṃ$/, '') : '';
    return [{ word: w, note: '' }, ...(root.length > 2 ? [{ word: root, note: root }] : [])];
  }
  if (voice.startsWith('de')) w = w.replace(/^(der|die|das|sich) /i, '');
  return !w || /[\s,;/|#<>[\]{}]/.test(w) ? [] : [{ word: w, note: '' }];
}

// Tải một file âm thanh. Trả về null nếu không phải âm thanh hoặc trang không cho tải.
export async function fetchSound(url) {
  if (!/^https:\/\//i.test(url)) return null;
  const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^audio\/|^application\/ogg$/.test(type) || +r.headers.get('content-length') > MAX) return null;
  const b = await r.blob();
  return b.size && b.size <= MAX ? new Blob([b], { type: type === 'application/ogg' ? 'audio/ogg' : type }) : null;
}

async function commonsUrls(titles) {
  const found = new Map();
  for (let i = 0; i < titles.length; i += 40) {
    const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', prop: 'imageinfo', iiprop: 'url',
      titles: titles.slice(i, i + 40).join('|') });
    const data = await (await fetch('https://commons.wikimedia.org/w/api.php?' + q, { referrerPolicy: 'no-referrer' })).json();
    for (const p of data.query?.pages || []) if (p.imageinfo) found.set(p.title, p.imageinfo[0].url.split('?')[0]);
  }
  return found;
}

// Gọi onFound(card, blob, note) cho từng thẻ tìm được, onStep(số đã xong) sau mỗi thẻ.
// Báo lỗi nếu không kết nối được tới nguồn nào.
export async function findSounds(list, voice, { onFound, onStep, alive }) {
  const prefixes = voice === 'pi' ? [] : COMMONS[voice.slice(0, 2)] || [];
  const title = (p, w) => `File:${p}${w}.ogg`;
  const words = new Map(list.map(c => [c, soundWords(c.front, voice)]));
  const urls = prefixes.length
    ? await commonsUrls([...new Set([...words.values()].flat().flatMap(x => prefixes.map(p => title(p, x.word))))]) : new Map();
  let done = 0, reached = prefixes.length > 0, broken = null;
  for (const c of list) {
    if (!alive()) return;
    const tries = c.src ? [{ url: c.src, note: '' }] : []; // link người dùng đưa thì thử trước
    for (const x of words.get(c)) {
      if (voice === 'pi') tries.push({ url: `https://www.dpdict.net/audio/${encodeURIComponent(x.word)}?gender=male`, note: x.note });
      for (const p of prefixes) if (urls.has(title(p, x.word))) tries.push({ url: urls.get(title(p, x.word)), note: x.note });
    }
    for (const t of tries) {
      let blob = null;
      try { blob = await fetchSound(t.url); reached = true; } catch (err) { if (t.url !== c.src) broken = err; }
      await pause(120); // không dồn dập vào máy chủ miễn phí
      if (blob) {
        if (alive()) await onFound(c, blob, t.note);
        break;
      }
    }
    onStep(++done);
  }
  if (broken && !reached) throw broken;
}
