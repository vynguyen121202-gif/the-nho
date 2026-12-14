import { dayNumber, schedule, applyRating } from './fsrs.js';
import { parseCards, cardKey, plain } from './parse.js';
import { openDb, allCards, getKv, save } from './db.js';
import { PROMPT, SAMPLE } from './content.js';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view'), editor = $('#editor');
const LANGS = { pi: 'Tiếng Pali', de: 'Tiếng Đức' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  undo: svg('<path d="M9 5L4 10l5 5"/><path d="M4 10h10a5 5 0 0 1 0 10h-3"/>'),
  say: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9a4 4 0 0 1 0 6"/>'),
};

let cards = new Map();
let settings = { perDay: 10, dir: 'front', speak: true, big: false };
let log = {}; // { [ngày]: { pi: số thẻ mới đã học, de: ... } }
let lastBackup = 0, draft = null, study = null;
const deck = { lang: 'all', q: '', open: new Set() };

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

// Chỉ đổi trạng thái trên màn hình sau khi đã lưu xong vào máy.
async function commit(change) {
  try {
    await save(change);
  } catch (err) {
    toast('Không lưu được. Kiểm tra bộ nhớ máy rồi thử lại.');
    throw err;
  }
  (change.put || []).forEach(c => cards.set(c.id, c));
  (change.del || []).forEach(id => cards.delete(id));
}
const saveSettings = () => commit({ kv: { settings } });
const applySettings = () => document.documentElement.classList.toggle('big', settings.big);

