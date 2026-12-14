// Đọc kết quả Claude trả về. Mỗi dòng một thẻ, các cột ngăn bằng dấu |
export const FIELDS = ['front', 'ipa', 'pos', 'meaning', 'ex', 'exVi', 'note'];

const tidy = s => s.normalize('NFC').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
const langOf = s => /^(de|đức|duc|german|deutsch|tiếng đức)$/i.test(s) ? 'de'
  : /^(pi|pali|pāli|pāḷi|tiếng pali)$/i.test(s) ? 'pi' : null;

// Bỏ dấu, dùng để tìm kiếm: gõ "metta" vẫn ra "mettā".
export const plain = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/ß/g, 'ss').toLowerCase();

// Khóa so trùng. Tiếng Đức giữ chữ hoa (sie / Sie khác nhau).
export function cardKey(lang, front) {
  let f = front.normalize('NFC').replace(/[’‘`]/g, "'").replace(/[\s.,:;!?]+$/, '').replace(/\s+/g, ' ').trim();
  if (lang === 'pi') f = f.toLowerCase().replace(/ṁ/g, 'ṃ');
  return lang + ':' + f;
}

export function parseCards(text) {
  const cards = [], bad = [];
  let lang = null, topic = '';
  for (const raw of text.split(/\r?\n/)) {
    let line = tidy(raw);
    if (!line || !line.includes('|')) {
      const only = langOf(line.replace(/^#+\s*/, ''));
      if (only) { lang = only; topic = ''; }
      continue;
    }
    line = line.replace(/^\|/, '').replace(/\|$/, '');
    if (/^[\s|:-]+$/.test(line)) continue; // dòng kẻ của bảng
    const c = line.split('|').map(x => x.trim());
    const head = langOf(c[0].replace(/^#+\s*/, ''));
    if (head && c.length <= 3) { lang = head; topic = c[1] || ''; continue; }
    if (/^(từ|word)$/i.test(c[0])) continue; // dòng tiêu đề cột
    const val = i => (/^[-–—]?$/.test(c[i] || '') ? '' : c[i]);
    if (c.length < 4 || !val(0) || !val(3)) { bad.push(line); continue; }
    const card = {};
    FIELDS.forEach((f, i) => { card[f] = val(i); });
    if (c.length > 7) card.note = c.slice(6).join(' · ');
    card.unsure = FIELDS.some(f => card[f].includes('(?)'));
    FIELDS.forEach(f => { card[f] = card[f].replace(/\s*\(\?\)/g, '').trim(); });
    if (!card.front || !card.meaning) { bad.push(line); continue; }
    card.lang = lang || (/[āīūṃṁṅñṭḍṇḷ]/i.test(card.front + card.ex) ? 'pi' : 'de');
    card.topic = topic || 'Chưa đặt tên';
    cards.push(card);
  }
  return { cards, bad };
}
