/**
 * Types shared by the browser app (src/) and the game server (worker/).
 * This is the whole wire protocol: what a client may send, and what it gets back.
 */

/** Observer seats in a room. */
export const MAX_WATCHERS = 5;

/** 'guess': someone has emptied their hand and players take turns naming the secret rule. */
export type Phase = 'lobby' | 'play' | 'guess' | 'end';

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
  /** Chose to only watch: is dealt no cards and cannot be the judge, until they switch it off. */
  watch: boolean;
}

export interface LogEntry {
  u: string; // player id
  /** 'play': cards put forward, in order. 'challenge': the "I have no playable card" claim. 'guess': a wrong guess at the rule. */
  k: 'play' | 'challenge' | 'guess';
  /** play: the cards, in order. challenge: the one card the judge played for them (empty if none fits). guess: empty. */
  c: string[];
  /** play: every card passed. challenge: the claim was right (no card in the hand fit). guess: always false. */
  ok: boolean;
}

/**
 * Something waiting for the judge.
 * - 'play': one or more cards in order; all must pass or all go back to the hand.
 * - 'challenge': the player claims no card fits; `c` is empty (the hand is laid open for everyone, as `shown`).
 */
export interface Pending {
  u: string;
  k: 'play' | 'challenge';
  c: string[];
}

/** The guessing phase, as one player sees it. */
export interface Guess {
  /** Whose turn it is to name the rule. */
  who: string;
  /** Three rule texts, one of them the real rule. Filled in for the current guesser only. */
  opts: string[];
  /** Players who have guessed wrong so far, in order. */
  out: string[];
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
  /** Accepted cards still on the table, oldest first. Old ones go back into the draw pile when it runs dry. */
  pile: string[];
  /** Every card accepted this round, oldest first — never trimmed, so players can look back over the whole round. */
  all: string[];
  log: LogEntry[];
  /** Log entries written so far this round. Unlike `log`, which keeps only the latest entries, this never stops growing. */
  events: number;
  /** Cards (or a challenge) waiting for the judge. */
  pending: Pending | null;
  /** Cards left in the draw pile. */
  deck: number;
  /** The challenger's hand, open to everyone while a challenge is pending; empty otherwise. */
  shown: string[];
  /** Set during the guessing phase only. */
  guess: Guess | null;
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
  /** The secret rule — non-null only in the judge's view, until the round ends. */
  rule: Rule | null;
  /** No card has been played yet this round (the judge may still reroll). */
  fresh: boolean;
}

export type ClientMsg =
  | { t: 'hello'; token: string; name: string }
  | { t: 'judge'; id: string }
  /** Take or give up an observer seat. It counts from the next round that is dealt. */
  | { t: 'watch'; on: boolean }
  | { t: 'size'; n: number }
  | { t: 'start' }
  /** Put forward one or more cards, in the order they should be checked. */
  | { t: 'play'; c: string[] }
  | { t: 'verdict'; ok: boolean }
  /** "None of my cards fits": hand the whole hand to the judge. */
  | { t: 'challenge' }
  /** Judge answers a challenge: the card that does fit, or null if nothing fits. */
  | { t: 'resolve'; c: string | null }
  /** The current guesser names the rule: an index into `Guess.opts`. */
  | { t: 'guess'; i: number }
  | { t: 'skip' }
  | { t: 'reroll' }
  | { t: 'end' }
  | { t: 'lobby' }
  | { t: 'claimHost' }
  | { t: 'leave' };

export type ServerMsg =
  | { t: 'state'; s: View }
  | { t: 'error'; code?: 'notfound'; m?: string };
