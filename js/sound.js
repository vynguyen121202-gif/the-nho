// Phát âm: ưu tiên bản ghi âm của thẻ, không có thì dùng giọng đọc của máy.
const CONS = ['kh', 'gh', 'ch', 'jh', 'ṭh', 'ḍh', 'th', 'dh', 'ph', 'bh',
  'k', 'g', 'ṅ', 'c', 'j', 'ñ', 'ṭ', 'ḍ', 'ṇ', 't', 'd', 'n', 'p', 'b', 'm', 'y', 'r', 'l', 'v', 's', 'h', 'ḷ'];
const VOWELS = ['a', 'ā', 'i', 'ī', 'u', 'ū', 'e', 'o'];
const hex = s => s.split(' ').map(x => x === '-' ? '' : String.fromCodePoint(parseInt(x, 16)));
const SINHALA = {
  cons: hex('D9B D9D DA1 DA3 DA8 DAA DAE DB0 DB5 DB7 D9A D9C D9E DA0 DA2 DA4 DA7 DA9 DAB DAD DAF DB1 DB4 DB6 DB8 DBA DBB DBD DC0 DC3 DC4 DC5'),
  alone: hex('D85 D86 D89 D8A D8B D8C D92 D95'), sign: hex('- DCF DD2 DD3 DD4 DD6 DDA DDD'), stop: '්', m: 'ං',
};
const DEVANAGARI = {
  cons: hex('916 918 91B 91D 920 922 925 927 92B 92D 915 917 919 91A 91C 91E 91F 921 923 924 926 928 92A 92C 92E 92F 930 932 935 938 939 933'),
  alone: hex('905 906 907 908 909 90A 90F 913'), sign: hex('- 93E 93F 940 941 942 947 94B'), stop: '्', m: 'ं',
};

// Chuyển Pali chữ Latin sang chữ Sinhala hoặc Devanagari để máy đọc đúng âm hơn.
export function paliScript(text, t) {
  const s = text.normalize('NFC').toLowerCase().replace(/ṁ/g, 'ṃ');
  let out = '', i = 0;
  while (i < s.length) {
    const c = CONS.findIndex(x => s.startsWith(x, i));
    if (c >= 0) {
      i += CONS[c].length;
      const v = VOWELS.indexOf(s[i]);
      out += t.cons[c] + (v >= 0 ? t.sign[v] : t.stop);
      if (v >= 0) i++;
      continue;
    }
    const v = VOWELS.indexOf(s[i]);
    out += v >= 0 ? t.alone[v] : s[i] === 'ṃ' ? t.m : /['’-]/.test(s[i]) ? '' : s[i];
    i++;
  }
  return out;
}
export const SCRIPTS = { SINHALA, DEVANAGARI };
const paliLatin = s => s.normalize('NFC').toLowerCase().replace(/[ṃṁṅ]/g, 'ng').replace(/v/g, 'w')
  .normalize('NFD').replace(/[̀-ͯ'’]/g, '');
// Chưa có giọng Pali thật, nên mượn giọng gần nhất có trong máy.
const PALI = [['si', s => paliScript(s, SINHALA)], ['hi', s => paliScript(s, DEVANAGARI)], ['id', paliLatin]];

const synth = window.speechSynthesis;
synth?.getVoices(); // gọi sớm để máy nạp danh sách giọng
function findVoice(code) {
  const all = (synth?.getVoices() || []).filter(v => v.lang.slice(0, 2).toLowerCase() === code.slice(0, 2));
  return all.find(v => v.localService) || all[0]; // ưu tiên giọng chạy offline
}

let player;
export function stopSound() {
  synth?.cancel();
  player?.pause();
}

// Trả về false nếu máy không có giọng phù hợp.
export function speak(text, code) {
  stopSound();
  if (!synth) return false;
  let voice = findVoice(code), lang = code;
  if (code === 'pi') {
    const hit = PALI.find(([l]) => findVoice(l));
    if (!hit) return false;
    voice = findVoice(hit[0]);
    lang = voice.lang;
    text = hit[1](text);
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = code === 'pi' ? 0.8 : 0.9;
  if (voice) u.voice = voice;
  synth.speak(u);
  return true;
}

export function playBlob(blob) {
  stopSound();
  const url = URL.createObjectURL(blob);
  player = new Audio(url);
  player.onended = () => URL.revokeObjectURL(url);
  return player.play();
}

// Ghi âm tối đa 15 giây. Trả về { stop, done }, done cho ra file âm thanh.
export async function record() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }), parts = [];
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise(ok => {
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      ok(new Blob(parts, { type: rec.mimeType || 'audio/webm' }));
    };
  });
  const stop = () => rec.state !== 'inactive' && rec.stop();
  rec.start();
  setTimeout(stop, 15000);
  return { stop, done };
}