function speak(text) {
  if (!('speechSynthesis' in window)) return toast('Máy này không có giọng đọc.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  u.rate = 0.9;
  const voices = speechSynthesis.getVoices().filter(x => /^de/i.test(x.lang));
  const pick = voices.find(x => x.localService) || voices[0]; // ưu tiên giọng chạy offline
  if (pick) u.voice = pick;
  speechSynthesis.speak(u);
}

/* ---------- Hôm nay ---------- */
function queueFor(lang) {
  const today = dayNumber();
  const mine = [...cards.values()].filter(c => c.lang === lang);
  const review = mine.filter(c => c.reps && c.due <= today).sort((a, b) => a.due - b.due);
  const unseen = mine.filter(c => !c.reps).sort((a, b) => a.created - b.created);
  const room = Math.max(0, settings.perDay - (log[today]?.[lang] || 0));
  const nextReview = mine.filter(c => c.reps && c.due > today).reduce((m, c) => Math.min(m, c.due), Infinity);
  return {
    total: mine.length, review, fresh: unseen.slice(0, room),
    next: unseen.length && settings.perDay ? today + 1 : nextReview,
  };
}
const whenText = day => {
  const n = day - dayNumber();
  return n === 1 ? 'ngày mai' : `${n} ngày nữa`;
};

function home() {
  const panels = Object.keys(LANGS).map(l => {
    const q = queueFor(l);
    if (!q.total) return '';
    const n = q.review.length + q.fresh.length;
    const info = n ? `${q.review.length} ôn lại, ${q.fresh.length} mới`
      : `Đã xong hôm nay${isFinite(q.next) ? `. Học tiếp ${whenText(q.next)}.` : ''}`;
    return `<section class="panel lang" data-l="${l}">
      <div class="row"><div><h2>${LANGS[l]}</h2><span class="muted">${info}</span></div>
        ${n ? `<div class="count">${n}<small>thẻ</small></div>` : ''}</div>
      ${n ? `<a class="btn main" href="#/study/${l}">Học ngay</a>` : ''}</section>`;
  }).join('');
  let since = lastBackup;
  if (!since) since = [...cards.values()].reduce((m, c) => Math.min(m, c.created), Date.now());
  const stale = cards.size && Date.now() - since > 14 * 864e5;
  view.innerHTML = `<div class="top"><h1>Hôm nay</h1><a class="icon" href="#/settings" aria-label="Cài đặt">${ICON.gear}</a></div>
    ${stale ? '<div class="note">Đã hơn 2 tuần chưa sao lưu. <a href="#/settings">Sao lưu ngay</a></div>' : ''}
    ${panels || `<section class="panel stack"><div><h2>Chưa có thẻ nào</h2>
      <p class="muted" style="margin:0">Gửi ảnh cho Claude rồi dán kết quả vào đây, hoặc học thử bộ thẻ có sẵn: 24 thẻ Pali (Ân đức Phật) và 6 thẻ tiếng Đức.</p></div>
      <a class="btn main" href="#/add">Thêm thẻ từ ảnh</a><button class="btn" id="sample">Dùng bộ thẻ có sẵn</button></section>`}`;
  $('#sample')?.addEventListener('click', async e => {
    e.target.disabled = true;
    const list = parseCards(SAMPLE).cards;
    await addCards(list);
    toast(`Đã thêm ${list.length} thẻ`);
    home();
  });
}

/* ---------- Học ---------- */
function startStudy(lang) {
  const q = queueFor(lang);
  study = { lang, queue: [...q.review, ...q.fresh].map(c => c.id), done: 0, shown: false, undo: [] };
  drawStudy();
}
const article = c => (c.lang === 'de' && /^(der|die|das) /.exec(c.front)?.[1]) || '';
const wordHtml = c => {
  const size = c.front.length > 26 ? 'l' : c.front.length > 13 ? 'm' : '';
  return `<div class="word ${size} ${article(c)}" lang="${c.lang}">${esc(c.front)}</div>`;
};
const daysText = n => n < 1 ? 'học lại' : n < 31 ? `${n} ngày` : n < 360 ? `${Math.round(n / 30)} tháng` : '1 năm';

function drawStudy() {
  const s = study;
  const c = cards.get(s.queue[0]);
  const total = s.done + s.queue.length;
  const top = `<div class="top"><a class="icon" href="#/" aria-label="Dừng học">${ICON.close}</a>
    <div class="bar"><i style="width:${total ? s.done / total * 100 : 100}%"></i></div>
    <span class="left" aria-label="Số thẻ còn lại">${s.queue.length}</span>
    <button class="icon" id="undo" aria-label="Quay lại thẻ trước" ${s.undo.length ? '' : 'disabled style="opacity:.3"'}>${ICON.undo}</button></div>`;
  if (!c) {
    const q = queueFor(s.lang);
    view.innerHTML = `${top}<div class="done"><h1>Xong rồi!</h1>
      <p class="muted">${s.done ? `Bạn vừa học ${s.done} thẻ ${LANGS[s.lang].replace('T', 't')}.` : 'Không còn thẻ nào cần học hôm nay.'}${isFinite(q.next) ? `<br>Lần học tiếp theo: ${whenText(q.next)}.` : ''}</p>
      <a class="btn main" href="#/">Về trang chính</a></div>`;
    $('#undo').onclick = undo;
    return;
  }
  const back = settings.dir === 'back'; // hỏi bằng nghĩa Việt
  const say = c.lang === 'de' ? `<button class="icon say" data-say aria-label="Nghe phát âm">${ICON.say}</button>` : '';
  const word = wordHtml(c) + (c.ipa ? `<div class="ipa">${esc(c.ipa)}</div>` : '') + say;
  const mean = `<div class="mean">${esc(c.meaning)}</div>${c.pos ? `<div class="muted">${esc(c.pos)}</div>` : ''}`;
  const extra = (c.ex ? `<div class="ex"><b lang="${c.lang}">${esc(c.ex)}</b>${c.exVi ? `<span>${esc(c.exVi)}</span>` : ''}</div>` : '')
    + (c.note ? `<div class="extra">${esc(c.note)}</div>` : '');
  const plan = schedule(c, dayNumber());
  const rates = ['Quên', 'Khó', 'Nhớ', 'Dễ'].map((t, i) =>
    `<button class="rate" data-g="${i + 1}" style="--k:var(--r${i + 1})">${t}<small>${daysText(plan[i + 1].days)}</small></button>`).join('');
  view.innerHTML = `${top}
    <div class="card" id="card"><div class="in">${back ? mean : word}
      ${s.shown ? `<div class="ans">${back ? word : mean}${extra}</div>` : ''}</div></div>
    <div class="foot">${s.shown ? `<div class="rates">${rates}</div>` : '<button class="btn main" id="show">Xem đáp án</button>'}</div>`;
  $('#undo').onclick = undo;
  $('#card').onclick = e => {
    if (e.target.closest('[data-say]')) speak(c.front);
    else if (!s.shown) reveal();
  };
  $('#show')?.addEventListener('click', reveal);
  view.querySelectorAll('.rate').forEach(b => { b.onclick = () => rate(+b.dataset.g); });
}

function reveal() {
  study.shown = true;
  drawStudy();
  const c = cards.get(study.queue[0]);
  if (settings.speak && c.lang === 'de') speak(c.front);
}

async function rate(g) {
  const s = study;
  if (s.busy || !s.shown) return;
  s.busy = true;
  try {
    const id = s.queue[0], old = cards.get(id), today = dayNumber();
    const step = { old, queue: [...s.queue], done: s.done, log };
    const newLog = old.reps ? log : { [today]: { ...log[today], [s.lang]: (log[today]?.[s.lang] || 0) + 1 } };
    await commit({ put: [applyRating(old, g, today)], kv: { log: newLog } });
    log = newLog;
    s.undo.push(step);
    s.queue.shift();
    if (g === 1) s.queue.splice(Math.min(5, s.queue.length), 0, id); // thẻ quên hiện lại sau vài thẻ
    else s.done++;
    s.shown = false;
  } finally { s.busy = false; }
  if (study === s) drawStudy();
}

async function undo() {
  const s = study, u = s.undo.at(-1);
  if (!u || s.busy) return;
  s.busy = true;
  try {
    await commit({ put: [u.old], kv: { log: u.log } });
    s.undo.pop();
    log = u.log;
    Object.assign(s, { queue: u.queue, done: u.done, shown: true });
  } finally { s.busy = false; }
  if (study === s) drawStudy();
}

// Phím tắt khi học trên máy tính: phím cách để lật, 1-4 để chấm.
document.addEventListener('keydown', e => {
  if (!study || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!study.shown && study.queue.length && e.key === ' ') { e.preventDefault(); reveal(); }
  else if (study.shown && /^[1-4]$/.test(e.key)) rate(+e.key);
});

/* ---------- Thêm thẻ ---------- */
const existingKeys = () => new Set([...cards.values()].map(c => cardKey(c.lang, c.front)));

async function addCards(list) {
  const now = Date.now();
  const put = list.map((c, i) => {
    const { on, dup, unsure, ...rest } = c;
    return { ...rest, id: crypto.randomUUID(), created: now + i, mod: now, reps: 0, lapses: 0 };
  });
  await commit({ put });
  navigator.storage?.persist?.(); // xin trình duyệt không tự xóa dữ liệu
}

function readPasted(text) {
  const { cards: found, bad } = parseCards(text);
  if (!found.length) {
    return toast(text.trim() ? 'Không thấy thẻ nào. Hãy chép nguyên khối kết quả của Claude.'
      : 'Chưa có gì để dán. Hãy chép kết quả của Claude trước.');
  }
  const seen = existingKeys();
  for (const c of found) {
    const k = cardKey(c.lang, c.front);
    c.dup = seen.has(k);
    c.on = !c.dup;
    seen.add(k);
  }
  draft = { cards: found, bad };
  add();
  scrollTo(0, 0);
}

function add() {
  if (draft) return preview();
  view.innerHTML = `<div class="top"><h1>Thêm thẻ</h1></div>
    <section class="panel"><h2>1. Gửi ảnh cho Claude</h2>
      <p class="muted">Gửi ảnh trong Project đã cài lời nhắc, rồi sao chép khối kết quả.</p>
      <a class="btn" href="https://claude.ai/projects" target="_blank" rel="noopener">Mở Claude</a></section>
    <section class="panel"><h2>2. Dán kết quả</h2>
      <p class="muted">Bạn sẽ được xem lại trước khi lưu.</p>
      <button class="btn main" id="paste">Dán kết quả</button>
      <textarea id="text" rows="3" style="margin-top:.65rem" aria-label="Kết quả của Claude" placeholder="Hoặc nhấn giữ vào đây để dán"></textarea></section>
    <details class="panel" ${cards.size ? '' : 'open'}><summary>Cài lời nhắc cho Claude (làm một lần)</summary>
      <ol><li>Bấm nút sao chép bên dưới.</li><li>Trong Claude, tạo một Project tên "Flashcard".</li>
      <li>Dán vào phần hướng dẫn (Instructions) của Project và lưu.</li></ol>
      <p class="muted">Từ đó về sau chỉ cần gửi ảnh vào Project này. Nếu không dùng Project, hãy dán lời nhắc kèm ảnh mỗi lần gửi.</p>
      <button class="btn" id="copy">Sao chép lời nhắc</button>
      <details style="margin-top:.6rem"><summary class="small">Xem lời nhắc</summary><pre class="prompt">${esc(PROMPT)}</pre></details></details>`;
  $('#paste').onclick = async () => {
    const typed = $('#text').value;
    if (typed.trim()) return readPasted(typed);
    let text;
    try { text = await navigator.clipboard.readText(); } catch {
      $('#text').focus();
      return toast('Nhấn giữ vào ô bên dưới rồi chọn Dán.');
    }
    readPasted(text);
  };
  $('#text').addEventListener('paste', () => setTimeout(() => $('#text') && readPasted($('#text').value)));
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(PROMPT); toast('Đã sao chép lời nhắc'); }
    catch { toast('Không sao chép được. Hãy mở "Xem lời nhắc" và chép tay.'); }
  };
}

