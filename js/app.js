import { dayNumber, schedule } from './fsrs.js';
import { planRound, learnOrder, cardMode, answerCard, isKnown, typeSide, checkAnswer, specialLetters } from './quiz.js';
import { speak, stopSound, playBlob, record } from './sound.js';
import { parseCards, cardKey, plain, isGerman } from './parse.js';
import { openDb, allCards, getKv, getAudio, save } from './db.js';
import { PROMPT, SAMPLE, askExamples } from './content.js';
import { findSounds, fetchSound, canLookup } from './lookup.js';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view'), editor = $('#editor');
// Giọng đọc có sẵn trên máy. Cột cuối dùng để đoán theo tên bộ (đã bỏ dấu).
const VOICES = [
  ['de-DE', 'Tiếng Đức', /tieng duc|german|deutsch/], ['en-US', 'Tiếng Anh', /tieng anh|english|ielts|toeic/],
  ['zh-CN', 'Tiếng Trung', /tieng (trung|hoa)|hsk/], ['ja-JP', 'Tiếng Nhật', /tieng nhat|jlpt/],
  ['ko-KR', 'Tiếng Hàn', /tieng han|topik/], ['fr-FR', 'Tiếng Pháp', /tieng phap/],
  ['es-ES', 'Tiếng Tây Ban Nha', /tieng tay ban nha/], ['it-IT', 'Tiếng Ý', /tieng y$/],
  ['ru-RU', 'Tiếng Nga', /tieng nga$/], ['th-TH', 'Tiếng Thái', /tieng thai/], ['vi-VN', 'Tiếng Việt', /tieng viet/],
  ['pi', 'Tiếng Pali (giọng gần đúng)', /tieng pali/],
];
const guessVoice = name => VOICES.find(v => v[2].test(plain(name)))?.[0] || '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  undo: svg('<path d="M9 5L4 10l5 5"/><path d="M4 10h10a5 5 0 0 1 0 10h-3"/>'),
  left: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  right: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  say: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9a4 4 0 0 1 0 6"/>'),
};

let cards = new Map();   // card.lang là mã của bộ thẻ chứa nó
let subjects = [];       // các bộ thẻ: { id, name, voice, study }
let settings = { perDay: 10, dir: 'front', speak: true, big: false };
let log = {}; // { [ngày]: { [mã bộ]: số thẻ mới đã học } }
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
const subjectOf = id => subjects.find(s => s.id === id) || { id, name: 'Chưa phân loại', voice: '' };
const used = () => { const ids = new Set([...cards.values()].map(c => c.lang)); return subjects.filter(s => ids.has(s.id)); };
// Tìm bộ theo tên (không phân biệt hoa thường, dấu); chưa có thì thêm vào danh sách.
function findOrAdd(list, name, voice = guessVoice(name)) {
  name = name.trim() || 'Chưa phân loại';
  let s = list.find(x => x.name.toLowerCase() === name.toLowerCase()) || list.find(x => plain(x.name) === plain(name));
  if (!s) list.push(s = { id: 's-' + crypto.randomUUID(), name, voice });
  return s.id;
}
const subjectInput = (value, attrs) => `<input type="text" list="subjects" value="${esc(value)}" autocomplete="off" ${attrs}>`;
const subjectList = () => `<datalist id="subjects">${used().map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>`;
const saveSettings = () => commit({ kv: { settings } });
const applySettings = () => document.documentElement.classList.toggle('big', settings.big);

/* ---------- Cách học của từng bộ ---------- */
const poolOf = id => [...cards.values()].filter(c => c.lang === id);
const topicsOf = pool => [...new Set(pool.slice().sort((a, b) => a.created - b.created).map(c => c.topic))];
// by: 'day' học theo số thẻ mỗi ngày, 'topic' học theo bài. input: 'swipe' lướt thẻ, 'type' gõ từ.
function configOf(s) {
  const cfg = { by: 'day', topic: '', input: 'swipe', perDay: settings.perDay, ...s.study };
  if (cfg.by === 'topic' && !topicsOf(poolOf(s.id)).includes(cfg.topic)) cfg.by = 'day';
  return cfg;
}
async function setConfig(s, change) {
  const subs = subjects.map(x => x.id === s.id ? { ...x, study: { ...x.study, ...change } } : x);
  await commit({ kv: { subjects: subs } });
  subjects = subs;
}
function roundFor(s, cfg = configOf(s)) {
  const today = dayNumber(), all = poolOf(s.id);
  const pool = cfg.by === 'topic' ? all.filter(c => c.topic === cfg.topic) : all;
  const room = cfg.by === 'topic' ? Infinity : cfg.perDay - (log[today]?.[s.id] || 0);
  return { ...planRound(pool, today, room), pool, all };
}
function nextDay(s) {
  const today = dayNumber(), pool = poolOf(s.id);
  if (pool.some(c => !c.reps) && configOf(s).perDay) return today + 1;
  return pool.filter(c => c.reps).reduce((m, c) => Math.min(m, Math.max(c.due, today + 1)), Infinity);
}
const whenText = day => {
  const n = day - dayNumber();
  return n === 1 ? 'ngày mai' : `${n} ngày nữa`;
};
const colorOf = id => `--c:var(--s${Math.max(0, subjects.findIndex(s => s.id === id)) % 6})`;
const progress = pool => {
  const k = pool.filter(isKnown).length;
  return `<span class="prog"><i style="width:${pool.length ? k / pool.length * 100 : 0}%"></i></span><span class="small">Đã thuộc ${k}/${pool.length}</span>`;
};

