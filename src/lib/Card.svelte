<!-- One flashcard. Renders as a button when `onclick` is given, otherwise as a static picture. -->
<script lang="ts">
  import { KINDS, COLOR_KEYS, cardLabel, parseCard, pips } from './cards';

  interface Props {
    id: string;
    size?: 'xs' | 'sm' | 'md' | 'lg';
    selected?: boolean;
    /** Dimmed: an older card on the pile. */
    old?: boolean;
    /** Bordered: one of the cards accepted most recently, which the next play is measured against. */
    latest?: boolean;
    onclick?: () => void;
  }
  let { id, size = 'md', selected = false, old = false, latest = false, onclick }: Props = $props();

  const card = $derived(parseCard(id));
</script>

<svelte:element
  this={onclick ? 'button' : 'div'}
  type={onclick ? 'button' : undefined}
  role={onclick ? undefined : 'img'}
  class="card {COLOR_KEYS[card.c]} {size}"
  class:tap={!!onclick}
  class:sel={selected}
  class:old
  class:latest
  aria-label={cardLabel(id)}
  aria-pressed={onclick ? selected : undefined}
  {onclick}
>
  <span class="num">{card.n}</span>
  <!-- As many pictures as the card's number. -->
  <span class="pips" aria-hidden="true">
    {#each pips(card.n) as p}
      <svg viewBox="0 0 64 64" style="left:{p.x * 100}%;top:{p.y * 100}%;width:{p.s * 100}%"><use href="#kind-{card.a}" /></svg>
    {/each}
  </span>
  <span class="word">{KINDS[card.a]}</span>
</svelte:element>

<style>
  /* Paper flashcards in four chalk colours. Everything scales from --w. */
  .card {
    --w: 62px;
    position: relative; flex: none;
    width: var(--w); height: calc(var(--w) * 1.42);
    font-size: calc(var(--w) / 4.2);
    border: 0; border-radius: calc(var(--w) / 7); padding: 0;
    color: var(--card-ink);
    box-shadow: 0 2px 0 rgba(0, 0, 0, .28);
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-family: var(--display); line-height: 1;
  }
  .green { background: var(--c-green); }
  .purple { background: var(--c-purple); }
  .orange { background: var(--c-orange); }
  .white { background: var(--c-white); }
  .lg { --w: 92px; }
  .sm { --w: 44px; }
  .xs { --w: 38px; }

  .pips { position: relative; width: 64%; aspect-ratio: 1 / 1.1; margin-top: .5em; }
  .pips svg { position: absolute; aspect-ratio: 1; transform: translate(-50%, -50%); }
  .word { margin-top: .1em; font-size: 1.05em; }
  .num { position: absolute; top: .3em; left: .4em; font-size: 1.05em; }

  .tap { transition: transform .12s ease; }
  .sel { transform: translateY(-12px); box-shadow: 0 0 0 3px var(--ledge-ink), 0 8px 0 rgba(0, 0, 0, .25); }
  .old { opacity: .6; }
  .latest {
    box-shadow: 0 0 0 4px var(--chalk), 0 0 12px 4px rgba(244, 243, 255, .55);
    animation: land .6s ease-out;
  }
  @keyframes land {
    from { box-shadow: 0 0 0 4px var(--chalk), 0 0 12px 6px var(--chalk); }
  }

  @media (prefers-reduced-motion: reduce) {
    .tap { transition: none; }
    .latest { animation: none; }
  }
</style>
