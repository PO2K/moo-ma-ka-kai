/**
 * คิดแต่ไม่ถึง — game server.
 *
 * - The Worker serves the built Svelte app (via the `assets` config) and two API routes:
 *     POST /api/rooms            create a room, returns { code }
 *     GET  /api/rooms/:code/ws   WebSocket into that room
 * - Each room is one Durable Object (`Room`). It owns the whole game state,
 *   validates every move, and sends each player a view containing only what
 *   that player may see (own hand; the secret rule goes to the judge only).
 */
import { DurableObject } from "cloudflare:workers";
import { MAX_WATCHERS } from "../shared/protocol";
import type { ClientMsg, Guess, LogEntry, Pending, Phase, View } from "../shared/protocol";
import { RULES, checkRun } from "./rules";

interface Env {
  ROOM: DurableObjectNamespace<Room>;
}

/* ------------------------------------------------------------------ */
/* Game data                                                           */
/* ------------------------------------------------------------------ */

const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // idle rooms are wiped after a day
const MIN_HAND = 4;
const MAX_HAND = 10;
const MAX_PLAYERS = 12;
/** When the draw pile runs dry, this many top cards stay on the table; the rest are reshuffled. */
const PILE_KEEP = 5;

interface RoomState {
  code: string;
  seq: number;                              // counter for public player ids
  tokens: Record<string, string>;           // private device token -> public player id
  players: Record<string, { name: string; t: number; watch?: boolean }>;
  host: string;
  judge: string;
  phase: Phase;
  round: number;
  handSize: number;
  used: number[];                           // rule indexes already played in this room
  rule: number | null;                      // SECRET: only ever sent to the judge
  order: string[];                          // turn order (everyone except the judge)
  hands: Record<string, string[]>;          // SECRET: each hand goes to its owner only
  pile: string[];                           // accepted cards still on the table, oldest first
  all: string[];                            // every card accepted this round, oldest first (never trimmed)
  deck: string[];                           // SECRET: draw pile
  discard: string[];                        // hands thrown away after a challenge (face down)
  log: LogEntry[];
  events: number;                           // log entries written this round
  turn: number;                             // index into `order`
  pending: Pending | null;                  // cards or a challenge waiting for the judge
  /** Guessing phase. `opts` are rule indexes and stay on the server; players only ever get the texts. */
  guess: { who: string; opts: number[]; out: string[] } | null;
  winner: string | null;
  reveal: string | null;                    // rule text, public once the round ends
}

/** Card ids are three digits: kind (0-3), colour (0-3), number (1-5). 80 cards. */
function fullDeck(): string[] {
  const deck: string[] = [];
  for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) for (let n = 1; n <= 5; n++) deck.push(`${a}${c}${n}`);
  return deck;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** An error whose message is safe to show to the player. */
class GameError extends Error {}

