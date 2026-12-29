// Public titles and flavour lines for the album. Orders and rewards stay with
// the simulation, even for a guest who also appears on a delivery boat.
export const CAST = [
  { id: 'ut_vy_quan', name: 'Út Vy', color: '#18786e', light: '#9dd7ba',
    line: 'Bà coi, con hái được cả giỏ bông súng nè!' },
  { id: 'ba_tu', name: 'Bà Tư', color: '#89516b', light: '#e9b4b8',
    line: 'Cá lóc nướng rơm phải canh lửa cho đều, nghen Út.' },
  { id: 'guest_young_woman', table: 'T1', name: 'Lan', color: '#665693', light: '#ccc7f7',
    line: 'Vy ơi, bữa nào cho tui theo ra sông hái rau với!' },
  { id: 'guest_girl_mai', table: 'T2', name: 'Bé Mai', color: '#ac5344', light: '#ffcab1',
    line: 'Chị Vy ơi, cho em ngồi đây coi ghe chạy nghen!' },
  { id: 'guest_woman', name: 'Dì Sáu', color: '#ad514b', light: '#ffc6a6',
    line: 'Gói lá chuối giùm dì, đem xuống ghe vẫn còn thơm.' },
  { id: 'guest_man', table: 'T4', name: 'Chú Bảy', color: '#386983', light: '#abdbe4',
    line: 'Nghe mùi cá nướng từ ngoài vàm là chú biết tới quán rồi!' },
  { id: 'guest_elder', table: 'T3', name: 'Bà khách', color: '#527445', light: '#d6e7a9',
    line: 'Hồi bằng tuổi con, bà cũng hay chèo ghe đi chợ sớm.' },
];

export const POSES = ['Đứng', 'Chào', 'Đi bộ', 'Mừng'];

// Keep the camera and the canvas controls on opposite sides of the same layout.
export function albumLayout(w, h) {
  const wide = w >= 474 && w / h >= 1.14;
  const tight = h < 500;
  const pad = tight || w < 500 ? 11 : 22;
  const gap = Math.max(4, Math.min(14, .012*w));
  const size = Math.min(tight ? 47 : 76, Math.max(38, h*.098), (w-2*pad-gap*(CAST.length-1))/CAST.length);
  const row = size * CAST.length + gap*(CAST.length-1);
  const base = h - size - pad;
  const cardW = Math.min(wide ? Math.max(230, w*.386) : w-2*pad, 398);
  const quote = wide ? h > 410 : h > 685;
  const cardH = (quote ? 206 : 116) - (tight ? 14 : 0);
  const cardX = wide ? w*.705-cardW*.5 : (w-cardW)/2;
  const cardY = wide ? (base-cardH+27)/2 : base-cardH-20;
  const bottom = wide ? base-26 : cardY-18;
  const top = Math.min(h*.15, 65);
  return { wide, tight, pad, gap, size, row, base, cardW, cardH, cardX, cardY, quote,
    actorX: wide ? w*.307 : w*.5, actorY: (bottom+top)/2, space: bottom-top };
}