function preview() {
  const dup = draft.cards.filter(c => c.dup).length;
  const unsure = draft.cards.filter(c => c.unsure && !c.dup).length;
  const groups = new Map();
  draft.cards.forEach((c, i) => {
    const k = c.lang + '|' + c.topic;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  const row = i => {
    const c = draft.cards[i];
    const tag = c.dup ? '<span class="tag">Đã có</span>' : c.unsure ? '<span class="tag">Cần xem lại</span>' : '';
    return `<div class="item ${c.on ? '' : 'off'}"><input type="checkbox" data-i="${i}" ${c.on ? 'checked' : ''} aria-label="Lưu ${esc(c.front)}">
      <button data-edit="${i}"><b lang="${c.lang}">${esc(c.front)}</b><span>${esc(c.meaning)}</span>${tag}</button></div>`;
  };
  view.innerHTML = `<div class="top"><h1>Xem lại ${draft.cards.length} thẻ</h1></div>
    <p class="muted">Chạm vào thẻ để sửa, bỏ dấu chọn nếu không muốn lưu.${dup ? ` ${dup} thẻ đã có sẵn nên được bỏ qua.` : ''}</p>
    ${unsure ? `<div class="note">Claude đọc chưa chắc ${unsure} thẻ. Hãy so lại với ảnh.</div>` : ''}
    ${draft.bad.length ? `<details class="note"><summary>${draft.bad.length} dòng không đọc được</summary>${draft.bad.map(b => `<div class="small">${esc(b)}</div>`).join('')}</details>` : ''}
    ${[...groups.values()].map(ids => `<section class="panel"><h2>${esc(draft.cards[ids[0]].topic)}</h2>
      <p class="muted small">${LANGS[draft.cards[ids[0]].lang]}</p>${ids.map(row).join('')}</section>`).join('')}
    <div class="sticky"><button class="btn" id="cancel">Hủy</button><button class="btn main" id="save"></button></div>`;
  const count = () => {
    const n = draft.cards.filter(c => c.on).length;
    $('#save').textContent = `Lưu ${n} thẻ`;
    $('#save').disabled = !n;
  };
  count();
  view.querySelectorAll('[data-i]').forEach(x => {
    x.onchange = () => {
      draft.cards[x.dataset.i].on = x.checked;
      x.closest('.item').classList.toggle('off', !x.checked);
      count();
    };
  });
  view.querySelectorAll('[data-edit]').forEach(b => {
    b.onclick = () => {
      const i = +b.dataset.edit;
      openEditor(draft.cards[i], v => {
        const c = { ...draft.cards[i], ...v, unsure: false };
        const k = cardKey(c.lang, c.front);
        c.dup = existingKeys().has(k) || draft.cards.some((o, j) => j !== i && o.on && cardKey(o.lang, o.front) === k);
        c.on = !c.dup;
        draft.cards[i] = c;
        const y = scrollY;
        preview();
        scrollTo(0, y);
      });
    };
  });
  $('#cancel').onclick = () => { draft = null; add(); scrollTo(0, 0); };
  $('#save').onclick = async e => {
    e.target.disabled = true;
    const list = draft.cards.filter(c => c.on);
    try { await addCards(list); } catch { e.target.disabled = false; return; }
    draft = null;
    toast(`Đã lưu ${list.length} thẻ`);
    location.hash = '#/';
  };
}

/* ---------- Bộ thẻ ---------- */
function deckView() {
  const tabs = [['all', 'Tất cả'], ['pi', 'Pali'], ['de', 'Đức']];
  view.innerHTML = `<div class="top"><h1>Bộ thẻ</h1><span class="muted">${cards.size} thẻ</span></div>
    <input type="search" id="q" placeholder="Tìm từ hoặc nghĩa" aria-label="Tìm thẻ" value="${esc(deck.q)}">
    <div class="tabs">${tabs.map(([k, t]) => `<button data-l="${k}" aria-pressed="${deck.lang === k}">${t}</button>`).join('')}</div>
    <div id="list"></div>`;
  $('#q').oninput = e => { deck.q = e.target.value; drawList(); };
  const buttons = view.querySelectorAll('.tabs button');
  buttons.forEach(b => {
    b.onclick = () => {
      deck.lang = b.dataset.l;
      buttons.forEach(x => x.setAttribute('aria-pressed', x === b));
      drawList();
    };
  });
  drawList();
}

function drawList() {
  const q = plain(deck.q.trim()), groups = new Map();
  [...cards.values()].sort((a, b) => a.created - b.created).forEach(c => {
    if (deck.lang !== 'all' && c.lang !== deck.lang) return;
    if (q && !plain(`${c.front} ${c.meaning} ${c.topic}`).includes(q)) return;
    const k = c.lang + '|' + c.topic;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  });
  const list = $('#list');
  list.innerHTML = [...groups].reverse().map(([k, cs]) => `<details class="panel topic ${cs[0].lang}" data-k="${esc(k)}" ${q || deck.open.has(k) ? 'open' : ''}>
    <summary>${esc(cs[0].topic)} <i>${cs.length}</i></summary>
    ${cs.map(c => `<div class="item"><button data-id="${c.id}"><b lang="${c.lang}" class="${article(c)}">${esc(c.front)}</b><span>${esc(c.meaning)}</span></button></div>`).join('')}</details>`).join('')
    || `<p class="muted" style="text-align:center;padding:2rem 0">${cards.size ? 'Không tìm thấy thẻ nào.' : 'Chưa có thẻ nào. Vào "Thêm thẻ" để bắt đầu.'}</p>`;
  list.querySelectorAll('details').forEach(d => {
    d.ontoggle = () => { if (!deck.q.trim()) deck.open[d.open ? 'add' : 'delete'](d.dataset.k); };
  });
  list.querySelectorAll('[data-id]').forEach(b => {
    b.onclick = () => {
      const c = cards.get(b.dataset.id);
      const refresh = msg => { const y = scrollY; toast(msg); deckView(); scrollTo(0, y); };
      openEditor(c,
        async v => { await commit({ put: [{ ...c, ...v, mod: Date.now() }] }); refresh('Đã lưu'); },
        async () => { await commit({ del: [c.id] }); refresh('Đã xóa thẻ'); });
    };
  });
}

function openEditor(c, onSave, onDelete) {
  const f = (k, label, area) => `<label class="field"><span>${label}</span>${area
    ? `<textarea name="${k}" rows="2">${esc(c[k])}</textarea>`
    : `<input type="text" name="${k}" value="${esc(c[k])}" autocomplete="off" autocapitalize="off">`}</label>`;
  const langs = Object.entries(LANGS).map(([k, t]) => `<option value="${k}" ${c.lang === k ? 'selected' : ''}>${t}</option>`).join('');
  editor.innerHTML = `<form method="dialog"><div class="top"><h1>Sửa thẻ</h1><button type="button" class="icon" id="x" aria-label="Đóng">${ICON.close}</button></div>
    ${f('front', 'Từ')}${f('meaning', 'Nghĩa', 1)}${f('ipa', 'Phát âm')}${f('pos', 'Loại từ')}${f('ex', 'Ví dụ', 1)}${f('exVi', 'Dịch ví dụ', 1)}${f('note', 'Ghi chú', 1)}${f('topic', 'Chủ đề')}
    <label class="field"><span>Ngôn ngữ</span><select name="lang">${langs}</select></label>
    <div class="${onDelete ? 'pair' : ''}">${onDelete ? '<button type="button" class="btn danger" id="del">Xóa thẻ</button>' : ''}<button class="btn main">Lưu</button></div></form>`;
  $('#x').onclick = () => editor.close();
  $('form', editor).onsubmit = e => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.normalize('NFC').trim()]));
    if (!v.front || !v.meaning) return $(`[name=${v.front ? 'meaning' : 'front'}]`, editor).focus();
    v.topic ||= 'Chưa đặt tên';
    editor.close();
    onSave(v);
  };
  if (onDelete) $('#del').onclick = () => { if (confirm(`Xóa thẻ "${c.front}"?`)) { editor.close(); onDelete(); } };
  editor.showModal();
  editor.scrollTop = 0;
}

