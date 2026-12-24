/** Facts about the table that several screens need, worked out from the game view. */
import type { PlayerInfo, View } from '../../shared/protocol';

/**
 * The cards accepted most recently, in the order they were laid: the last run that
 * passed, or the one card the judge played to answer a challenge. Before anything
 * has been accepted, it is the card the round started with. These are the cards the
 * next play is measured against, so both boards put a border round them.
 */
export function latestSet(view: View): string[] {
  for (let i = view.log.length - 1; i >= 0; i--) {
    const e = view.log[i];
    const laid = (e.k === 'play' && e.ok) || (e.k === 'challenge' && !e.ok);
    if (laid && e.c.length) return e.c;
  }
  // Nothing accepted in the log (a new round, or the entry has scrolled out of it): the top card.
  return view.pile.slice(-1);
}

/** People watching this round: they joined after the cards were dealt and play from the next round. */
export function watchersOf(view: View): PlayerInfo[] {
  return view.players.filter((p) => p.id !== view.judge && !view.order.includes(p.id));
}
