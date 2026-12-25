<!-- Round over: who named the rule, the revealed rule, and cards left per player. -->
<script lang="ts">
  import type { View } from '../../shared/protocol';
  import { nameOf, send } from '../lib/game.svelte';

  let { room }: { room: View } = $props();

  const cardsLeft = (id: string) => room.counts[id] ?? 0;
  const ranking = $derived([...room.order].sort((a, b) => cardsLeft(a) - cardsLeft(b)));
</script>

<main class="scroll">
  <div class="stack">
    <h1>{room.winner ? `${nameOf(room.winner)} ทายกฎถูก` : 'จบรอบ'}</h1>

    <div class="slate">
      <p class="where">โจทย์ของ {nameOf(room.judge)} คือ</p>
      <p class="rule">{room.reveal ?? 'ไม่มีการเฉลยในรอบนี้'}</p>
    </div>

    <div>
      <h2 class="sec">ไพ่ที่เหลือในมือ</h2>
      <ul class="people">
        {#each ranking as id (id)}
          <li>
            <span>{nameOf(id)}{id === room.me ? ' (คุณ)' : ''}</span>
            <span class="tag plain">{cardsLeft(id)} ใบ</span>
          </li>
        {/each}
      </ul>
    </div>

    {#if room.host === room.me}
      <button class="btn fill" onclick={() => send({ t: 'lobby' })}>เล่นอีกรอบ</button>
    {:else}
      <p class="dim">รอหัวห้องเริ่มรอบใหม่</p>
    {/if}
  </div>
</main>

<style>
  h1 { font-size: clamp(2.25rem, 11vw, 3.25rem); }
</style>