/* ---------- Cài đặt ---------- */
function settingsView() {
  const opt = (v, t) => `<option value="${v}" ${settings.dir === v ? 'selected' : ''}>${t}</option>`;
  view.innerHTML = `<div class="top" style="justify-content:flex-start"><a class="icon" href="#/" aria-label="Quay lại">${ICON.back}</a><h1>Cài đặt</h1></div>
    <section class="panel">
      <label class="field"><span>Số từ mới mỗi ngày (cho mỗi ngôn ngữ)</span><input type="number" id="perDay" min="0" max="100" inputmode="numeric" value="${settings.perDay}"></label>
      <label class="field"><span>Mặt trước của thẻ</span><select id="dir">${opt('front', 'Từ Đức / Pali')}${opt('back', 'Nghĩa tiếng Việt')}</select></label>
      <label class="switch">Tự đọc từ tiếng Đức<input type="checkbox" id="speak" ${settings.speak ? 'checked' : ''}></label>
      <label class="switch">Chữ to hơn<input type="checkbox" id="big" ${settings.big ? 'checked' : ''}></label></section>
    <section class="panel stack"><div><h2>Sao lưu</h2><p class="muted" style="margin:0">Thẻ chỉ nằm trong máy này. Thỉnh thoảng hãy lưu một file ra Google Drive để phòng mất máy.
      ${lastBackup ? `<br>Lần gần nhất: ${new Date(lastBackup).toLocaleDateString('vi-VN')}.` : ''}</p></div>
      <button class="btn main" id="export" ${cards.size ? '' : 'disabled'}>Sao lưu ra file</button>
      <button class="btn" id="import">Khôi phục từ file</button><input type="file" id="file" accept=".json,application/json,text/plain" hidden></section>`;
  $('#perDay').onchange = e => {
    settings.perDay = Math.min(100, Math.max(0, Math.round(+e.target.value) || 0));
    e.target.value = settings.perDay;
    saveSettings();
  };
  $('#dir').onchange = e => { settings.dir = e.target.value; saveSettings(); };
  $('#speak').onchange = e => { settings.speak = e.target.checked; saveSettings(); };
  $('#big').onchange = e => { settings.big = e.target.checked; applySettings(); saveSettings(); };
  $('#export').onclick = backup;
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = e => e.target.files[0] && restore(e.target.files[0]);
}

