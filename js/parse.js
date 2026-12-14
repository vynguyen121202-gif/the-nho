// Đọc kết quả Claude trả về. Mỗi dòng một thẻ, các cột ngăn bằng dấu |
export const FIELDS = ['front', 'ipa', 'pos', 'meaning', 'ex', 'exVi', 'note'];

const tidy = s => s.normalize('NFC').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
// Tên viết tắt hay gặp, để "DE" và "Tiếng Đức" không thành hai bộ khác nhau.
const ALIAS = [
  [/^(de|đức|german|deutsch)$/i, 'Tiếng Đức'],
  [/^(pi|pali|pāli|pāḷi)$/i, 'Tiếng Pali'],
  [/^(en|anh|english)$/i, 'Tiếng Anh'],
];
const aliasOf = s => ALIAS.find(([re]) => re.test(s))?.[1];

// Bỏ dấu, dùng để tìm kiếm: gõ "metta" vẫn ra "mettā".
export const plain = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/ß/g, 'ss').toLowerCase();

export const isGerman = name => /tieng duc|german|deutsch/.test(plain(name));

// Khóa so trùng trong cùng một bộ. Tiếng Đức giữ chữ hoa (sie / Sie khác nhau).
export function cardKey(subject, front) {
  let f = front.normalize('NFC').replace(/[’‘`]/g, "'").replace(/[\s.,:;!?]+$/, '').replace(/\s+/g, ' ').trim();
  if (!isGerman(subject)) f = f.toLowerCase().replace(/ṁ/g, 'ṃ');
  return plain(subject.trim()) + ':' + f;
}

export function parseCards(text) {
  const cards = [], bad = [];
  let subject = '', topic = '';
  for (const raw of text.split(/\r?\n/)) {
    let line = tidy(raw);
    if (!line) continue;
    const name = line.replace(/^#+\s*/, ''), marked = name !== line;
    if (!line.includes('|')) {
      if (marked || aliasOf(name)) { subject = aliasOf(name) || name; topic = ''; }
      continue;
    }
    line = line.replace(/^\|/, '').replace(/\|$/, '');
    if (/^[\s|:-]+$/.test(line)) continue; // dòng kẻ của bảng
    const c = line.split('|').map(x => x.trim());
    const head = c[0].replace(/^#+\s*/, '');
    if (c.length <= 3 && head && (marked || aliasOf(head))) { subject = aliasOf(head) || head; topic = c[1] || ''; continue; }
    if (/^(từ|mặt trước|word|front)$/i.test(c[0])) continue; // dòng tiêu đề cột
    const val = i => (/^[-–—]?$/.test(c[i] || '') ? '' : c[i]);
    if (c.length < 4 || !val(0) || !val(3)) { bad.push(line); continue; }
    const card = {};
    FIELDS.forEach((f, i) => { card[f] = val(i); });
    const extra = c.slice(7).filter(x => !/^[-–—]?$/.test(x)), link = extra.find(x => /^https:\/\/\S+$/.test(x));
    if (link) card.src = link; // cột 8: link file âm thanh
    card.note = [card.note, ...extra.filter(x => x !== link)].filter(Boolean).join(' · ');
    card.unsure = FIELDS.some(f => card[f].includes('(?)'));
    FIELDS.forEach(f => { card[f] = card[f].replace(/\s*\(\?\)/g, '').replace(/\s*<br\s*\/?>\s*/gi, '\n').trim(); });
    if (!card.front || !card.meaning) { bad.push(line); continue; }
    card.subject = subject || 'Chưa phân loại';
    card.topic = topic || 'Chung';
    cards.push(card);
  }
  return { cards, bad };
}