/* ---------- Hôm nay ---------- */
function home() {
  const tiles = used().map(s => ({ s, cfg: configOf(s), r: roundFor(s) }))
    .sort((a, b) => !a.r.list.length - !b.r.list.length) // bộ còn thẻ cần học lên trước
    .map(({ s, cfg, r }) => {
      const n = r.list.length, byTopic = cfg.by === 'topic';
      const bits = [r.forgotten.length && `${r.forgotten.length} thẻ quên`, r.tests.length && `${r.tests.length} thẻ kiểm tra lại`,
        r.review.length && `${r.review.length} ôn lại`, r.fresh.length && `${r.fresh.length} mới`].filter(Boolean).join(', ');
      const next = nextDay(s);
      const info = n ? bits : byTopic ? 'Đã học hết bài này.' : `Đã xong hôm nay.${isFinite(next) ? ` Học tiếp ${whenText(next)}.` : ''}`;
      const other = byTopic ? planRound(r.all.filter(c => c.topic !== cfg.topic), dayNumber(), 0) : null;
      const left = other ? other.forgotten.length + other.review.length : 0;
      return `<section class="tile" style="${colorOf(s.id)}">
        <div class="row"><div><h2>${esc(s.name)}</h2>${byTopic ? `<p class="lesson">${/^bài/i.test(cfg.topic) ? '' : 'Bài: '}${esc(cfg.topic)}</p>` : ''}<p>${info}${left ? ` Bài khác còn ${left} thẻ cần ôn.` : ''}</p></div>
          ${n ? `<div class="pile" aria-label="${n} thẻ"><b>${n}</b></div>` : ''}</div>
        ${progress(r.all)}
        <div class="acts">${n || byTopic ? `<a class="btn ink" href="#/study/${s.id}">${n ? 'Học ngay' : 'Ôn lại bài'}</a>` : ''}<a class="btn line" href="#/setup/${s.id}">Cách học</a></div></section>`;
    }).join('');
  let since = lastBackup;
  if (!since) since = [...cards.values()].reduce((m, c) => Math.min(m, c.created), Date.now());
  const stale = cards.size && Date.now() - since > 14 * 864e5;
  view.innerHTML = `<div class="top"><h1>Hôm nay</h1><a class="icon" href="#/settings" aria-label="Cài đặt">${ICON.gear}</a></div>
    ${stale ? '<div class="note">Đã hơn 2 tuần chưa sao lưu. <a href="#/settings">Sao lưu ngay</a></div>' : ''}
    ${tiles || `<section class="panel stack"><div><h2>Chưa có thẻ nào</h2>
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

function setupView(id) {
  const s = subjectOf(id), pool = poolOf(id), cfg = configOf(s), r = roundFor(s, cfg), topics = topicsOf(pool);
  const n = r.list.length, total = r.pool.length;
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, t]) => `<button data-set="${key}" data-v="${v}" aria-pressed="${cfg[key] === v}">${t}</button>`).join('')}</div>`;
  const counts = [...new Set([5, 10, 15, 20, 30, cfg.perDay])].sort((a, b) => a - b);
  view.innerHTML = `<div class="top left-top"><a class="icon" href="#/" aria-label="Quay lại">${ICON.back}</a><h1>${esc(s.name)}</h1></div>
    <section class="panel" style="${colorOf(id)}"><h2>Học theo</h2>${seg('by', [['day', 'Mỗi ngày'], ['topic', 'Theo bài']])}
      ${cfg.by === 'day' ? `<p class="muted">Số thẻ mới mỗi ngày. Thẻ đến hạn ôn sẽ được cộng thêm.</p>
        <div class="chips">${counts.map(k => `<button data-day="${k}" aria-pressed="${cfg.perDay === k}">${k}</button>`).join('')}</div>`
        : `<div class="lessons">${topics.map((t, i) => `<button data-topic="${i}" aria-pressed="${cfg.topic === t}"><b>${esc(t)}</b>${progress(pool.filter(c => c.topic === t))}</button>`).join('')}</div>`}</section>
    <section class="panel"><h2>Cách trả lời</h2>${seg('input', [['swipe', 'Lướt thẻ'], ['type', 'Gõ từ']])}
      <p class="muted" style="margin:0">${cfg.input === 'type' ? 'App cho nghĩa, bạn gõ từ. App tự chấm đúng hay sai. Thẻ có đáp án dài vẫn dùng lướt.'
        : 'Lướt phải nếu nhớ, lướt trái nếu quên. Thẻ quên từ 2 lần sẽ chuyển sang 3 nút Quên, Khó, Dễ.'}</p></section>
    <a class="btn main big" ${n || cfg.by === 'topic' ? `href="#/study/${id}"` : 'aria-disabled="true"'}>${n ? `Bắt đầu, ${n} thẻ` : cfg.by === 'topic' ? `Ôn lại cả bài, ${total} thẻ` : 'Đã xong hôm nay'}</a>
    ${lacking(s).any ? `<a class="btn text" href="#/fill/${id}">Bổ sung ví dụ, âm thanh</a>` : ''}`;
  const set = async change => { await setConfig(s, change); const y = scrollY; setupView(id); scrollTo(0, y); };
  view.querySelectorAll('[data-set]').forEach(b => {
    b.onclick = () => set(b.dataset.set === 'by' && b.dataset.v === 'topic'
      ? { by: 'topic', topic: topics.includes(cfg.topic) ? cfg.topic : topics.find(t => pool.some(c => c.topic === t && !isKnown(c))) || topics[0] }
      : { [b.dataset.set]: b.dataset.v });
  });
  view.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => set({ perDay: +b.dataset.day }); });
  view.querySelectorAll('[data-topic]').forEach(b => { b.onclick = () => askTopic(s, topics[b.dataset.topic]); });
}

// Chạm vào một bài thì hỏi lại trước khi học.
function askTopic(s, t) {
  const pool = poolOf(s.id).filter(c => c.topic === t), left = pool.filter(c => !isKnown(c)).length;
  editor.innerHTML = `<form method="dialog"><h2>Bạn muốn học ${esc(/^bài/i.test(t) ? t : 'bài ' + t)}?</h2>
    <p class="muted">Tổng ${pool.length} thẻ${left < pool.length ? `, còn ${left} thẻ chưa thuộc` : ''}.</p>
    <div class="pair"><button type="button" class="btn" id="back">Quay lại</button><button class="btn main" id="go">Học bài này</button></div></form>`;
  $('#back').onclick = () => editor.close();
  $('form', editor).onsubmit = async e => {
    e.preventDefault();
    editor.close();
    await setConfig(s, { by: 'topic', topic: t });
    location.hash = `#/study/${s.id}`;
  };
  editor.showModal();
  $('#go').focus();
}

/* ---------- Học ---------- */
const article = c => (isGerman(subjectOf(c.lang).name) && /^(der|die|das) /.exec(c.front)?.[1]) || '';
const daysText = n => n < 1 ? 'học lại' : n < 31 ? `${n} ngày` : n < 360 ? `${Math.round(n / 30)} tháng` : '1 năm';
const sizeOf = s => s.length > 60 ? 's' : s.length > 26 ? 'l' : s.length > 13 ? 'm' : '';
const canSay = c => c.audio || subjectOf(c.lang).voice;
const sayButton = c => canSay(c) ? `<button class="icon say" type="button" data-say aria-label="Nghe phát âm">${ICON.say}</button>${c.audio && c.heard ? `<div class="heard">đọc dạng gốc: ${esc(c.heard)}</div>` : ''}` : '';
const wordHtml = c => {
  const a = article(c), rest = a ? c.front.slice(4) : c.front;
  return `<div class="word ${sizeOf(c.front)}" lang="${subjectOf(c.lang).voice}">${a ? `<span class="art ${a}">${a}</span> ` : ''}${esc(rest)}</div>`;
};
const meanHtml = (c, big) => `<div class="mean ${/\n/.test(c.meaning) || c.meaning.length > 90 ? 'long' : big ? sizeOf(c.meaning) + ' huge' : ''}">${esc(c.meaning)}</div>`;
const extraHtml = c => (c.ex ? `<div class="ex"><b lang="${subjectOf(c.lang).voice}">${esc(c.ex)}</b>${c.exVi ? `<span>${esc(c.exVi)}</span>` : ''}</div>` : '')
  + (c.note ? `<div class="extra">${esc(c.note)}</div>` : '');

async function sayCard(c, quiet) {
  const { voice } = subjectOf(c.lang);
  if (c.audio) {
    const blob = await getAudio(c.id);
    if (blob) { try { await playBlob(blob); } catch { if (!quiet) toast('Không phát được bản ghi âm này.'); } return; }
  }
  if (voice && !speak(c.front, voice) && !quiet) toast('Máy chưa có giọng đọc phù hợp. Bạn có thể ghi âm trong phần sửa thẻ.');
}

function startStudy(id) {
  const s = subjectOf(id), cfg = configOf(s), r = roundFor(s, cfg);
  // Bài đã học hết mà vẫn mở thì ôn lại cả bài.
  const list = r.list.length || cfg.by === 'day' ? r.list : r.pool;
  study = { lang: id, cfg, round: 1, undo: [] };
  beginRound(list);
}
function beginRound(list) {
  Object.assign(study, { queue: list.map(c => c.id), done: 0, good: 0, bad: 0, undo: [], shown: false, seen: false, missed: false, checked: null });
  drawStudy();
}
const current = () => cards.get(study?.queue[0]);
function modeOf(c) {
  if (study.cfg.input === 'type' && typeSide(c)) return 'type';
  return cardMode(c, dayNumber());
}

