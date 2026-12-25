<!--
  Every card accepted this round, oldest first, eight to a row. Opened from the
  "ดูไพ่ที่ผ่านทั้งหมด" link on the board; closes with the button, Escape, or a tap outside.
-->
<script lang="ts">
  import Card from './Card.svelte';

  let { cards, onclose }: { cards: string[]; onclose: () => void } = $props();

  let grid: HTMLDivElement;
  // Open on the newest cards: that is where the next play goes.
  $effect(() => {
    void cards.length;
    grid.scrollTop = grid.scrollHeight;
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="ไพ่ที่ผ่านทั้งหมด">
    <div class="head">
      <h2>ไพ่ที่ผ่านแล้ว {cards.length} ใบ</h2>
      <button class="btn small" onclick={onclose}>ปิด</button>
    </div>
    <p class="dim">เรียงจากซ้ายไปขวา บนลงล่าง ใบล่าสุดอยู่ท้ายสุด</p>
    <div class="grid" bind:this={grid}>
      {#each cards as c, i (i)}
        <div class="cell" class:last={i === cards.length - 1}>
          <Card id={c} size="sm" />
          <span class="nth">{i + 1}</span>
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .veil {
    position: fixed; inset: 0; z-index: 15; display: grid; place-items: center; padding: 12px;
    background: color-mix(in srgb, var(--board-deep) 80%, transparent);
  }
  .sheet {
    --gap: 5px; --pad: 12px;
    width: min(100%, 520px); max-height: 100%; display: flex; flex-direction: column; gap: 6px;
    padding: var(--pad); border-radius: 18px; background: var(--board); border: 2px solid var(--chalk-line);
    container-type: inline-size;
  }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  h2 { font-family: var(--display); font-size: 1.25rem; }
  .dim { font-size: .8125rem; }

  /* Eight cards to a row; the cards shrink to fit a narrow phone. */
  .grid {
    display: grid; grid-template-columns: repeat(8, 1fr); gap: 8px var(--gap);
    overflow-y: auto; padding: 4px 0 2px;
  }
  .cell { display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 0; }
  .cell :global(.card) { --w: calc((100cqw - 7 * var(--gap)) / 8); }
  .nth { font-size: .6875rem; color: var(--chalk-dim); line-height: 1.2; }
  .last :global(.card) { box-shadow: 0 0 0 2.5px var(--accent); }
  .last .nth { color: var(--accent); font-weight: 700; }
</style>
