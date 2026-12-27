export const INK = '#2B1740',
  PLUM = '#3D2459',
  BUTTER = '#FFC83D',
  RUG = '#17A398',
  MILK = '#F7FBFF';
export const SEATS = [
  { name: 'Red', hex: 0xe02a31, shape: 'triangle' },
  { name: 'Blue', hex: 0x1f69f0, shape: 'circle' },
  { name: 'Green', hex: 0x2dbe5b, shape: 'square' },
  { name: 'Yellow', hex: 0xffd11a, shape: 'star' },
  { name: 'Pink', hex: 0xff7ac6, shape: 'heart' },
  { name: 'Purple', hex: 0x8a3df2, shape: 'diamond' },
  { name: 'Orange', hex: 0xff8a1f, shape: 'plus' },
  { name: 'Cyan', hex: 0x35d6e8, shape: 'moon' },
] as const;
export const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');
/** Readable text colour on a seat colour. */
export const onColor = (seat: number) => ([0, 1, 5].includes(seat) ? '#fff' : INK);
export const BOT_NAMES = ['Pekka', 'Mimi', 'Taavi', 'Bella', 'Otso', 'Lulu', 'Rane', 'Siiri'];
export const FACES = 8;

/** Outline in a unit circle, y up. */
export function shapePoints(seat: number): [number, number][] {
  const kind = SEATS[seat % 8]!.shape,
    p: [number, number][] = [],
    T = Math.PI * 2;
  const poly = (n: number, off: number, r2 = 0) => {
    const m = r2 ? n * 2 : n;
    for (let i = 0; i < m; i++) {
      const a = off + (i / m) * T,
        r = r2 && i % 2 ? r2 : 1;
      p.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  };
  if (kind === 'triangle') poly(3, Math.PI / 2);
  else if (kind === 'circle') poly(28, 0);
  else if (kind === 'square') poly(4, Math.PI / 4);
  else if (kind === 'star') poly(5, Math.PI / 2, 0.48);
  else if (kind === 'diamond') p.push([0, 1], [0.68, 0], [0, -1], [-0.68, 0]);
  else if (kind === 'plus') {
    const a = 0.36;
    p.push([a, 1], [a, a], [1, a], [1, -a], [a, -a], [a, -1], [-a, -1], [-a, -a], [-1, -a], [-1, a], [-a, a], [-a, 1]);
  } else if (kind === 'heart')
    for (let i = 0; i < 36; i++) {
      const t = (i / 36) * T;
      p.push([
        (16 * Math.sin(t) ** 3) / 17,
        (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17,
      ]);
    }
  else {
    for (let i = 0; i <= 20; i++) {
      const a = 0.9 + (i / 20) * (T - 1.8);
      p.push([Math.cos(a), Math.sin(a)]);
    }
    for (let i = 1; i < 14; i++) {
      const a = -0.9 + (i / 14) * 1.8 + Math.PI;
      const k = Math.PI * 2 - a;
      p.push([0.95 + Math.cos(k) * 0.86, Math.sin(k) * 0.86]);
    }
  }
  return p;
}
export const shapeSvg = (seat: number, fill = 'currentColor') =>
  `<svg viewBox="-1.15 -1.15 2.3 2.3" aria-hidden="true"><polygon fill="${fill}" stroke="${fill}" stroke-width=".18" stroke-linejoin="round" points="${shapePoints(
    seat,
  )
    .map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`)
    .join(' ')}"/></svg>`;

export type Mood = 'happy' | 'focus' | 'ouch' | 'dizzy' | 'cheer';
/** Draws eyes and mouth on a transparent 256x160 area. `face` 0-7 picks the style. */
export function drawFace(c: CanvasRenderingContext2D, face: number, mood: Mood, blink = false) {
  const W = 256,
    H = 160;
  c.clearRect(0, 0, W, H);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const gap = [44, 52, 38, 48, 56, 42, 46, 50][face % 8]!,
    size = [25, 21, 29, 23, 19, 27, 25, 22][face % 8]!;
  const ex = [W / 2 - gap, W / 2 + gap],
    ey = 62;
  for (let i = 0; i < 2; i++) {
    const x = ex[i]!,
      s = face === 6 && i ? size * 0.7 : size;
    c.strokeStyle = INK;
    c.lineWidth = 9;
    if (mood === 'dizzy') {
      c.beginPath();
      for (let a = 0; a < 15; a += 0.3) c.lineTo(x + Math.cos(a) * a * 1.6, ey + Math.sin(a) * a * 1.6);
      c.stroke();
      continue;
    }
    if (mood === 'ouch') {
      const d = i ? -1 : 1;
      c.beginPath();
      c.moveTo(x - 15 * d, ey - 15);
      c.lineTo(x + 13 * d, ey);
      c.lineTo(x - 15 * d, ey + 15);
      c.stroke();
      continue;
    }
    if (mood === 'cheer' || blink) {
      c.beginPath();
      if (blink && mood !== 'cheer') {
        c.moveTo(x - 17, ey);
        c.lineTo(x + 17, ey);
      } else c.arc(x, ey + 9, 18, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
      continue;
    }
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(x, ey, s, s * 1.18, 0, 0, 7);
    c.fill();
    c.fillStyle = INK;
    c.beginPath();
    c.ellipse(x + (i ? -3 : 3), ey + 3, s * 0.56, s * 0.7, 0, 0, 7);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(x + 6, ey - 6, s * 0.2, 0, 7);
    c.fill();
    if (mood === 'focus' || face === 3) {
      const d = i ? 1 : -1;
      c.beginPath();
      c.moveTo(x - 20 * d, ey - s - 3);
      c.lineTo(x + 18 * d, ey - s - 15);
      c.stroke();
    }
    if (face === 5) {
      c.lineWidth = 6;
      c.beginPath();
      c.arc(x, ey, s + 9, 0, 7);
      c.stroke();
    }
    if (face === 1) {
      c.lineWidth = 6;
      for (const k of [-0.5, 0, 0.5]) {
        c.beginPath();
        c.moveTo(x + Math.sin(k) * s, ey - Math.cos(k) * s * 1.18);
        c.lineTo(x + Math.sin(k) * (s + 13), ey - Math.cos(k) * (s + 15));
        c.stroke();
      }
    }
  }
  const my = 118;
  c.strokeStyle = INK;
  c.fillStyle = INK;
  c.lineWidth = 8;
  c.beginPath();
  if (mood === 'ouch' || mood === 'dizzy') {
    c.ellipse(W / 2, my, 13, 16, 0, 0, 7);
    c.fill();
  } else if (mood === 'cheer' || face === 2 || face === 7) {
    c.arc(W / 2, my - 8, mood === 'cheer' ? 25 : 18, 0.1, Math.PI - 0.1);
    c.closePath();
    c.fill();
    if (face === 7) {
      c.fillStyle = '#fff';
      c.fillRect(W / 2 - 9, my - 7, 18, 9);
    }
  } else if (mood === 'focus') {
    c.moveTo(W / 2 - 17, my + 3);
    c.lineTo(W / 2 + 17, my - 1);
    c.stroke();
  } else if (face === 4) {
    c.moveTo(W / 2 - 16, my);
    c.quadraticCurveTo(W / 2 + 8, my + 17, W / 2 + 21, my - 8);
    c.stroke();
  } else {
    c.arc(W / 2, my - 13, 21, 0.45, Math.PI - 0.45);
    c.stroke();
  }
}