function studyTop() {
  const s = study, total = s.done + s.queue.length;
  return `<div class="top"><a class="icon" href="#/" aria-label="Dừng học">${ICON.close}</a>
    <div class="bar"><i style="width:${total ? s.done / total * 100 : 100}%"></i></div>
    <span class="left" aria-label="Số thẻ còn lại">${s.queue.length}</span>
    <button class="icon" id="undo" aria-label="Quay lại thẻ trước" ${s.undo.length ? '' : 'disabled style="opacity:.3"'}>${ICON.undo}</button></div>`;
}

function drawStudy() {
  const s = study, c = current();
  if (!c) return drawEnd();
  const mode = modeOf(c);
  if (mode === 'type') return drawType(c);
  const back = settings.dir === 'back'; // hỏi bằng mặt sau
  const word = wordHtml(c) + (c.ipa ? `<div class="ipa">${esc(c.ipa)}</div>` : '') + sayButton(c);
  const mean = `${meanHtml(c, back)}${c.pos ? `<div class="pos">${esc(c.pos)}</div>` : ''}`;
  const rear = back ? `${word}<div class="ans">${extraHtml(c)}</div>`
    : `<div class="echo" lang="${subjectOf(c.lang).voice}">${esc(c.front)}${sayButton(c)}</div>${mean}${extraHtml(c)}`;
  view.innerHTML = `${studyTop()}
    <div class="stage" style="${colorOf(c.lang)}">
      ${s.queue.length > 2 ? '<div class="under two"></div>' : ''}${s.queue.length > 1 ? '<div class="under"></div>' : ''}
      <div class="card" id="card" data-mode="${mode}"><div class="flip ${s.shown ? 'on' : ''}">
        <div class="face front"><div class="in">${back ? mean : word}</div></div>
        <div class="face rear"><div class="in">${rear}</div></div></div>
        <div class="stamp yes">Nhớ</div><div class="stamp no">Quên</div></div></div>
    <div class="foot" id="foot"></div>`;
  $('#undo').onclick = undo;
  drawFoot(c, mode);
  bindCard(c, mode);
}

function drawFoot(c, mode) {
  const s = study, foot = $('#foot');
  view.querySelector('.front').inert = s.shown;
  view.querySelector('.rear').inert = !s.shown;
  if (s.missed) {
    foot.innerHTML = '<button class="btn main big" id="next">Tiếp tục</button>';
    $('#next').onclick = () => fly(1);
  } else if (mode === 'swipe') {
    foot.innerHTML = `<div class="duo"><button class="btn no" data-g="1">${ICON.left}Quên</button><button class="btn yes" data-g="3">Nhớ${ICON.right}</button></div>`;
  } else if (!s.seen) {
    foot.innerHTML = '<button class="btn main big" id="show">Xem đáp án</button>';
    $('#show').onclick = flip;
  } else {
    const plan = schedule(c, dayNumber());
    foot.innerHTML = `<div class="rates">${[[1, 'Quên', 1], [2, 'Khó', 2], [3, 'Dễ', 3]].map(([g, t, k]) =>
      `<button class="rate" data-g="${g}" style="--k:var(--r${k})">${t}<small>${daysText(plan[g].days)}</small></button>`).join('')}</div>`;
  }
  foot.querySelectorAll('[data-g]').forEach(b => { b.onclick = () => choose(+b.dataset.g); });
}

function flip() {
  const s = study, c = current();
  s.shown = !s.shown;
  $('.flip').classList.toggle('on', s.shown);
  if (s.shown && !s.seen && settings.speak) sayCard(c, true);
  s.seen ||= s.shown;
  drawFoot(c, modeOf(c));
}

// Chọn Quên khi chưa xem đáp án thì lật thẻ cho xem trước, rồi mới qua thẻ khác.
function choose(g) {
  const s = study;
  if (s.missed) return fly(1);
  if (g === 1 && !s.seen) { s.missed = true; resetCard(); return flip(); }
  fly(g);
}
function resetCard() {
  const el = $('#card');
  el.classList.remove('drag');
  el.style.transform = '';
  el.style.removeProperty('--yes');
  el.style.removeProperty('--no');
}
function fly(g) {
  const s = study, el = $('#card');
  if (s.busy) return;
  el.classList.remove('drag');
  el.style.setProperty(g === 1 ? '--no' : '--yes', 1);
  el.style.transform = `translateX(${g === 1 ? -130 : 130}%) rotate(${g === 1 ? -14 : 14}deg)`;
  const wait = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 190;
  rate(g, wait);
}

function bindCard(c, mode) {
  const el = $('#card');
  let x0 = 0, dx = 0, t0 = 0, on = false, moved = false;
  el.onpointerdown = e => {
    if (e.button || e.target.closest('button') || mode !== 'swipe' || study.busy) return;
    on = true; moved = false; dx = 0; x0 = e.clientX; t0 = e.timeStamp;
  };
  el.onpointermove = e => {
    if (!on) return;
    dx = e.clientX - x0;
    if (!moved && Math.abs(dx) < 8) return;
    if (!moved) { moved = true; el.setPointerCapture(e.pointerId); el.classList.add('drag'); }
    el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
    el.style.setProperty('--yes', Math.min(1, Math.max(0, dx / 90)));
    el.style.setProperty('--no', Math.min(1, Math.max(0, -dx / 90)));
  };
  el.onpointerup = e => {
    if (!on) return;
    on = false;
    const fast = Math.abs(dx) > 40 && Math.abs(dx) / (e.timeStamp - t0) > 0.5;
    if (moved && (Math.abs(dx) > 90 || fast)) choose(dx > 0 ? 3 : 1);
    else if (moved) resetCard();
  };
  el.onpointercancel = () => { on = false; moved = false; resetCard(); };
  el.onclick = e => {
    if (e.target.closest('[data-say]')) return sayCard(c);
    if (moved) { moved = false; return; }
    if (!study.busy) flip();
  };
}

/* Gõ từ */
function drawType(c) {
  const s = study, side = typeSide(c), done = s.checked, sub = subjectOf(c.lang);
  const ask = side === 'front' ? `${meanHtml(c, true)}${c.pos ? `<div class="pos">${esc(c.pos)}</div>` : ''}` : wordHtml(c);
  const letters = side === 'front' ? specialLetters(poolOf(c.lang), sub.name) : [];
  const verdict = { right: 'Đúng rồi', near: 'Đúng rồi, chú ý dấu', article: 'Sai mạo từ', wrong: 'Chưa đúng', skip: 'Học lại từ này nhé' };
  view.innerHTML = `${studyTop()}
    <form id="type" class="typing" style="${colorOf(c.lang)}" autocomplete="off">
      <div class="ask">${ask}</div>
      ${done ? `<div class="result ${done.good ? 'good' : 'bad'}"><h2>${verdict[done.kind]}</h2>
          ${done.typed && done.kind !== 'right' ? `<p>Bạn gõ: <s>${esc(done.typed)}</s></p>` : ''}
          ${side === 'front' ? `${wordHtml(c)}${c.ipa ? `<div class="ipa">${esc(c.ipa)}</div>` : ''}${sayButton(c)}` : meanHtml(c)}
          ${extraHtml(c)}</div>`
      : `<label class="small" for="answer">${side === 'front' ? `Gõ từ (${esc(sub.name)})` : 'Gõ câu trả lời'}</label>
        <input type="text" id="answer" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
        ${letters.length ? `<div class="letters">${letters.map(l => `<button type="button" data-l="${l}">${l}</button>`).join('')}</div>` : ''}`}
    </form>
    <div class="foot">${done
      ? `<button class="btn main big" id="next">Tiếp tục</button><button class="btn text" id="flipVerdict">${done.good ? 'Tính là quên' : 'Thật ra tôi nhớ, tính là đúng'}</button>`
      : '<div class="duo"><button class="btn" id="skip">Không nhớ</button><button class="btn main" form="type">Kiểm tra</button></div>'}</div>`;
  $('#undo').onclick = undo;
  view.querySelectorAll('[data-say]').forEach(b => { b.onclick = () => sayCard(c); });
  if (done) {
    $('#type').onsubmit = e => e.preventDefault();
    $('#next').onclick = () => rate(done.good ? 3 : 1);
    $('#flipVerdict').onclick = () => rate(done.good ? 1 : 3);
    $('#next').focus({ preventScroll: true });
    return;
  }
  const input = $('#answer');
  const finish = (kind, typed) => {
    s.checked = { kind, typed, good: kind === 'right' || kind === 'near' };
    drawType(c);
    if (settings.speak) sayCard(c, true);
  };
  $('#type').onsubmit = e => {
    e.preventDefault();
    const typed = input.value.trim();
    if (typed) finish(checkAnswer(typed, c, side, sub.name), typed);
  };
  $('#skip').onclick = () => finish('skip', '');
  view.querySelectorAll('[data-l]').forEach(b => {
    b.onpointerdown = e => e.preventDefault(); // giữ bàn phím không bị ẩn
    b.onclick = () => { input.setRangeText(b.dataset.l, input.selectionStart, input.selectionEnd, 'end'); input.focus(); };
  });
  input.focus({ preventScroll: true });
}

