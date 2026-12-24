/**
 * Notification sounds, synthesised with Web Audio (no audio files).
 *
 * `cuesFor` decides which sounds a change of game view deserves; `playCues`
 * plays them. Browsers keep audio silent until the first tap or key press, so
 * nothing is heard before `armAudio` has seen one.
 */
import type { View } from '../../shared/protocol';

export type Cue = 'turn' | 'judge' | 'pass' | 'fail' | 'win' | 'over';

interface Note {
  /** Frequency in Hz. */
  f: number;
  /** Start, in seconds from the beginning of the cue. */
  at: number;
  /** Length in seconds. */
  len: number;
  wave?: OscillatorType;
  /** Peak volume, 0 to 1. */
  vol?: number;
}

const TUNES: Record<Cue, Note[]> = {
  turn: [{ f: 659, at: 0, len: 0.14 }, { f: 988, at: 0.13, len: 0.24 }],
  judge: [{ f: 523, at: 0, len: 0.09 }, { f: 523, at: 0.14, len: 0.12 }],
  pass: [{ f: 784, at: 0, len: 0.09 }, { f: 1047, at: 0.08, len: 0.16 }],
  fail: [{ f: 208, at: 0, len: 0.16, wave: 'sawtooth', vol: 0.1 }, { f: 156, at: 0.14, len: 0.26, wave: 'sawtooth', vol: 0.1 }],
  win: [
    { f: 523, at: 0, len: 0.14 }, { f: 659, at: 0.12, len: 0.14 }, { f: 784, at: 0.24, len: 0.14 },
    { f: 1047, at: 0.36, len: 0.5 }, { f: 784, at: 0.36, len: 0.5, vol: 0.12 },
  ],
  over: [{ f: 523, at: 0, len: 0.16 }, { f: 392, at: 0.16, len: 0.32 }],
};

/** Seconds between two cues that arrive together, so they do not blur into one. */
const CUE_GAP = 0.42;

const live = (v: View) => v.phase === 'play' || v.phase === 'guess';

/** It is this viewer's move: to lay cards, or to name the rule. */
function myMove(v: View): boolean {
  if (v.phase === 'guess') return v.guess?.who === v.me;
  return v.phase === 'play' && v.order[v.turn] === v.me && !v.pending;
}

/**
 * Sounds for the step from one view to the next, in the order to play them.
 * `prev` is null for the first view after entering a room: nothing has changed yet.
 */
export function cuesFor(prev: View | null, next: View): Cue[] {
  if (!prev || prev.code !== next.code) return [];
  // The round is over: someone named the rule (a win), or the judge stopped it.
  if (live(prev) && next.phase === 'end') return [next.winner ? 'win' : 'over'];
  if (!live(next)) return [];

  const cues: Cue[] = [];
  const sameRound = live(prev) && prev.round === next.round;

  // A new log entry is a ruling: cards passed or failed, a challenge was answered, a guess was wrong.
  // A challenge that was right and a run that passed are the good news.
  const ruled = sameRound && next.events > prev.events;
  if (ruled) cues.push(next.log.at(-1)?.ok ? 'pass' : 'fail');

  const waiting = (v: View) => (v.phase === 'play' && v.pending ? v.pending.u + v.pending.k + v.pending.c.join() : '');
  if (next.judge === next.me && waiting(next) && (!sameRound || waiting(next) !== waiting(prev))) cues.push('judge');

  // Same round and phase, my move before and after, no ruling in between: nothing happened.
  // A ruling in between means the turn went round the table (or a reconnect skipped a lap) and is new.
  const stillMine = sameRound && prev.phase === next.phase && myMove(prev) && !ruled;
  if (myMove(next) && !stillMine) cues.push('turn');
  return cues;
}

let ctx: AudioContext | null = null;

/** Start listening for the first tap or key press, which is what lets the page make sound. */
export function armAudio(): void {
  const wake = () => {
    try {
      ctx ??= new AudioContext();
      // Also covers a phone that suspended audio while the page was in the background.
      if (ctx.state !== 'running') void ctx.resume();
    } catch { /* no Web Audio on this device: stay silent */ }
  };
  // A mouse press counts as the player's gesture on `pointerdown`; a finger tap only on `pointerup`.
  document.addEventListener('pointerdown', wake, { passive: true });
  document.addEventListener('pointerup', wake, { passive: true });
  document.addEventListener('keydown', wake);
}

function playNote(audio: AudioContext, note: Note, start: number): void {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const t = start + note.at;
  osc.type = note.wave ?? 'triangle';
  osc.frequency.value = note.f;
  // Quick attack and a fade to silence: no click at either end.
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(note.vol ?? 0.22, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + note.len);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + note.len + 0.02);
}

/** Longest a cue may wait for audio to wake up; later than this it would no longer match what is on screen. */
const WAKE_LIMIT_MS = 400;

/** Play cues one after another. Does nothing until the player has touched the page. */
export function playCues(cues: Cue[]): void {
  const audio = ctx;
  if (!audio || !cues.length) return;
  const schedule = () => {
    const start = audio.currentTime + 0.02;
    cues.forEach((cue, i) => {
      for (const note of TUNES[cue]) playNote(audio, note, start + i * CUE_GAP);
    });
  };
  if (audio.state === 'running') return schedule();
  // Still waking from the tap that just happened (e.g. the tap on the sound button itself).
  const asked = performance.now();
  audio.resume().then(() => { if (performance.now() - asked < WAKE_LIMIT_MS) schedule(); }, () => { /* stays silent */ });
}