/* ------------------------------------------------------------------ */
/* Worker: routing                                                     */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Create a room under a free 4-digit code.
    if (url.pathname === "/api/rooms" && request.method === "POST") {
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = String(1000 + Math.floor(Math.random() * 9000));
        const room = env.ROOM.get(env.ROOM.idFromName(code));
        if (await room.create(code)) return Response.json({ code });
      }
      return Response.json({ error: "no free room code" }, { status: 503 });
    }

    // WebSocket into an existing room.
    const match = url.pathname.match(/^\/api\/rooms\/(\d{4})\/ws$/);
    if (match) {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
      return env.ROOM.get(env.ROOM.idFromName(match[1])).fetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/* ------------------------------------------------------------------ */
/* Durable Object: one room                                            */
/* ------------------------------------------------------------------ */

export class Room extends DurableObject<Env> {
  private s: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Load saved state before handling anything (also after waking from hibernation).
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<RoomState>("state")) ?? null;
      // Rooms saved by an older version (different deck, no guessing phase): back to the lobby.
      if (this.s && this.s.guess === undefined) {
        Object.assign(this.s, { phase: "lobby", rule: null, pending: null, guess: null, deck: [], discard: [], log: [], used: [] });
      }
      // Rooms saved before the full history existed: start it from what is on the table.
      if (this.s && !this.s.all) this.s.all = [...this.s.pile];
    });
  }

  /** Called by the Worker. Returns false if this code is already in use. */
  async create(code: string): Promise<boolean> {
    if (this.s) return false;
    this.s = {
      code, seq: 0, tokens: {}, players: {}, host: "", judge: "",
      phase: "lobby", round: 0, handSize: 7, used: [], rule: null,
      order: [], hands: {}, pile: [], all: [], deck: [], discard: [], log: [], events: 0, turn: 0, pending: null, guess: null, winner: null, reveal: null,
    };
    await this.save();
    return true;
  }

  /** Accept a WebSocket. The client identifies itself with a `hello` message. */
  async fetch(_request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server); // hibernation API: no charge while everyone is idle
    if (!this.s) {
      server.send(JSON.stringify({ t: "error", code: "notfound" }));
      server.close(4004, "notfound");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.s || typeof raw !== "string") return;
    let msg: ClientMsg;
    try { msg = JSON.parse(raw); } catch { return; }

    try {
      if (msg.t === "hello") {
        this.hello(ws, String(msg.token || ""), String(msg.name || ""));
      } else {
        const pid = (ws.deserializeAttachment() as { pid?: string } | null)?.pid;
        if (!pid) return; // not identified yet
        this.apply(pid, msg, ws);
      }
      await this.save();
      this.broadcast();
    } catch (e) {
      if (e instanceof GameError) ws.send(JSON.stringify({ t: "error", m: e.message }));
      else throw e;
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try { ws.close(code, reason); } catch { /* already closed */ }
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  /** Wipe the room after a day without activity so its code can be reused. */
  async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      return;
    }
    await this.ctx.storage.deleteAll();
    this.s = null;
  }

  /* ---------- joining ---------- */

  private hello(ws: WebSocket, token: string, rawName: string): void {
    const s = this.s!;
    const name = rawName.trim().slice(0, 16);
    if (token.length < 16 || !name) throw new GameError("ใส่ชื่อเล่นก่อนเข้าห้อง");

    let pid = s.tokens[token];
    if (!pid) {
      if (Object.keys(s.players).length >= MAX_PLAYERS) throw new GameError("ห้องนี้เต็มแล้ว");
      pid = "p" + ++s.seq;
      s.tokens[token] = pid;
    }
    ws.serializeAttachment({ pid }); // survives hibernation

    if (s.players[pid]) s.players[pid].name = name;
    else s.players[pid] = { name, t: Date.now() };

    // First person in becomes host and default judge.
    if (!s.players[s.host]) s.host = pid;
    if (!s.players[s.judge]) s.judge = s.host;
  }

  /* ---------- game actions ---------- */

  private apply(pid: string, msg: Exclude<ClientMsg, { t: "hello" }>, ws: WebSocket): void {
    const s = this.s!;
    const isHost = pid === s.host;
    const isJudge = pid === s.judge;
    const need = (ok: boolean, why: string) => { if (!ok) throw new GameError(why); };

    switch (msg.t) {
      case "judge": // host picks who knows the rule
        need(isHost && s.phase === "lobby", "เฉพาะหัวห้องเลือกคนรู้กฎได้");
        need(!!s.players[msg.id], "ไม่พบผู้เล่นคนนี้");
        need(!s.players[msg.id].watch, "คนนี้เป็นผู้ชม เป็นคนรู้กฎไม่ได้");
        s.judge = msg.id;
        break;

      case "watch": { // anyone takes or gives up an observer seat; it counts from the next deal
        need(!isJudge || s.phase === "lobby", "คนรู้กฎเปลี่ยนเป็นผู้ชมได้หลังจบรอบ");
        const taken = Object.values(s.players).filter((p) => p.watch).length;
        need(!msg.on || !!s.players[pid].watch || taken < MAX_WATCHERS, "ที่นั่งผู้ชมเต็มแล้ว");
        s.players[pid].watch = !!msg.on;
        if (s.phase === "lobby") this.seatJudge();
        break;
      }

      case "size":
        need(isHost && s.phase === "lobby", "เฉพาะหัวห้องปรับจำนวนไพ่ได้");
        s.handSize = Math.max(MIN_HAND, Math.min(MAX_HAND, Math.round(Number(msg.n)) || 7));
        break;

      case "start":
        need(isHost && s.phase === "lobby", "เฉพาะหัวห้องเริ่มรอบได้");
        this.deal();
        break;

      case "play": { // current player puts one or more cards forward, in order
        need(s.phase === "play" && !s.pending, "ยังลงไพ่ไม่ได้ตอนนี้");
        need(s.order[s.turn] === pid, "ยังไม่ถึงตาคุณ");
        const hand = s.hands[pid] || [];
        const cards = Array.isArray(msg.c) ? msg.c.map(String) : [];
        need(cards.length >= 1, "เลือกไพ่อย่างน้อย 1 ใบ");
        need(new Set(cards).size === cards.length && cards.every((c) => hand.includes(c)), "ไพ่ใบนี้ไม่อยู่ในมือ");
        s.pending = { u: pid, k: "play", c: cards };
        break;
      }

      case "verdict": { // judge passes or fails the whole run of pending cards
        need(isJudge && s.phase === "play" && s.pending?.k === "play", "ยังไม่มีไพ่ให้ตัดสิน");
        const { u, c } = s.pending!;
        const ok = !!msg.ok;
        this.addLog({ u, k: "play", c, ok });
        s.pending = null;
        if (ok) {
          s.hands[u] = s.hands[u].filter((x) => !c.includes(x));
          this.lay(c);
          if (s.hands[u].length === 0) { this.startGuess(u); break; }
        } // failed: none of the cards ever left the hand
        this.nextTurn();
        break;
      }

      case "challenge": { // current player claims none of their cards fits
        need(s.phase === "play" && !s.pending, "ยังท้าไม่ได้ตอนนี้");
        need(s.order[s.turn] === pid, "ยังไม่ถึงตาคุณ");
        s.pending = { u: pid, k: "challenge", c: [] }; // the hand itself is laid open for everyone (see viewFor)
        break;
      }

      case "resolve": { // judge answers a challenge
        need(isJudge && s.phase === "play" && s.pending?.k === "challenge", "ยังไม่มีการท้าให้ตัดสิน");
        const { u } = s.pending!;
        const hand = s.hands[u] || [];
        const none = msg.c === null || msg.c === undefined;
        need(none || hand.includes(String(msg.c)), "ไพ่ใบนี้ไม่อยู่ในมือของคนท้า");
        s.pending = null;
        if (none) {
          // The player was right: the whole hand is thrown away and replaced with one card fewer.
          this.addLog({ u, k: "challenge", c: [], ok: true });
          s.discard.push(...hand);
          s.hands[u] = this.draw(hand.length - 1);
          if (s.hands[u].length === 0) { this.startGuess(u); break; } // it was their last card
        } else {
          // The player was wrong: the judge plays one card that fits, and they draw one to replace it.
          const card = String(msg.c);
          this.addLog({ u, k: "challenge", c: [card], ok: false });
          this.lay([card]);
          s.hands[u] = [...hand.filter((x) => x !== card), ...this.draw(1)];
        }
        this.nextTurn();
        break;
      }

      case "guess": { // the current guesser names the rule
        need(s.phase === "guess" && s.guess?.who === pid, "ยังไม่ถึงตาคุณทาย");
        const pick = s.guess!.opts[Number(msg.i)];
        need(pick !== undefined, "เลือกคำตอบ 1 ข้อ");
        if (pick === s.rule) { this.finish(pid); break; }
        this.addLog({ u: pid, k: "guess", c: [], ok: false });
        s.guess!.out.push(pid);
        this.passGuess();
        break;
      }

      case "skip":
        need((isJudge || isHost) && (s.phase === "play" || s.phase === "guess"), "ข้ามตาไม่ได้");
        if (s.phase === "guess") { this.passGuess(); break; }
        s.pending = null; // pending cards and a challenged hand never left the player's hand
        this.nextTurn();
        break;

      case "reroll": // judge may swap the rule until the first card is played
        need(isJudge && s.phase === "play" && s.log.length === 0 && !s.pending, "เปลี่ยนโจทย์ไม่ได้แล้ว");
        s.rule = this.drawRule(s.rule);
        break;

      case "end": // judge stops the round early and reveals the rule
        need(isJudge && (s.phase === "play" || s.phase === "guess"), "เฉพาะคนรู้กฎจบรอบได้");
        this.finish(null);
        break;

      case "lobby": { // host returns everyone to the lobby; judge seat moves on
        need(isHost && s.phase !== "lobby", "เฉพาะหัวห้องเริ่มรอบใหม่ได้");
        const ids = this.sortedIds();
        const from = ids.indexOf(s.judge);
        // The seat moves to the next person who is not just watching.
        const next = [...ids.slice(from + 1), ...ids.slice(0, from + 1)].find((id) => !s.players[id].watch);
        s.judge = next ?? s.host;
        s.phase = "lobby";
        s.pending = null;
        s.guess = null;
        s.rule = null;
        break;
      }

      case "claimHost": // anyone may take over if the host has dropped
        need(!this.online().has(s.host), "หัวห้องยังอยู่ในห้อง");
        s.host = pid;
        break;

      case "leave":
        if (s.phase === "lobby") {
          delete s.players[pid];
          const ids = this.sortedIds();
          if (!s.players[s.host]) s.host = ids[0] ?? "";
          if (!s.players[s.judge]) s.judge = s.host;
        }
        ws.serializeAttachment(null);
        ws.close(1000, "left");
        break;

      default:
        throw new GameError("คำสั่งไม่ถูกต้อง");
    }
  }

  /** Start a round: shuffle, deal, pick a secret rule. The judge holds no cards. */
  private deal(): void {
    const s = this.s!;
    const ids = this.sortedIds();
    this.seatJudge();
    if (s.players[s.judge]?.watch) throw new GameError("ทุกคนเป็นผู้ชม ต้องมีคนรู้กฎ 1 คน");
    // Turn order runs round the table starting with the player after the judge. Observers get no seat.
    const seat = ids.indexOf(s.judge);
    const order = [...ids.slice(seat + 1), ...ids.slice(0, seat)].filter((id) => !s.players[id].watch);
    if (order.length < 1) throw new GameError("ต้องมีคนเล่นอย่างน้อย 1 คนนอกจากคนรู้กฎ");

    const deck = shuffle(fullDeck());
    const starter = deck.pop()!;
    const size = Math.min(s.handSize, Math.floor(deck.length / order.length));
    s.hands = {};
    for (const id of order) s.hands[id] = deck.splice(0, size);

    s.round += 1;
    s.order = order;
    s.turn = 0;
    s.pile = [starter];
    s.all = [starter];
    s.deck = deck;
    s.discard = [];
    s.log = [];
    s.events = 0;
    s.pending = null;
    s.guess = null;
    s.winner = null;
    s.reveal = null;
    s.rule = this.drawRule(null);
    s.phase = "play";
  }

  /** Put accepted cards on the table. */
  private lay(cards: string[]): void {
    this.s!.pile.push(...cards);
    this.s!.all.push(...cards);
  }

  private nextTurn(): void {
    const s = this.s!;
    s.turn = (s.turn + 1) % s.order.length;
  }

  private addLog(entry: LogEntry): void {
    const s = this.s!;
    s.log = [...s.log, entry].slice(-30);
    s.events = (s.events ?? 0) + 1; // `?? 0`: rooms saved before this field existed
  }

  /**
   * Take up to `n` cards from the draw pile. When it runs dry, reshuffle the
   * discards, then the table pile below its top few cards. May return fewer
   * than `n` if every card is already in someone's hand.
   */
  private draw(n: number): string[] {
    const s = this.s!;
    const out: string[] = [];
    while (out.length < n) {
      if (!s.deck.length) {
        if (s.discard.length) {
          s.deck = shuffle(s.discard);
          s.discard = [];
        } else if (s.pile.length > PILE_KEEP) {
          s.deck = shuffle(s.pile.splice(0, s.pile.length - PILE_KEEP));
        } else break;
      }
      out.push(s.deck.pop()!);
    }
    return out;
  }

  private drawRule(avoid: number | null): number {
    const s = this.s!;
    let pool = RULES.map((_, i) => i).filter((i) => !s.used.includes(i) && i !== avoid);
    if (!pool.length) pool = RULES.map((_, i) => i).filter((i) => i !== avoid);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /**
   * `first` has no cards left: they get the first try at naming the rule, picking from
   * the real rule and two decoys. A wrong pick passes the same three on to the next player.
   */
  private startGuess(first: string): void {
    const s = this.s!;
    const decoys = shuffle(RULES.map((_, i) => i).filter((i) => i !== s.rule)).slice(0, 2);
    s.phase = "guess";
    s.pending = null;
    s.guess = { who: first, opts: shuffle([s.rule!, ...decoys]), out: [] };
  }

  /** Hand the guess to the next player round the table. */
  private passGuess(): void {
    const s = this.s!;
    const g = s.guess!;
    g.who = s.order[(s.order.indexOf(g.who) + 1) % s.order.length];
  }

  private finish(winner: string | null): void {
    const s = this.s!;
    s.phase = "end";
    s.pending = null;
    s.guess = null;
    s.winner = winner;
    if (s.rule !== null) {
      s.reveal = RULES[s.rule].t;
      s.used = [...s.used, s.rule].slice(-24);
    }
  }

  /* ---------- plumbing ---------- */

  /** Keep the judge seat on someone who is in the room and not just watching, if there is such a person. */
  private seatJudge(): void {
    const s = this.s!;
    const fits = (id: string) => !!s.players[id] && !s.players[id].watch;
    if (fits(s.judge)) return;
    s.judge = fits(s.host) ? s.host : this.sortedIds().find(fits) ?? s.host;
  }

  private sortedIds(): string[] {
    const p = this.s!.players;
    return Object.keys(p).sort((a, b) => p[a].t - p[b].t);
  }

  /** Player ids with at least one open socket. */
  private online(except?: WebSocket): Set<string> {
    const set = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== WebSocket.OPEN) continue;
      const pid = (ws.deserializeAttachment() as { pid?: string } | null)?.pid;
      if (pid) set.add(pid);
    }
    return set;
  }

  /** What one player is allowed to see. */
  private viewFor(pid: string, online: Set<string>): View {
    const s = this.s!;
    const counts: Record<string, number> = {};
    for (const id of s.order) counts[id] = (s.hands[id] || []).length;
    const isJudge = pid === s.judge;
    return {
      code: s.code, me: pid, host: s.host, judge: s.judge, phase: s.phase, round: s.round, handSize: s.handSize,
      players: this.sortedIds().map((id) => ({ id, name: s.players[id].name, on: online.has(id), watch: !!s.players[id].watch })),
      order: s.order, counts, turn: s.turn, pile: s.pile, all: s.all, log: s.log, events: s.events ?? 0, pending: s.pending,
      deck: s.deck.length,
      // A challenger's hand lies open for everyone until the challenge is answered.
      shown: s.phase === "play" && s.pending?.k === "challenge" ? s.hands[s.pending.u] || [] : [],
      guess: this.guessFor(pid),
      winner: s.winner, reveal: s.reveal,
      hand: s.hands[pid] || [],
      auto: isJudge ? this.autoCheck() : null,
      rule: isJudge && (s.phase === "play" || s.phase === "guess") && s.rule !== null ? { at: RULES[s.rule].at, t: RULES[s.rule].t } : null,
      fresh: s.log.length === 0 && !s.pending,
    };
  }

  /** The guessing phase as `pid` may see it: only the current guesser gets the three options. */
  private guessFor(pid: string): Guess | null {
    const g = this.s!.guess;
    if (this.s!.phase !== "guess" || !g) return null;
    return { who: g.who, out: g.out, opts: pid === g.who ? g.opts.map((i) => RULES[i].t) : [] };
  }

  /** The server's own reading of the secret rule for whatever is pending (see `View.auto`). */
  private autoCheck(): boolean[] | null {
    const s = this.s!;
    if (s.phase !== "play" || s.rule === null || !s.pending) return null;
    const rule = RULES[s.rule];
    if (s.pending.k === "play") return checkRun(rule, s.pile, s.pending.c);
    // Challenge: each card in the hand is tried on its own as the next card.
    const fits = (s.hands[s.pending.u] || []).map((c) => checkRun(rule, s.pile, [c]));
    return fits.every((r) => r !== null) ? fits.map((r) => r![0]) : null;
  }

  /** Send every connected player their own view. */
  private broadcast(except?: WebSocket): void {
    if (!this.s) return;
    const online = this.online(except);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const pid = (ws.deserializeAttachment() as { pid?: string } | null)?.pid;
      if (!pid) continue;
      try { ws.send(JSON.stringify({ t: "state", s: this.viewFor(pid, online) })); } catch { /* socket is closing */ }
    }
  }

  private async save(): Promise<void> {
    await this.ctx.storage.put("state", this.s);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }
}
