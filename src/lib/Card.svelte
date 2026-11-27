<!-- One flashcard. Renders as a button when `onclick` is given, otherwise as a static picture. -->
<script lang="ts">
  import { ANIMALS, COLOR_KEYS, cardLabel, parseCard, pips } from './cards';

  interface Props {
    id: string;
    size?: 'sm' | 'md' | 'lg';
    selected?: boolean;
    /** Dimmed: an older card on the pile. */
    old?: boolean;
    onclick?: () => void;
  }
  let { id, size = 'md', selected = false, old = false, onclick }: Props = $props();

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
  aria-label={cardLabel(id)}
  aria-pressed={onclick ? selected : undefined}
  {onclick}
>
  <span class="num">{card.n}</span>
  <!-- As many animals as the card's number. -->
  <span class="pips" aria-hidden="true">
    {#each pips(card.n) as p}
      <svg viewBox="0 0 64 64" style="left:{p.x * 100}%;top:{p.y * 100}%;width:{p.s * 100}%"><use href="#an-{card.a}" /></svg>
    {/each}
  </span>
  <span class="word">{ANIMALS[card.a]}</span>
  <span class="num btm">{card.n}</span>
</svelte:element>

<style>
  /* Paper flashcards in three chalk colours. Everything scales from --w. */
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
  .blue { background: var(--c-blue); }
  .pink { background: var(--c-pink); }
  .yellow { background: var(--c-yellow); }
  .lg { --w: 92px; }
  .sm { --w: 44px; }

  .pips { position: relative; width: 64%; aspect-ratio: 1 / 1.1; margin-top: .5em; }
  .pips svg { position: absolute; aspect-ratio: 1; transform: translate(-50%, -50%); }
  .word { margin-top: .1em; font-size: 1.05em; }
  .num { position: absolute; top: .3em; left: .4em; font-size: 1.05em; }
  .num.btm { top: auto; left: auto; bottom: .3em; right: .4em; transform: rotate(180deg); }
  .sm .num.btm { display: none; }

  .tap { transition: transform .12s ease; }
  .sel { transform: translateY(-12px); box-shadow: 0 0 0 3px var(--ledge-ink), 0 8px 0 rgba(0, 0, 0, .25); }
  .old { opacity: .6; }

  @media (prefers-reduced-motion: reduce) {
    .tap { transition: none; }
  }
</style>
