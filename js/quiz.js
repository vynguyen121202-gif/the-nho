// Luật học: chọn thẻ cho mỗi lượt, quyết định kiểu trả lời, chấm bài gõ.
import { applyRating } from './fsrs.js';
import { plain, isGerman } from './parse.js';

// Số lần nhớ liên tiếp. Thẻ từ bản cũ chưa có số này thì suy ra từ lịch ôn.
export const streak = c => c.ok ?? (!c.reps ? 0 : c.due > c.last ? 2 : 0);
export const isKnown = c => !!c.reps && streak(c) >= 2;

// Thẻ mới hoặc lâu không gặp thì lướt. Thẻ đã 2 lần mà vẫn quên thì chấm 3 nút.
export const cardMode = (c, today) => c.tick && today - c.last < 30 ? 'tick' : 'swipe';

export function answerCard(c, grade, today) {
  const next = applyRating(c, grade, today);
  next.ok = grade === 1 ? 0 : streak(c) + 1;
  next.tick = !!c.tick || (grade === 1 && next.reps >= 2);
  return next;
}

// Trộn đều hai danh sách để không đoán được thẻ nào là thẻ kiểm tra.
function interleave(a, b) {
  return [...a.map((c, i) => [(i + 0.5) / a.length, c]), ...b.map((c, i) => [(i + 0.5) / b.length, c])]
    .sort((x, y) => x[0] - y[0]).map(x => x[1]);
}

// room: số thẻ mới còn được học. tests: thẻ mới nhớ một lần, xen vào để kiểm tra lại.
export function planRound(pool, today, room) {
  const seen = pool.filter(c => c.reps), due = seen.filter(c => c.due <= today).sort((a, b) => a.due - b.due);
  const forgotten = due.filter(c => streak(c) === 0);
  const review = due.filter(c => streak(c) > 0);
  const tests = forgotten.length
    ? seen.filter(c => c.due > today && streak(c) === 1).sort((a, b) => a.mod - b.mod).slice(0, Math.max(3, forgotten.length))
    : [];
  const fresh = pool.filter(c => !c.reps).sort((a, b) => a.created - b.created).slice(0, Math.max(0, room));
  return { list: [...interleave(forgotten, tests), ...review, ...fresh], forgotten, tests, review, fresh };
}

/* ---------- Gõ từ ---------- */
// Bình thường cho nghĩa, gõ từ. Nếu mặt trước là câu hỏi thì gõ câu trả lời.
export function typeSide(c) {
  const side = /\?$/.test(c.front.trim()) || c.front.length > 40 ? 'meaning' : 'front';
  return c[side].length > 40 || c[side].includes('\n') ? null : side; // quá dài để gõ
}

const norm = s => s.normalize('NFC').toLowerCase().replace(/ṁ/g, 'ṃ').replace(/[’‘'`"“”]/g, '')
  .replace(/[.,:;!?…()\-–/]+/g, ' ').replace(/\s+/g, ' ').trim();

// 'right' đúng, 'near' đúng nhưng sai dấu, 'article' sai mạo từ, 'wrong' sai
export function checkAnswer(typed, c, side, subjectName) {
  const want = c[side];
  const accept = side === 'front' ? [want]
    : [want, want.replace(/\(.*?\)/g, ''), ...want.replace(/\(.*?\)/g, '').split(/[,;/]/)];
  const t = norm(typed), all = accept.map(norm).filter(Boolean);
  if (!t) return 'wrong';
  if (all.includes(t)) return 'right';
  if (all.some(a => plain(a) === plain(t))) return 'near';
  if (side === 'front' && isGerman(subjectName)) {
    const bare = s => plain(s).replace(/^(der|die|das) /, '');
    if (/^(der|die|das) /.test(all[0]) && bare(all[0]) === bare(t)) return 'article';
  }
  return 'wrong';
}

// Các chữ khó gõ trên bàn phím điện thoại, lấy từ chính bộ thẻ. Quá nhiều thì bỏ qua.
export function specialLetters(pool, subjectName) {
  const base = isGerman(subjectName) ? 'äöüß' : /tieng pali/.test(plain(subjectName)) ? 'āīūṃṅñṭḍṇḷ' : '';
  const set = new Set(base);
  for (const c of pool) {
    if (typeSide(c) !== 'front') continue;
    for (const ch of c.front.normalize('NFC').toLowerCase()) if (ch > '\x7f' && /\p{L}/u.test(ch)) set.add(ch);
  }
  return set.size <= 16 + base.length ? [...set].sort((a, b) => a.localeCompare(b)) : [];
}
