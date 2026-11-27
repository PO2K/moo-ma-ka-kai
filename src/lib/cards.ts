/** Card ids are three digits: animal, colour, number — e.g. "203" = กา ฟ้า 3. */

export const ANIMALS = ['หมู', 'หมา', 'กา', 'ไก่'] as const;
export const COLORS = ['ฟ้า', 'ชมพู', 'เหลือง'] as const;
/** CSS class per colour index; the actual colours are tokens in app.css. */
export const COLOR_KEYS = ['blue', 'pink', 'yellow'] as const;

export function parseCard(id: string) {
  return { a: Number(id[0]), c: Number(id[1]), n: Number(id[2]) };
}

export function cardLabel(id: string): string {
  const { a, c, n } = parseCard(id);
  return `${ANIMALS[a]} ${COLORS[c]} ${n}`;
}

/** One animal picture on a card face. */
export interface Pip {
  /** Centre, as a fraction of the picture area's width and height. */
  x: number;
  y: number;
  /** Size, as a fraction of the picture area's width. */
  s: number;
}

/** Arrangements for 1 to 6 animals, laid out like the pips on a die. */
const PIPS: Record<number, Pip[]> = {
  1: [{ x: 0.5, y: 0.5, s: 0.92 }],
  2: [{ x: 0.3, y: 0.28, s: 0.56 }, { x: 0.7, y: 0.72, s: 0.56 }],
  3: [{ x: 0.5, y: 0.23, s: 0.48 }, { x: 0.26, y: 0.73, s: 0.48 }, { x: 0.74, y: 0.73, s: 0.48 }],
  4: [0.27, 0.73].flatMap((y) => [0.27, 0.73].map((x) => ({ x, y, s: 0.46 }))),
  5: [
    ...[0.22, 0.78].flatMap((y) => [0.22, 0.78].map((x) => ({ x, y, s: 0.4 }))),
    { x: 0.5, y: 0.5, s: 0.4 },
  ],
  6: [0.18, 0.5, 0.82].flatMap((y) => [0.27, 0.73].map((x) => ({ x, y, s: 0.36 }))),
};

/** Where to draw the animals on a card showing the number `n`: one picture per count. */
export function pips(n: number): Pip[] {
  return PIPS[n] ?? PIPS[1];
}
