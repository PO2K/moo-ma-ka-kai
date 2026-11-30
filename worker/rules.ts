import type { Rule } from "../shared/protocol";

/** A card split into its parts. Animal: 0 หมู, 1 หมา, 2 กา, 3 ไก่. Colour: 0 ฟ้า, 1 ชมพู, 2 เหลือง. Number: 1-6. */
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

const KA = 2, KAI = 3, MA = 1, MU = 0;   // animals
const BLUE = 0, YELLOW = 2;              // colours
const twoLegs = (f: Face) => f.a === KA || f.a === KAI;

/**
 * The rule deck. Every rule is about the cards only. Add, remove or reword freely,
 * but keep `t` and `ok` saying the same thing — the judge sees `t`, the checker runs `ok`.
 * Keep every rule winnable: no card should be permanently unplayable.
 */
export const RULES: CheckedRule[] = [
  { at: "card", t: "เลขต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.n !== p.n },
  { at: "card", t: "สีต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.c !== p.c },
  { at: "card", t: "สัตว์ต้องไม่ซ้ำกับใบก่อนหน้า", ok: (x, p) => x.a !== p.a },
  { at: "card", t: "ต้องสีเดียวกัน หรือสัตว์เดียวกัน กับใบก่อนหน้า", ok: (x, p) => x.c === p.c || x.a === p.a },
  { at: "card", t: "ต้องเลขเดียวกัน หรือสีเดียวกัน กับใบก่อนหน้า", ok: (x, p) => x.n === p.n || x.c === p.c },
  { at: "card", t: "เลขคู่กับเลขคี่ต้องสลับกัน", ok: (x, p) => x.n % 2 !== p.n % 2 },
  { at: "card", t: "สัตว์สองขา (กา ไก่) กับสัตว์สี่ขา (หมู หมา) ต้องสลับกัน", ok: (x, p) => twoLegs(x) !== twoLegs(p) },
  { at: "card", t: "หลังการ์ดกา ต้องตามด้วยหมูเสมอ ใบอื่นลงได้อิสระ", ok: (x, p) => p.a !== KA || x.a === MU },
  { at: "card", t: "หลังการ์ดไก่ ห้ามลงหมา", ok: (x, p) => !(p.a === KAI && x.a === MA) },
  { at: "card", t: "เลขต้องห่างจากใบก่อนหน้าไม่เกิน 1", ok: (x, p) => Math.abs(x.n - p.n) <= 1 },
  { at: "card", t: "เลขต้องห่างจากใบก่อนหน้าอย่างน้อย 2", ok: (x, p) => Math.abs(x.n - p.n) >= 2 },
  { at: "card", t: "เลขต้องเรียงขึ้นทีละ 1 จาก 1 ถึง 6 แล้ววนกลับไป 1", ok: (x, p) => x.n === (p.n % 6) + 1 },
  { at: "card", t: "เลขต้องมากกว่าใบก่อนหน้า ถ้าใบก่อนหน้าเป็น 6 ลงเลขอะไรก็ได้", ok: (x, p) => p.n === 6 || x.n > p.n },
  { at: "card", t: "เลข 1 ลงได้เสมอ ใบอื่นต้องมากกว่าใบก่อนหน้า", ok: (x, p) => x.n === 1 || x.n > p.n },
  { at: "card", t: "สัตว์ต้องเรียงตามลำดับ หมู หมา กา ไก่ แล้ววนใหม่", ok: (x, p) => x.a === (p.a + 1) % 4 },
  { at: "card", t: "หลังการ์ดสีฟ้า ต้องตามด้วยเลขคู่", ok: (x, p) => p.c !== BLUE || x.n % 2 === 0 },
  { at: "card", t: "เลขรวมกับใบก่อนหน้าต้องไม่เกิน 7", ok: (x, p) => x.n + p.n <= 7 },
  {
    at: "card", t: "สีเดียวกันลงติดกันได้ไม่เกิน 2 ใบ",
    ok: (x, p, before) => !(x.c === p.c && before.length >= 2 && before[before.length - 2].c === x.c),
  },
  { at: "card", t: "หลังการ์ดสีเหลือง ห้ามลงสีเหลืองซ้ำ", ok: (x, p) => !(p.c === YELLOW && x.c === YELLOW) },
  {
    at: "card", t: "ถ้าใบก่อนหน้าเป็นเลขคี่ต้องเปลี่ยนสี ถ้าเป็นเลขคู่ต้องเปลี่ยนสัตว์",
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