function drawEnd() {
  const s = study, sub = subjectOf(s.lang), r = roundFor(sub, s.cfg), n = r.list.length, total = s.good + s.bad;
  const next = nextDay(sub);
  const score = total ? `<div class="score"><div class="yes"><b>${s.good}</b>Nhớ</div><div class="no"><b>${s.bad}</b>Quên</div></div>` : '';
  const why = r.forgotten.length ? `${r.forgotten.length} thẻ quên${r.tests.length ? `, xen ${r.tests.length} thẻ đã nhớ để kiểm tra lại` : ''}.` : '';
  view.innerHTML = `${studyTop()}<div class="done" style="${colorOf(s.lang)}">
    <h1>${n && total ? `Xong lượt ${s.round}` : 'Xong rồi!'}</h1>${score}
    <p class="muted">${n && total ? `Lượt ${s.round + 1}: ${why}` : `Không còn thẻ nào cần học${s.cfg.by === 'topic' ? ' trong bài này' : ' hôm nay'}.${isFinite(next) ? ` Lần học tiếp theo: ${whenText(next)}.` : ''}`}</p>
    ${n && total ? `<button class="btn main big" id="more">Học lượt ${s.round + 1}, ${n} thẻ</button><a class="btn text" href="#/">Nghỉ, học sau</a>` : '<a class="btn main big" href="#/">Về trang chính</a>'}</div>`;
  $('#undo').onclick = undo;
  $('#more')?.addEventListener('click', () => { s.round++; beginRound(r.list); });
}

async function rate(g, wait = 0) {
  const s = study;
  if (s.busy) return;
  s.busy = true;
  try {
    const id = s.queue[0], old = cards.get(id), today = dayNumber();
    const { queue, done, good, bad } = s, step = { old, log, state: { queue, done, good, bad } };
    const newLog = old.reps ? log : { [today]: { ...log[today], [s.lang]: (log[today]?.[s.lang] || 0) + 1 } };
    await Promise.all([commit({ put: [answerCard(old, g, today)], kv: { log: newLog } }), new Promise(ok => setTimeout(ok, wait))]);
    log = newLog;
    s.undo.push(step);
    Object.assign(s, { queue: queue.slice(1), done: done + 1, good: good + (g > 1), bad: bad + (g === 1), shown: false, seen: false, missed: false, checked: null });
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
    Object.assign(s, u.state, { shown: false, seen: false, missed: false, checked: null });
  } finally { s.busy = false; }
  if (study === s) drawStudy();
}

// Phím tắt trên máy tính: phím cách để lật, mũi tên trái/phải để lướt, 1-3 để chấm.
document.addEventListener('keydown', e => {
  const c = current();
  if (!c || study.busy || e.ctrlKey || e.metaKey || e.altKey || modeOf(c) === 'type') return;
  const mode = modeOf(c);
  if (e.key === ' ') { e.preventDefault(); flip(); }
  else if (mode === 'swipe' && e.key === 'ArrowRight') choose(3);
  else if (mode === 'swipe' && e.key === 'ArrowLeft') choose(1);
  else if (mode === 'tick' && study.seen && /^[1-3]$/.test(e.key)) choose(+e.key);
});

/* ---------- Thêm thẻ ---------- */
const existingKeys = () => new Set([...cards.values()].map(c => cardKey(subjectOf(c.lang).name, c.front)));
// Phần thẻ mới khác thẻ cũ: chỗ còn trống được điền. Nạp lại cùng bài thì chỗ đã sửa trong file cũng được cập nhật.
// Ô để trống trong file không xóa gì của thẻ cũ. Ví dụ và bản dịch luôn đi cùng nhau.
function missingParts(old, c) {
  const add = {}, same = old.topic === c.topic; // nạp lại đúng bài đó thì mới được sửa chỗ đã có
  const take = f => c[f] && c[f] !== old[f] && (same || !old[f]);
  if (take('ex')) Object.assign(add, { ex: c.ex, exVi: c.exVi });
  for (const f of ['meaning', 'ipa', 'pos', 'note']) if (take(f)) add[f] = c[f];
  if (!old.audio && c.src && old.src !== c.src) add.src = c.src;
  return Object.keys(add).length ? add : null;
}
// Hai nghĩa có chung ít nhất một chữ có nghĩa thì coi là cùng một từ (bàn / cái bàn). Đèn và hòn đảo thì khác.
const STOP = new Set(["cai","con","su","nguoi","cua","va","nhung","cac","la","mot","dang","hoac","noi"]);
const meaningWords = m => new Set(plain(m).split(/[^\p{L}\d]+/u).filter(w => w && !STOP.has(w)));
const sameCard = (a, b) => {
  if (a.topic === b.topic) return true;
  const x = meaningWords(a.meaning), y = meaningWords(b.meaning);
  return !x.size || !y.size || [...x].some(w => y.has(w));
};
function markDups(list) {
  const mine = new Map(), seen = [];
  for (const c of cards.values()) {
    const k = cardKey(subjectOf(c.lang).name, c.front);
    mine.set(k, [...mine.get(k) || [], c]);
  }
  for (const c of list) {
    const k = cardKey(c.subject, c.front), old = (mine.get(k) || []).find(o => sameCard(o, c));
    const twin = seen.some(o => o.k === k && sameCard(o, c)), dup = !!old || twin;
    const fill = old && !twin && missingParts(old, c) ? old.id : '';
    if (c.dup !== dup || c.fill !== fill) { c.dup = dup; c.fill = fill; c.on = !dup || !!fill; }
    seen.push({ k, topic: c.topic, meaning: c.meaning });
  }
}

async function addCards(all) {
  const list = all.filter(c => !c.fill);
  const now = Date.now(), subs = [...subjects], audio = {};
  const put = list.map((c, i) => {
    const { on, dup, fill, unsure, subject, snd, ...rest } = c, id = crypto.randomUUID();
    if (snd) audio[id] = snd;
    return { ...rest, audio: !!snd, lang: findOrAdd(subs, subject), id, created: now + i, mod: now, reps: 0, lapses: 0 };
  });
  for (const c of all) {
    const old = c.fill && cards.get(c.fill);
    if (old) put.push({ ...old, ...missingParts(old, c), mod: now });
  }
  await commit({ put, audio, kv: { subjects: subs } });
  subjects = subs;
  navigator.storage?.persist?.(); // xin trình duyệt không tự xóa dữ liệu
}

