// Lịch ôn FSRS-5 (tham số mặc định, mục tiêu nhớ 90%). Đơn vị thời gian: ngày.
const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const MAX_DAYS = 365;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const d0 = g => W[4] - Math.exp(W[5] * (g - 1)) + 1;

export function nextDifficulty(d, g) {
  const moved = d - W[6] * (g - 3) * (10 - d) / 9;
  return clamp(W[7] * d0(4) + (1 - W[7]) * moved, 1, 10);
}

export function nextStability(s, d, days, g) {
  if (days <= 0) return Math.max(0.01, s * Math.exp(W[17] * (g - 3 + W[18])));
  const r = Math.pow(1 + (19 / 81) * days / s, -0.5);
  if (g === 1) {
    const f = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
    return clamp(f, 0.01, s / Math.exp(W[17] * W[18]));
  }
  const grow = Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1)
    * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1);
  return s * (1 + grow);
}

// Ngày học mới bắt đầu lúc 4 giờ sáng, để học khuya vẫn tính là hôm nay.
export function dayNumber(now = new Date()) {
  const t = new Date(now.getTime() - 4 * 3600e3);
  return Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5);
}

// Trả về kết quả cho cả 4 nút: 1 Quên, 2 Khó, 3 Nhớ, 4 Dễ.
export function schedule(card, today) {
  const out = {};
  for (const g of [1, 2, 3, 4]) {
    const isNew = !card.reps;
    const s = isNew ? W[g - 1] : nextStability(card.s, card.d, today - card.last, g);
    const d = isNew ? clamp(d0(g), 1, 10) : nextDifficulty(card.d, g);
    out[g] = { s, d, days: g === 1 ? 0 : clamp(Math.round(s), 1, MAX_DAYS) };
  }
  out[2].days = Math.min(out[2].days, out[3].days);
  out[3].days = Math.max(out[3].days, out[2].days + 1);
  out[4].days = Math.max(out[4].days, out[3].days + 1);
  return out;
}

export function applyRating(card, g, today) {
  const r = schedule(card, today)[g];
  return {
    ...card, s: r.s, d: r.d, last: today, due: today + r.days,
    reps: (card.reps || 0) + 1, lapses: (card.lapses || 0) + (g === 1 && card.reps ? 1 : 0), mod: Date.now(),
  };
}
