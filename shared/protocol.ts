/**
 * Types shared by the browser app (src/) and the game server (worker/).
 * This is the whole wire protocol: what a client may send, and what it gets back.
 */

export type Phase = 'lobby' | 'play' | 'end';

/** `at` tells the judge where to look: at the card, or at the person playing it. */
export interface Rule {
  at: 'card' | 'person';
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
  c: string; // card id
  ok: boolean;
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
  /** Card waiting for the judge's verdict. */
  pending: { u: string; c: string } | null;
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
  | { t: 'play'; c: string }
  | { t: 'verdict'; ok: boolean }
  | { t: 'skip' }
  | { t: 'reroll' }
  | { t: 'end' }
  | { t: 'lobby' }
  | { t: 'claimHost' }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'state'; s: View }
  | { t: 'error'; code?: 'notfound'; m?: string };
