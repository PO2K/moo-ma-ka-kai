import type { Rule } from "../shared/protocol";

/** A card split into its parts. Kind: 0 ส้ม, 1 กล้วย, 2 แครอท, 3 มะเขือ. Colour: 0 เขียว, 1 ม่วง, 2 ส้ม, 3 ขาว. Number: 1-5. */
interface Face { a: number; c: number; n: number }

const face = (id: string): Face => ({ a: Number(id[0]), c: Number(id[1]), n: Number(id[2]) });

/**
 * A rule plus the code that checks it, so the server can double-check the judge.
 * `ok(card, prev, before)`: may `card` go on top of `prev`? `before` is the whole pile
 * under it, oldest first (its last entry is `prev`), for rules that look further back.
 * A rule without `ok` still works; it just gets no automatic check.
 */
export interface CheckedRule extends Rule {
  ok?: (card: Face, prev: Face, before: Face[]) => boolean;
}

const SOM = 0, KLUAI = 1, CARROT = 2, MAKHUEA = 3;   // kinds
const GREEN = 0, PURPLE = 1, WHITE = 3;              // colours
const isFruit = (f: Face) => f.a === SOM || f.a === KLUAI;

/**
 * The rule deck. Every rule is about the cards only. Reword freely and add new rules at the end
 * (a room remembers its rules by position in this list),
 * but keep `t` and `ok` saying the same thing — the judge sees `t`, the checker runs `ok`.
 * Keep every rule winnable: no card should be permanently unplayable.
 */