function readPasted(text) {
  const { cards: found, bad } = parseCards(text);
  if (!found.length) {
    return toast(text.trim() ? 'Không thấy thẻ nào. Hãy chép nguyên khối kết quả của Claude.'
      : 'Chưa có gì để dán. Hãy chép kết quả của Claude trước.');
  }
  markDups(found);
  draft = { cards: found, bad };
  add();
  scrollTo(0, 0);
}

function add() {
  if (draft) return preview();
  view.innerHTML = `<div class="top"><h1>Thêm thẻ</h1></div>
    <section class="panel"><h2>1. Gửi ảnh cho Claude</h2>
      <p class="muted">Gửi ảnh trong Project đã cài lời nhắc, rồi sao chép khối kết quả. Nên ghi kèm tên bộ và tên bài, ví dụ: Tiếng Đức, Bài 3.</p>
      <a class="btn" href="https://claude.ai/projects" target="_blank" rel="noopener">Mở Claude</a></section>
    <section class="panel"><h2>2. Dán kết quả</h2>
      <p class="muted">Bạn sẽ được xem lại trước khi lưu.</p>
      <button class="btn main" id="paste">Dán kết quả</button>
      <textarea id="text" rows="3" style="margin-top:.65rem" aria-label="Kết quả của Claude" placeholder="Hoặc nhấn giữ vào đây để dán"></textarea>
      <button class="btn" id="openFile" style="margin-top:.65rem">Mở file bài (.txt)</button><input type="file" id="deckFile" accept=".txt,text/plain" hidden></section>
    <button class="btn" id="manual" style="margin-bottom:.9rem">Tự viết một thẻ</button>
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
  // File chỉ được đọc ngay trong máy, không gửi đi đâu.
  $('#openFile').onclick = () => $('#deckFile').click();
  $('#deckFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5e6) return toast('File quá lớn. Hãy chia thành nhiều bài nhỏ hơn.');
    readPasted(await file.text());
  };
  $('#manual').onclick = () => {
    const last = [...cards.values()].reduce((m, c) => !m || c.created > m.created ? c : m, null);
    const blank = { front: '', ipa: '', pos: '', meaning: '', ex: '', exVi: '', note: '',
      subject: last ? subjectOf(last.lang).name : '', topic: last?.topic || '' };
    openEditor(blank, async v => {
      if (existingKeys().has(cardKey(v.subject, v.front))) return toast('Thẻ này đã có trong bộ.');
      await addCards([v]);
      toast('Đã thêm thẻ');
    }, null, 'Thẻ mới');
  };
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(PROMPT); toast('Đã sao chép lời nhắc'); }
    catch { toast('Không sao chép được. Hãy mở "Xem lời nhắc" và chép tay.'); }
  };
}

// Nhãn cho thẻ cũ sẽ được sửa: chỉ điền chỗ trống, hay đổi nội dung đã có.
function fillTag(old, c) {
  const add = missingParts(old, c) || {};
  if (Object.keys(add).some(f => old[f] && f !== 'exVi')) return 'Cập nhật thẻ cũ';
  return add.ex ? 'Bổ sung ví dụ' : 'Bổ sung thẻ cũ';
}

function preview() {
  const dup = draft.cards.filter(c => c.dup && !c.fill).length;
  const unsure = draft.cards.filter(c => c.unsure && c.on).length;
  const fills = draft.cards.filter(c => c.fill && c.on).length;
  const groups = new Map();
  draft.cards.forEach((c, i) => {
    const k = c.subject + '|' + c.topic;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  const row = i => {
    const c = draft.cards[i];
    const tag = c.fill ? `<span class="tag new">${fillTag(cards.get(c.fill), c)}</span>` : c.dup ? '<span class="tag">Đã có</span>' : c.unsure ? '<span class="tag">Cần xem lại</span>' : '';
    return `<div class="item ${c.on ? '' : 'off'}"><input type="checkbox" data-i="${i}" ${c.on ? 'checked' : ''} aria-label="Lưu ${esc(c.front)}">
      <button data-edit="${i}"><b>${esc(c.front)}</b><span>${esc(c.meaning)}</span>${c.fill && missingParts(cards.get(c.fill), c)?.ex ? `<span class="small">${esc(c.ex)}</span>` : ''}${tag}</button></div>`;
  };
  view.innerHTML = `<div class="top"><h1>Xem lại ${draft.cards.length} thẻ</h1></div>
    <p class="muted">Chạm vào thẻ để sửa, bỏ dấu chọn nếu không muốn lưu.${dup ? ` ${dup} thẻ đã có sẵn nên được bỏ qua.` : ''}</p>
    ${fills ? `<div class="note">${fills} thẻ cũ sẽ được bổ sung hoặc cập nhật (nhãn xanh). Tiến độ học của các thẻ này vẫn giữ nguyên.</div>` : ''}
    ${unsure ? `<div class="note">Claude đọc chưa chắc ${unsure} thẻ. Hãy so lại với ảnh.</div>` : ''}
    ${draft.bad.length ? `<details class="note"><summary>${draft.bad.length} dòng không đọc được</summary>${draft.bad.map(b => `<div class="small">${esc(b)}</div>`).join('')}</details>` : ''}
    ${subjectList()}${[...groups.values()].map((ids, g) => `<section class="panel"><h2>${esc(draft.cards[ids[0]].topic)}</h2>
      <label class="field"><span class="small">Bộ thẻ</span>${subjectInput(draft.cards[ids[0]].subject, `data-group="${g}"`)}</label>${ids.map(row).join('')}</section>`).join('')}
    <div class="sticky"><button class="btn" id="cancel">Hủy</button><button class="btn main" id="save"></button></div>`;
  const count = () => {
    const n = draft.cards.filter(c => c.on).length;
    $('#save').textContent = `Lưu ${n} thẻ`;
    $('#save').disabled = !n;
  };
  count();
  view.querySelectorAll('[data-group]').forEach(x => {
    x.onchange = () => {
      [...groups.values()][x.dataset.group].forEach(i => { draft.cards[i].subject = x.value.trim() || 'Chưa phân loại'; });
      markDups(draft.cards);
      const y = scrollY;
      preview();
      scrollTo(0, y);
    };
  });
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
        draft.cards[i] = { ...draft.cards[i], ...v, unsure: false };
        markDups(draft.cards);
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
    const filled = list.filter(c => c.fill).length, fresh = list.length - filled;
    toast([fresh && `Đã lưu ${fresh} thẻ`, filled && `cập nhật ${filled} thẻ cũ`].filter(Boolean).join(', ').replace(/^c/, 'Đã c'));
    // Thẻ ngoại ngữ còn thiếu ví dụ hoặc âm thanh thì hỏi bổ sung luôn.
    const need = used().find(s => list.some(c => plain(c.subject) === plain(s.name)) && lacking(s).any);
    location.hash = need ? `#/fill/${need.id}` : '#/';
  };
}

/* ---------- Bổ sung ví dụ và âm thanh (chỉ cho ngoại ngữ) ---------- */
function lacking(s) {
  const pool = s.voice ? poolOf(s.id).sort((a, b) => b.created - a.created) : [];
  const words = pool.filter(c => typeSide(c) === 'front' && !/\?$/.test(c.front.trim()));
  const sound = words.filter(c => !c.audio), ex = words.filter(c => !c.ex && c.pos !== 'cụm từ');
  pool.length = words.length;
  return { total: pool.length, sound, ex, any: sound.length + ex.length > 0 };
}
let searching = null; // { id, done, total } khi đang tìm âm thanh

