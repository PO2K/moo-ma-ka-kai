/**
 * Types shared by the browser app (src/) and the game server (worker/).
 * This is the whole wire protocol: what a client may send, and what it gets back.
 */

export type Phase = 'lobby' | 'play' | 'end';

/** A secret rule. Every rule is about the cards only, never about the person playing. */
export interface Rule {
  at: 'card';
  t: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  /** Has an open connection right now. */
  on: boolean;
}

export interface LogEntry {
  u: string; // player id
  /** 'play': cards put forward, in order. 'challenge': the "I have no playable card" claim. */
  k: 'play' | 'challenge';
  /** play: the cards, in order. challenge: the one card the judge played for them (empty if none fits). */
  c: string[];
  /** play: every card passed. challenge: the claim was right (no card in the original hand fit). */
  ok: boolean;
}

/**
 * Something waiting for the judge.
 * - 'play': one or more cards in order; all must pass or all go back to the hand.
 * - 'challenge': the player claims no card fits; `c` is empty (the hand goes to the judge only, as `shown`).
 */
export interface Pending {
  u: string;
  k: 'play' | 'challenge';
  c: string[];
  /** challenge: how many times the hand has been thrown away and redrawn because nothing fit. */
  re: number;
}

/** What the server sends one player: the public state plus only that player's secrets. */
export interface View {
  code: string;
  me: string;
  host: string;
  judge: string;
  phase: Phase;
  round: number;
  handSize: number;
  players: PlayerInfo[];
  /** Turn order: everyone except the judge. */
  order: string[];
  /** Cards left per player id. */
  counts: Record<string, number>;
  /** Index into `order`. */
  turn: number;
  /** Accepted cards, oldest first. */
  pile: string[];
  log: LogEntry[];
  /** Cards (or a challenge) waiting for the judge. */
  pending: Pending | null;
  /** Cards left in the draw pile. */
  deck: number;
  /** The challenger's hand — non-empty only in the judge's view while a challenge is pending. */
  shown: string[];
  /**
   * The server's own check of the secret rule, to catch a slip by the judge. Judge's view only;
   * null for everyone else, when nothing is pending, or when the rule has no checker.
   * - pending play: one result per pending card, in order.
   * - pending challenge: one result per card in `shown` (true = that card fits).
   * The judge still has the final say.
   */
  auto: boolean[] | null;
  winner: string | null;
  /** Rule text, public once the round ends. */
  reveal: string | null;
  /** This player's own hand. */
  hand: string[];
  /** The secret rule — non-null only in the judge's view during play. */
  rule: Rule | null;
  /** No card has been played yet this round (the judge may still reroll). */
  fresh: boolean;
}

export type ClientMsg =
  | { t: 'hello'; token: string; name: string }
  | { t: 'judge'; id: string }
  | { t: 'size'; n: number }
  | { t: 'start' }
  /** Put forward one or more cards, in the order they should be checked. */
  | { t: 'play'; c: string[] }
  | { t: 'verdict'; ok: boolean }
  /** "None of my cards fits": hand the whole hand to the judge. */
  | { t: 'challenge' }
  /** Judge answers a challenge: the card that does fit, or null if nothing fits (the hand is redrawn and shown again). */
  | { t: 'resolve'; c: string | null }
  | { t: 'skip' }
  | { t: 'reroll' }
  | { t: 'end' }
  | { t: 'lobby' }
  | { t: 'claimHost' }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'state'; s: View }
  | { t: 'error'; code?: 'notfound'; m?: string };