async function backup() {
  const d = new Date(), two = n => String(n).padStart(2, '0');
  const name = `the-nho-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const data = JSON.stringify({ app: 'the-nho', version: 1, settings, log, cards: [...cards.values()] });
  // Trình duyệt chỉ cho chia sẻ một số loại file; .txt nằm trong số đó, .json thì không.
  const share = new File([data], name + '.txt', { type: 'text/plain' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [share] })) {
    try { await navigator.share({ files: [share], title: name }); } catch (err) {
      if (err.name === 'AbortError') return;
      download(data, name);
    }
  } else download(data, name);
  lastBackup = Date.now();
  await commit({ kv: { lastBackup } });
  toast('Đã tạo file sao lưu');
  settingsView();
}

function download(data, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  a.download = name + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function restore(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { /* báo lỗi bên dưới */ }
  const ok = data?.app === 'the-nho' && Array.isArray(data.cards)
    && data.cards.every(c => c && /^[\w-]+$/.test(c.id) && Object.hasOwn(LANGS, c.lang)
      && typeof c.front === 'string' && typeof c.meaning === 'string' && typeof c.topic === 'string');
  if (!ok) return toast('File này không phải bản sao lưu của Thẻ Nhớ.');
  // Gộp: thẻ nào mới hơn thì giữ, không xóa thẻ đang có.
  const put = data.cards.filter(c => !cards.has(c.id) || (cards.get(c.id).mod || 0) < (c.mod || 0));
  const today = dayNumber(), theirs = data.log?.[today] || {}, ours = log[today] || {};
  const newLog = { [today]: { pi: Math.max(ours.pi || 0, theirs.pi || 0), de: Math.max(ours.de || 0, theirs.de || 0) } };
  const kv = { log: newLog };
  if (!cards.size && data.settings) kv.settings = { ...settings, ...data.settings };
  await commit({ put, kv });
  log = newLog;
  if (kv.settings) { settings = kv.settings; applySettings(); }
  toast(`Đã khôi phục ${put.length} thẻ`);
  settingsView();
}

/* ---------- Điều hướng ---------- */
function route() {
  const [page = '', arg] = location.hash.replace(/^#\//, '').split('/');
  if (editor.open) editor.close();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  study = null;
  const studying = page === 'study' && Object.hasOwn(LANGS, arg || '');
  document.body.classList.toggle('study', studying);
  const tab = { add: 'add', deck: 'deck' }[page] || 'home';
  document.querySelectorAll('#nav a').forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (studying) startStudy(arg);
  else ({ add, deck: deckView, settings: settingsView }[page] || home)();
  scrollTo(0, 0);
}

async function main() {
  await openDb();
  (await allCards()).forEach(c => cards.set(c.id, c));
  settings = { ...settings, ...(await getKv('settings')) };
  log = (await getKv('log')) || {};
  lastBackup = (await getKv('lastBackup')) || 0;
  applySettings();
  addEventListener('hashchange', route);
  // Mở lại app vào ngày hôm sau thì cập nhật số thẻ.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && /^(#\/)?$/.test(location.hash)) home(); });
  route();
}

main().catch(err => {
  console.error(err);
  view.innerHTML = '<div class="note">Không mở được dữ liệu trên máy. Hãy đóng app rồi mở lại. Nếu đang dùng chế độ ẩn danh, hãy chuyển sang cửa sổ thường.</div>';
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