function fillView(id) {
  const s = subjectOf(id), need = lacking(s), busy = searching?.id === id;
  const rows = list => `<details><summary>Xem ${list.length} thẻ còn thiếu</summary>${list.map(c => `<div class="item"><button data-id="${c.id}"><b>${esc(c.front)}</b><span>${esc(c.meaning)}</span></button></div>`).join('')}</details>`;
  view.innerHTML = `<div class="top left-top"><a class="icon" href="#/" aria-label="Quay lại">${ICON.back}</a><h1>Bổ sung cho ${esc(s.name)}</h1></div>
    <section class="panel stack"><div><h2>Âm thanh</h2><p class="muted" id="sndInfo" style="margin:0"></p></div>
      ${need.sound.length ? `${canLookup(s.voice) ? '<button class="btn main" id="find"></button>' : ''}
        <p class="muted small" style="margin:0">Có sẵn file hoặc link? Mở danh sách dưới đây, chạm vào từng thẻ để thêm hoặc tự ghi âm.</p>${rows(need.sound)}` : ''}</section>
    <section class="panel stack"><div><h2>Ví dụ</h2><p class="muted" style="margin:0">${need.ex.length ? `${need.ex.length} từ chưa có câu ví dụ.` : 'Từ nào cũng đã có ví dụ.'}</p></div>
      ${need.ex.length ? `<button class="btn main" id="ask">Nhờ Claude tìm ví dụ</button>
        <p class="muted small" style="margin:0">Nút này sao chép danh sách từ. Dán vào Claude, rồi chép kết quả về mục Thêm thẻ. Nếu bạn có nguồn riêng, gửi kèm link hoặc phụ đề.</p>${rows(need.ex)}` : ''}</section>
    <a class="btn" href="#/">${need.any ? 'Để sau' : 'Xong'}</a>`;
  const info = () => {
    const have = need.total - lacking(s).sound.length;
    $('#sndInfo').textContent = `${have}/${need.total} thẻ có âm thanh riêng.${have < need.total ? ' Thẻ còn lại dùng giọng của máy nếu có.' : ''}`;
    const b = $('#find');
    if (b) { b.disabled = !!searching; b.textContent = searching?.id === id ? `Đang tìm ${searching.done}/${searching.total}` : 'Tìm giúp tôi trên mạng'; }
  };
  info();
  $('#find')?.addEventListener('click', async () => {
    const list = need.sound, job = searching = { id, done: 0, total: list.length };
    const here = () => location.hash === `#/fill/${id}`;
    let got = 0, msg;
    info();
    try {
      await findSounds(list, s.voice, {
        alive: () => searching === job && here(),
        onStep: n => { job.done = n; if (here()) info(); },
        onFound: async (c, blob, heard) => {
          const now = cards.get(c.id);
          if (!now || now.audio) return;
          await commit({ put: [{ ...now, audio: true, heard, mod: Date.now() }], audio: { [c.id]: blob } });
          got++;
        },
      });
      msg = got === list.length ? `Đã thêm âm thanh cho cả ${got} thẻ` : `Tìm được ${got}/${list.length}. Thẻ còn thiếu bạn có thể tự thêm.`;
    } catch (err) {
      console.warn(err);
      msg = got ? `Mất kết nối, mới thêm được ${got} thẻ.` : 'Không kết nối được. Hãy kiểm tra mạng rồi thử lại.';
    }
    searching = null;
    if (here()) { toast(msg); fillView(id); }
  });
  $('#ask')?.addEventListener('click', async () => {
    const some = need.ex.slice(0, 40), cell = x => (x || '-').replace(/\|/g, '/').replace(/\n/g, '<br>');
    const groups = topicsOf(some).map(t => `# ${s.name} | ${t}\n` + some.filter(c => c.topic === t)
      .map(c => [c.front, c.ipa, c.pos, c.meaning, '', '', c.note].map(cell).join(' | ')).join('\n')).join('\n');
    try { await navigator.clipboard.writeText(askExamples(groups)); } catch { return toast('Không sao chép được. Hãy thử lại.'); }
    toast(need.ex.length > 40 ? 'Đã chép 40 từ đầu. Dán vào Claude nhé.' : 'Đã chép. Dán vào Claude nhé.');
  });
  view.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => editCard(b.dataset.id, () => fillView(id)); });
  if (busy) info();
}

/* ---------- Bộ thẻ ---------- */
// Trang đầu chỉ hiện các bộ; chạm vào một bộ mới thấy các bài bên trong.
const countText = pool => `${pool.length} thẻ · ${topicsOf(pool).length} bài`;
function deckView(id = deck.lang) {
  if (!used().some(s => s.id === id)) id = 'all';
  if (id !== deck.lang) deck.q = '';
  deck.lang = id;
  const s = id === 'all' ? null : subjectOf(id);
  view.innerHTML = (s ? `<div class="top left-top"><a class="icon" href="#/deck" aria-label="Quay lại">${ICON.back}</a><div><h1>${esc(s.name)}</h1><span class="muted">${countText(poolOf(id))}</span></div></div>`
    : `<div class="top"><h1>Bộ thẻ</h1><span class="muted">${cards.size} thẻ</span></div>`)
    + `<input type="search" id="q" placeholder="${s ? 'Tìm trong bộ này' : 'Tìm trong mọi thẻ'}" aria-label="Tìm thẻ" value="${esc(deck.q)}">
    <div id="list"></div>`;
  $('#q').oninput = e => { deck.q = e.target.value; drawList(); };
  drawList();
}

function drawList() {
  const q = plain(deck.q.trim()), groups = new Map();
  learnOrder([...cards.values()]).forEach(c => {
    if (deck.lang !== 'all' && c.lang !== deck.lang) return;
    if (q && !plain(`${c.front} ${c.meaning} ${c.topic} ${subjectOf(c.lang).name}`).includes(q)) return;
    const k = c.lang + '|' + c.topic;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  });
  const list = $('#list');
  if (deck.lang === 'all' && !q) {
    list.innerHTML = used().map(s => `<a class="tile subj" href="#/deck/${s.id}" style="${colorOf(s.id)}">
      <div><h2>${esc(s.name)}</h2><p>${countText(poolOf(s.id))}</p></div>${ICON.right}</a>`).join('')
      || `<p class="muted" style="text-align:center;padding:2rem 0">Chưa có thẻ nào. Vào "Thêm thẻ" để bắt đầu.</p>`;
    return;
  }
  const one = deck.lang === 'all' ? '' : '<button class="btn" id="editSub">Sửa bộ này</button>';
  list.innerHTML = ([...groups].map(([k, cs]) => `<details class="panel topic" style="--c:var(--s${subjects.findIndex(s => s.id === cs[0].lang) % 6})" data-k="${esc(k)}" ${q || deck.open.has(k) ? 'open' : ''}>
    <summary>${esc(cs[0].topic)} <i>${cs.length}</i>${deck.lang === 'all' ? `<small>${esc(subjectOf(cs[0].lang).name)}</small>` : ''}</summary>
    ${cs.map(c => `<div class="item"><button data-id="${c.id}"><b class="${article(c)}">${esc(c.front)}</b><span>${esc(c.meaning)}</span></button></div>`).join('')}</details>`).join('')
    || `<p class="muted" style="text-align:center;padding:2rem 0">${cards.size ? 'Không tìm thấy thẻ nào.' : 'Chưa có thẻ nào. Vào "Thêm thẻ" để bắt đầu.'}</p>`) + one;
  $('#editSub')?.addEventListener('click', () => openSubject(subjectOf(deck.lang)));
  list.querySelectorAll('details').forEach(d => {
    d.ontoggle = () => { if (!deck.q.trim()) deck.open[d.open ? 'add' : 'delete'](d.dataset.k); };
  });
  list.querySelectorAll('[data-id]').forEach(b => {
    b.onclick = () => editCard(b.dataset.id, deckView);
  });
}

