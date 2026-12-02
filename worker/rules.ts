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
const GREEN = 0, PURPLE = 1;                         // colours
const isFruit = (f: Face) => f.a === SOM || f.a === KLUAI;

/**
 * The rule deck. Every rule is about the cards only. Add, remove or reword freely,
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
