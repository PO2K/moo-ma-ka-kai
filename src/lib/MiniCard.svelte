<!-- Compact card label for the play log. -->
<script lang="ts">
  import { KINDS, COLOR_KEYS, cardLabel, parseCard } from './cards';

  let { id }: { id: string } = $props();
  const card = $derived(parseCard(id));
</script>

<span class="mini {COLOR_KEYS[card.c]}" aria-label={cardLabel(id)}>{KINDS[card.a]} {card.n}</span>

<style>
  .mini { flex: none; padding: 1px 10px; border-radius: 8px; color: var(--card-ink); font-family: var(--display); font-size: .9375rem; }
  .green { background: var(--c-green); }
  .purple { background: var(--c-purple); }
  .orange { background: var(--c-orange); }
  .white { background: var(--c-white); }
</style>