function editCard(id, redraw) {
  const c = cards.get(id);
  const refresh = msg => { const y = scrollY; toast(msg); redraw(); scrollTo(0, y); };
  openEditor({ ...c, subject: subjectOf(c.lang).name },
        async ({ subject, snd, ...v }) => {
          const subs = [...subjects], lang = findOrAdd(subs, subject);
          const audio = snd === undefined ? {} : { [c.id]: snd };
          await commit({ put: [{ ...c, ...v, lang, audio: snd === undefined ? !!c.audio : !!snd, heard: snd === undefined ? c.heard || '' : '', mod: Date.now() }], audio, kv: { subjects: subs } });
          subjects = subs;
          refresh('Đã lưu');
        },
        async () => { await commit({ del: [c.id] }); refresh('Đã xóa thẻ'); });
}

function openSubject(s) {
  const mine = [...cards.values()].filter(c => c.lang === s.id);
  editor.innerHTML = `<form method="dialog"><div class="top"><h1>Sửa bộ thẻ</h1><button type="button" class="icon" id="x" aria-label="Đóng">${ICON.close}</button></div>
    <label class="field"><span>Tên bộ</span><input type="text" name="name" value="${esc(s.name)}" autocomplete="off"></label>
    <label class="field"><span>Giọng đọc của máy</span><select name="voice"><option value="">Không đọc</option>${VOICES.map(([v, t]) => `<option value="${v}" ${s.voice === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <button type="button" class="btn" id="try" style="margin-bottom:.9rem">Nghe thử</button>
    <div class="pair"><button type="button" class="btn danger" id="del">Xóa bộ</button><button class="btn main">Lưu</button></div></form>`;
  $('#x').onclick = () => editor.close();
  $('#try').onclick = () => {
    const v = $('[name=voice]', editor).value;
    if (!v) return alert('Hãy chọn một giọng đọc trước.');
    if (!speak(mine[0]?.front || s.name, v)) alert('Máy chưa có giọng phù hợp. Xem hướng dẫn trong Cài đặt, hoặc ghi âm cho từng thẻ.');
  };
  $('form', editor).onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    const name = v.name.normalize('NFC').trim();
    if (!name) return $('[name=name]', editor).focus();
    if (subjects.some(x => x.id !== s.id && x.name.toLowerCase() === name.toLowerCase())) return alert('Đã có bộ khác mang tên này.');
    const subs = subjects.map(x => x.id === s.id ? { ...x, name, voice: v.voice } : x);
    await commit({ kv: { subjects: subs } });
    subjects = subs;
    editor.close();
    toast('Đã lưu');
    deckView();
  };
  $('#del').onclick = async () => {
    if (!confirm(`Xóa bộ "${s.name}" cùng ${mine.length} thẻ bên trong? Không thể lấy lại.`)) return;
    const subs = subjects.filter(x => x.id !== s.id);
    await commit({ del: mine.map(c => c.id), kv: { subjects: subs } });
    subjects = subs;
    editor.close();
    toast('Đã xóa bộ thẻ');
    location.hash = '#/deck';
  };
  editor.showModal();
}

const soundField = () => `<div class="field"><span>Âm thanh của thẻ</span><div class="sound">
  <button type="button" class="btn" id="rec"></button><button type="button" class="btn" id="pick">Chọn file</button><button type="button" class="btn" id="link">Dán link</button>
  <button type="button" class="btn" id="hear">Nghe</button><button type="button" class="btn danger" id="drop">Xóa</button></div>
  <input type="file" id="sndFile" accept="audio/*" hidden></div>`;

function openEditor(c, onSave, onDelete, title = 'Sửa thẻ') {
  const f = (k, label, area) => `<label class="field"><span>${label}</span>${area
    ? `<textarea name="${k}" rows="2">${esc(c[k])}</textarea>`
    : `<input type="text" name="${k}" value="${esc(c[k])}" autocomplete="off" autocapitalize="off">`}</label>`;
  editor.innerHTML = `<form method="dialog"><div class="top"><h1>${title}</h1><button type="button" class="icon" id="x" aria-label="Đóng">${ICON.close}</button></div>
    ${f('front', 'Mặt trước', 1)}${f('meaning', 'Mặt sau', 1)}
    <label class="field"><span>Bộ thẻ</span>${subjectInput(c.subject, 'name="subject" placeholder="Chọn bộ có sẵn hoặc gõ tên mới"')}</label>${subjectList()}
    ${f('topic', 'Bài')}${soundField(c)}${f('note', 'Ghi chú', 1)}${f('ex', 'Ví dụ', 1)}${f('exVi', 'Dịch ví dụ', 1)}${f('ipa', 'Phát âm')}${f('pos', 'Phân loại')}
    <div class="${onDelete ? 'pair' : ''}">${onDelete ? '<button type="button" class="btn danger" id="del">Xóa thẻ</button>' : ''}<button class="btn main">Lưu</button></div></form>`;
  $('#x').onclick = () => editor.close();
  // snd: undefined là không đổi, null là xóa, Blob là bản ghi mới
  let snd = c.snd, rec = null;
  const has = () => snd === undefined ? !!c.audio : !!snd;
  const paint = () => {
    $('#rec').textContent = rec ? 'Dừng ghi' : has() ? 'Ghi lại' : 'Ghi âm';
    $('#rec').classList.toggle('on', !!rec);
    $('#hear').hidden = $('#drop').hidden = !has() || !!rec;
  };
  paint();
  $('#rec').onclick = async () => {
    if (rec) return rec.stop();
    try { rec = await record(); } catch { return alert('Không ghi âm được. Hãy cho phép dùng micro trong cài đặt trang của Chrome.'); }
    if (!editor.open) return rec.stop();
    paint();
    const blob = await rec.done;
    rec = null;
    if (blob.size) snd = blob;
    if ($('#rec')) paint();
  };
  $('#hear').onclick = async () => playBlob(snd || await getAudio(c.id)).catch(() => alert('Không phát được bản ghi này.'));
  $('#drop').onclick = () => { snd = null; paint(); };
  $('#link').onclick = async () => {
    const url = prompt('Dán link trực tiếp tới file âm thanh (.mp3, .ogg)');
    if (!url) return;
    const blob = await fetchSound(url.trim()).catch(() => null);
    if (!blob) return alert('Không tải được từ link này. Link YouTube hoặc trang web không dùng được, chỉ dùng link thẳng tới file âm thanh. Bạn có thể tải file về máy rồi bấm Chọn file.');
    snd = blob;
    if ($('#rec')) paint();
  };
  $('#pick').onclick = () => $('#sndFile').click();
  $('#sndFile').onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2e6) return alert('File quá lớn. Hãy chọn file dưới 2 MB.');
    snd = file;
    paint();
  };
  editor.onclose = () => { rec?.stop(); stopSound(); };
  $('form', editor).onsubmit = e => {
    e.preventDefault();
    if (rec) return alert('Hãy bấm Dừng ghi trước khi lưu.');
    const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.normalize('NFC').trim()]));
    if (!v.front || !v.meaning) return $(`[name=${v.front ? 'meaning' : 'front'}]`, editor).focus();
    if (snd !== undefined) v.snd = snd;
    v.topic ||= 'Chung';
    v.subject ||= 'Chưa phân loại';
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
      <label class="field"><span>Khi lướt thẻ, hỏi bằng</span><select id="dir">${opt('front', 'Mặt trước (từ, câu hỏi)')}${opt('back', 'Mặt sau (nghĩa, câu trả lời)')}</select></label>
      <label class="switch">Tự phát âm khi xem đáp án<input type="checkbox" id="speak" ${settings.speak ? 'checked' : ''}></label>
      <label class="switch">Chữ to hơn<input type="checkbox" id="big" ${settings.big ? 'checked' : ''}></label></section>
    <details class="panel"><summary>Không nghe thấy phát âm?</summary>
      <ol><li>Kiểm tra âm lượng phương tiện của điện thoại.</li>
      <li>Mở Cài đặt của Android, tìm "Chuyển văn bản thành giọng nói", rồi cài dữ liệu giọng nói cho tiếng Đức. Cài xong thì nghe được cả khi không có mạng.</li>
      <li>Âm thanh thật: mở Cách học của bộ thẻ, chọn "Bổ sung ví dụ, âm thanh". App tải từ Wikimedia Commons và Digital Pāḷi Dictionary (CC BY-NC-SA 4.0), chỉ gửi đi từ cần tìm. Tải xong nghe được khi không có mạng.</li>
      <li>Từ Pali chưa có âm thanh thì app mượn giọng Sinhala, Hindi hoặc Indonesia nếu máy có, nên chỉ gần đúng. Cài giọng Sinhala để nghe sát nhất.</li>
      <li>Muốn chuẩn, hãy ghi âm giọng thầy cô hoặc chọn file âm thanh: vào Bộ thẻ, chạm vào thẻ, tìm mục "Âm thanh của thẻ".</li></ol></details>
    <section class="panel stack"><div><h2>Sao lưu</h2><p class="muted" style="margin:0">Thẻ chỉ nằm trong máy này. Thỉnh thoảng hãy lưu một file ra Google Drive để phòng mất máy.
      ${lastBackup ? `<br>Lần gần nhất: ${new Date(lastBackup).toLocaleDateString('vi-VN')}.` : ''}</p></div>
      <button class="btn main" id="export" ${cards.size ? '' : 'disabled'}>Sao lưu ra file</button>
      <button class="btn" id="import">Khôi phục từ file</button><input type="file" id="file" accept=".json,application/json,text/plain" hidden></section>`;
  $('#dir').onchange = e => { settings.dir = e.target.value; saveSettings(); };
  $('#speak').onchange = e => { settings.speak = e.target.checked; saveSettings(); };
  $('#big').onchange = e => { settings.big = e.target.checked; applySettings(); saveSettings(); };
  $('#export').onclick = backup;
  $('#import').onclick = () => $('#file').click();
  $('#file').onchange = e => e.target.files[0] && restore(e.target.files[0]);
}

async function backup() {
  const d = new Date(), two = n => String(n).padStart(2, '0');
  const name = `flashcard-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const audio = {};
  for (const c of cards.values()) {
    const blob = c.audio && await getAudio(c.id);
    if (blob) audio[c.id] = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  }
  const data = JSON.stringify({ app: 'flashcard', version: 3, settings, log, subjects: used(), cards: [...cards.values()], audio });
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
  const ok = ['flashcard', 'the-nho'].includes(data?.app) && Array.isArray(data.cards)
    && data.cards.every(c => c && /^[\w-]+$/.test(c.id) && typeof c.lang === 'string'
      && typeof c.front === 'string' && typeof c.meaning === 'string' && typeof c.topic === 'string');
  if (!ok) return toast('File này không phải bản sao lưu của Flashcard.');
  // Bộ cùng tên thì gộp làm một, kể cả khi mã khác nhau giữa hai máy.
  const subs = [...subjects], idMap = {};
  for (const s of Array.isArray(data.subjects) ? data.subjects : LEGACY) {
    if (!data.cards.some(c => c.lang === s.id)) continue;
    idMap[s.id] = subs.some(x => x.id === s.id) ? s.id : findOrAdd(subs, String(s.name), VOICES.some(v => v[0] === s.voice) ? s.voice : data.version >= 3 ? '' : undefined);
  }
  data.cards.forEach(c => { c.lang = idMap[c.lang] || findOrAdd(subs, 'Chưa phân loại'); });
  // Gộp: thẻ nào mới hơn thì giữ, không xóa thẻ đang có.
  const put = data.cards.filter(c => !cards.has(c.id) || (cards.get(c.id).mod || 0) < (c.mod || 0));
  const audio = {};
  for (const c of put) {
    const url = data.audio?.[c.id];
    c.audio = typeof url === 'string' && /^data:(audio|video)\//.test(url);
    if (c.audio) audio[c.id] = await (await fetch(url)).blob();
  }
  const today = dayNumber(), theirs = data.log?.[today] || {}, ours = log[today] || {};
  const merged = { ...ours };
  for (const [id, n] of Object.entries(theirs)) {
    const to = idMap[id];
    if (to) merged[to] = Math.max(merged[to] || 0, +n || 0);
  }
  const newLog = { [today]: merged };
  const kv = { log: newLog, subjects: subs };
  if (!cards.size && data.settings) kv.settings = { ...settings, ...data.settings };
  await commit({ put, kv, audio });
  subjects = subs;
  log = newLog;
  if (kv.settings) { settings = kv.settings; applySettings(); }
  toast(`Đã khôi phục ${put.length} thẻ`);
  settingsView();
}

/* ---------- Điều hướng ---------- */
function route() {
  const [page = '', arg] = location.hash.replace(/^#\//, '').split('/');
  if (editor.open) editor.close();
  stopSound();
  study = null;
  const exists = used().some(s => s.id === arg), studying = page === 'study' && exists;
  document.body.classList.toggle('study', studying);
  const tab = { add: 'add', deck: 'deck' }[page] || 'home';
  document.querySelectorAll('#nav a').forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (studying) {
    $('#toast').classList.remove('on'); // không che nút chấm
    startStudy(arg);
  } else if (page === 'setup' && exists) setupView(arg);
  else if (page === 'fill' && exists) fillView(arg);
  else ({ add, deck: () => { deck.q = ''; deckView(arg || 'all'); }, settings: settingsView }[page] || home)();
  scrollTo(0, 0);
}

// Bản đầu tiên chỉ có hai bộ cố định này.
const LEGACY = [{ id: 'pi', name: 'Tiếng Pali', voice: 'pi' }, { id: 'de', name: 'Tiếng Đức', voice: 'de-DE' }];

async function main() {
  await openDb();
  (await allCards()).forEach(c => cards.set(c.id, c));
  settings = { ...settings, ...(await getKv('settings')) };
  subjects = (await getKv('subjects')) || LEGACY.filter(s => [...cards.values()].some(c => c.lang === s.id));
  if (!(await getKv('paliVoice'))) { // bản trước chưa có giọng cho Pali
    subjects = subjects.map(s => !s.voice && /tieng pali/.test(plain(s.name)) ? { ...s, voice: 'pi' } : s);
    await save({ kv: { subjects, paliVoice: true } });
  }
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
if ('serviceWorker' in navigator) {
  // Có bản mới thì tự mở lại, trừ khi đang học hoặc đang sửa dở.
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating && !study && !draft && !editor.open) location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(console.error);
}