export const RULES: CheckedRule[] = [
  { at: "card", t: "เลขต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.n !== p.n },
  { at: "card", t: "สีต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.c !== p.c },
  { at: "card", t: "ชนิดต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.a !== p.a },
  { at: "card", t: "ต้องสีเดียวกัน หรือชนิดเดียวกัน กับใบก่อนหน้า", ok: (x, p) => x.c === p.c || x.a === p.a },
  { at: "card", t: "ต้องเลขเดียวกัน หรือสีเดียวกัน กับใบก่อนหน้า", ok: (x, p) => x.n === p.n || x.c === p.c },
  { at: "card", t: "เลขคู่กับเลขคี่ต้องสลับกัน", ok: (x, p) => x.n % 2 !== p.n % 2 },
  { at: "card", t: "ผลไม้ (ส้ม กล้วย) กับผัก (แครอท มะเขือ) ต้องสลับกัน", ok: (x, p) => isFruit(x) !== isFruit(p) },
  { at: "card", t: "หลังการ์ดมะเขือ ต้องตามด้วยส้มเสมอ ใบอื่นลงได้อิสระ", ok: (x, p) => p.a !== MAKHUEA || x.a === SOM },
  { at: "card", t: "หลังการ์ดแครอท ห้ามลงกล้วย", ok: (x, p) => !(p.a === CARROT && x.a === KLUAI) },
  { at: "card", t: "เลขต้องห่างจากใบก่อนหน้าไม่เกิน 1", ok: (x, p) => Math.abs(x.n - p.n) <= 1 },
  { at: "card", t: "เลขต้องห่างจากใบก่อนหน้าอย่างน้อย 2", ok: (x, p) => Math.abs(x.n - p.n) >= 2 },
  { at: "card", t: "เลขต้องเรียงขึ้นทีละ 1 จาก 1 ถึง 5 แล้ววนกลับไป 1", ok: (x, p) => x.n === (p.n % 5) + 1 },
  { at: "card", t: "เลขต้องมากกว่าใบก่อนหน้า ถ้าใบก่อนหน้าเป็น 5 ลงเลขอะไรก็ได้", ok: (x, p) => p.n === 5 || x.n > p.n },
  { at: "card", t: "เลข 1 ลงได้เสมอ ใบอื่นต้องมากกว่าใบก่อนหน้า", ok: (x, p) => x.n === 1 || x.n > p.n },
  { at: "card", t: "ชนิดต้องเรียงตามลำดับ ส้ม กล้วย แครอท มะเขือ แล้ววนใหม่", ok: (x, p) => x.a === (p.a + 1) % 4 },
  { at: "card", t: "หลังการ์ดสีเขียว ต้องตามด้วยเลขคู่", ok: (x, p) => p.c !== GREEN || x.n % 2 === 0 },
  { at: "card", t: "เลขรวมกับใบก่อนหน้าต้องไม่เกิน 6", ok: (x, p) => x.n + p.n <= 6 },
  {
    at: "card", t: "สีเดียวกันลงติดกันได้ไม่เกิน 2 ใบ",
    ok: (x, p, before) => !(x.c === p.c && before.length >= 2 && before[before.length - 2].c === x.c),
  },
  { at: "card", t: "หลังการ์ดสีม่วง ห้ามลงสีม่วงซ้ำ", ok: (x, p) => !(p.c === PURPLE && x.c === PURPLE) },
  {
    at: "card", t: "ถ้าใบก่อนหน้าเป็นเลขคี่ต้องเปลี่ยนสี ถ้าเป็นเลขคู่ต้องเปลี่ยนชนิด",
    ok: (x, p) => (p.n % 2 === 1 ? x.c !== p.c : x.a !== p.a),
  },
  // ----- One thing to compare with the card before -----
  { at: "card", t: "สีต้องเรียงตามลำดับ เขียว ม่วง ส้ม ขาว แล้ววนใหม่", ok: (x, p) => x.c === (p.c + 1) % 4 },
  { at: "card", t: "เลขสูง (4-5) กับเลขต่ำ (1-3) ต้องสลับกัน", ok: (x, p) => (x.n >= 4) !== (p.n >= 4) },
  { at: "card", t: "เลขต้องน้อยกว่าใบก่อนหน้า ถ้าใบก่อนหน้าเป็น 1 ลงเลขอะไรก็ได้", ok: (x, p) => p.n === 1 || x.n < p.n },
  { at: "card", t: "เลขห้ามติดกับใบก่อนหน้า (ห้ามห่างกัน 1 พอดี)", ok: (x, p) => Math.abs(x.n - p.n) !== 1 },
  { at: "card", t: "เลขรวมกับใบก่อนหน้าต้องได้อย่างน้อย 5", ok: (x, p) => x.n + p.n >= 5 },
  { at: "card", t: "เลขต้องห่างจากใบก่อนหน้า 1 หรือ 2 พอดี", ok: (x, p) => [1, 2].includes(Math.abs(x.n - p.n)) },
  {
    at: "card", t: "เลขต้องเป็นเลขติดกันกับใบก่อนหน้า โดย 5 กับ 1 นับว่าติดกัน",
    ok: (x, p) => [1, 4].includes((x.n - p.n + 5) % 5),
  },
  { at: "card", t: "เลข 5 ลงได้เสมอ ใบอื่นต้องน้อยกว่าใบก่อนหน้า", ok: (x, p) => x.n === 5 || x.n < p.n },

  // ----- Several things to compare with the card before -----
  {
    at: "card", t: "ต้องเหมือนใบก่อนหน้าอย่างน้อย 1 อย่าง (เลข สี หรือชนิด)",
    ok: (x, p) => x.n === p.n || x.c === p.c || x.a === p.a,
  },
  {
    at: "card", t: "ต้องไม่เหมือนใบก่อนหน้าเลยสักอย่าง (เลข สี และชนิดต้องต่างหมด)",
    ok: (x, p) => x.n !== p.n && x.c !== p.c && x.a !== p.a,
  },
  {
    at: "card", t: "ต้องเปลี่ยนอย่างน้อย 2 อย่างจากใบก่อนหน้า (เลข สี ชนิด)",
    ok: (x, p) => Number(x.n !== p.n) + Number(x.c !== p.c) + Number(x.a !== p.a) >= 2,
  },
  {
    at: "card", t: "ห้ามซ้ำทั้งสีและชนิดพร้อมกันกับใบก่อนหน้า (ซ้ำอย่างเดียวได้)",
    ok: (x, p) => !(x.c === p.c && x.a === p.a),
  },

  // ----- Looking back two cards -----
  {
    at: "card", t: "ชนิดเดียวกันลงติดกันได้ไม่เกิน 2 ใบ",
    ok: (x, p, before) => !(x.a === p.a && before.length >= 2 && before[before.length - 2].a === x.a),
  },
  {
    at: "card", t: "ชนิดต้องไม่ซ้ำกับ 2 ใบก่อนหน้า",
    ok: (x, p, before) => x.a !== p.a && !(before.length >= 2 && before[before.length - 2].a === x.a),
  },
  {
    at: "card", t: "เลขต้องไม่ซ้ำกับ 2 ใบก่อนหน้า",
    ok: (x, p, before) => x.n !== p.n && !(before.length >= 2 && before[before.length - 2].n === x.n),
  },
  {
    at: "card", t: "สีต้องไม่ซ้ำกับ 2 ใบก่อนหน้า",
    ok: (x, p, before) => x.c !== p.c && !(before.length >= 2 && before[before.length - 2].c === x.c),
  },
  {
    at: "card",
    t: "เลขต้องสลับขึ้นลง ถ้าใบก่อนหน้าเลขมากขึ้น ใบนี้ต้องน้อยลง ถ้าน้อยลง ใบนี้ต้องมากขึ้น (ถ้าสองใบก่อนหน้าเลขเท่ากัน หรือมีใบเดียว ลงได้อิสระ)",
    ok: (x, p, before) => {
      if (before.length < 2) return true;
      const q = before[before.length - 2];
      return p.n > q.n ? x.n < p.n : p.n < q.n ? x.n > p.n : true;
    },
  },

  // ----- "After this, then that" -----
  { at: "card", t: "หลังการ์ดกล้วย ต้องเปลี่ยนสี", ok: (x, p) => p.a !== KLUAI || x.c !== p.c },
  { at: "card", t: "หลังเลข 5 ต้องลงเลขไม่เกิน 3", ok: (x, p) => p.n !== 5 || x.n <= 3 },
  { at: "card", t: "หลังการ์ดสีขาว ต้องลงผลไม้ (ส้ม กล้วย)", ok: (x, p) => p.c !== WHITE || isFruit(x) },
  { at: "card", t: "ถ้าสีเดียวกับใบก่อนหน้า เลขต้องมากกว่า ถ้าคนละสีลงได้เลย", ok: (x, p) => x.c !== p.c || x.n > p.n },
  { at: "card", t: "ถ้าชนิดเดียวกับใบก่อนหน้า เลขต้องน้อยกว่า ถ้าคนละชนิดลงได้เลย", ok: (x, p) => x.a !== p.a || x.n < p.n },
  { at: "card", t: "หลังเลขคู่ ต้องลงผัก (แครอท มะเขือ) หลังเลขคี่ลงได้อิสระ", ok: (x, p) => p.n % 2 === 1 || !isFruit(x) },
  { at: "card", t: "หลังเลขคี่ ต้องเปลี่ยนชนิด หลังเลขคู่ลงได้อิสระ", ok: (x, p) => p.n % 2 === 0 || x.a !== p.a },
  { at: "card", t: "หลังการ์ดแครอท ต้องลงเลข 3 ขึ้นไป", ok: (x, p) => p.a !== CARROT || x.n >= 3 },
  {
    at: "card", t: "หลังผลไม้ (ส้ม กล้วย) เลขต้องไม่เกิน 3 หลังผัก (แครอท มะเขือ) เลขต้อง 3 ขึ้นไป",
    ok: (x, p) => (isFruit(p) ? x.n <= 3 : x.n >= 3),
  },
];

/**
 * Check a run of cards laid in order on top of `pile` (oldest first).
 * Returns one result per card — each is checked against the card just before it,
 * whether or not that one passed — or null if the rule has no checker.
 */
export function checkRun(rule: CheckedRule, pile: string[], run: string[]): boolean[] | null {
  if (!rule.ok || !pile.length) return null;
  const before = pile.map(face);
  return run.map((id) => {
    const x = face(id);
    const pass = rule.ok!(x, before[before.length - 1], before);
    before.push(x);
    return pass;
  });
}
