<!-- Waiting room: who is here, who will know the rule, hand size, start. -->
<script lang="ts">
  import type { View } from '../../shared/protocol';
  import { send } from '../lib/game.svelte';

  let { room }: { room: View } = $props();

  const isHost = $derived(room.host === room.me);
  const hostOnline = $derived(room.players.find((p) => p.id === room.host)?.on ?? false);
  const me = $derived(room.players.find((p) => p.id === room.me));
  /** A round needs the judge and one player; observers do not count. */
  const enough = $derived(room.players.filter((p) => !p.watch).length >= 2);
</script>

{#snippet badges(p: View['players'][number])}
  <span>{p.name}{p.id === room.me ? ' (คุณ)' : ''}</span>
  <span class="badges">
    {#if !p.on}<span class="tag plain">หลุด</span>{/if}
    {#if p.id === room.host}<span class="tag plain">หัวห้อง</span>{/if}
    {#if p.watch}<span class="tag plain">ผู้ชม</span>{/if}
    {#if p.id === room.judge}<span class="tag">คนรู้กฎ</span>{/if}
  </span>
{/snippet}

<main class="scroll">
  <div class="stack">
    <div>
      <p class="dim">บอกรหัสนี้ให้เพื่อน หรือส่งลิงก์หน้านี้ไปเลย</p>
      <div class="bigcode">{room.code}</div>
    </div>

    <div>
      <h2 class="sec">
        ในห้อง {room.players.length} คน{isHost ? ' แตะชื่อเพื่อเลือกคนรู้กฎ' : ''}
      </h2>
      <ul class="people">
        {#each room.players as p (p.id)}
          {#if isHost}
            <!-- The host taps a row to hand the judge seat to that person. -->
            <li class="bare">
              <button class:is-judge={p.id === room.judge} disabled={p.watch} onclick={() => p.id !== room.judge && send({ t: 'judge', id: p.id })}>
                {@render badges(p)}
              </button>
            </li>
          {:else}
            <li class:is-judge={p.id === room.judge}>{@render badges(p)}</li>
          {/if}
        {/each}
      </ul>
      {#if me}
        <button class="linkbtn watch" onclick={() => send({ t: 'watch', on: !me.watch })}>
          {me.watch ? 'กลับมาเล่นด้วย' : 'ขอดูเฉยๆ (เป็นผู้ชม)'}
        </button>
      {/if}
    </div>

    {#if isHost}
      <div class="size">
        <span>ไพ่คนละ</span>
        <span class="stepper">
          <button class="btn small" aria-label="ลดจำนวนไพ่" disabled={room.handSize <= 4} onclick={() => send({ t: 'size', n: room.handSize - 1 })}>−</button>
          <b>{room.handSize}</b>
          <button class="btn small" aria-label="เพิ่มจำนวนไพ่" disabled={room.handSize >= 10} onclick={() => send({ t: 'size', n: room.handSize + 1 })}>+</button>
          <span>ใบ</span>
        </span>
      </div>
      <button class="btn fill" disabled={!enough} onclick={() => send({ t: 'start' })}>
        {enough ? 'เริ่มรอบ' : 'ต้องมีคนเล่นอย่างน้อย 2 คน'}
      </button>
    {:else}
      <p class="dim">รอหัวห้องเริ่มรอบ</p>
      {#if !hostOnline}
        <button class="btn" onclick={() => send({ t: 'claimHost' })}>หัวห้องหลุดไปแล้ว ขอเป็นหัวห้องแทน</button>
      {/if}
    {/if}
  </div>
</main>

<style>
  .bigcode { font-family: var(--display); font-size: clamp(3.5rem, 22vw, 6rem); line-height: 1; letter-spacing: .06em; }
  .badges { display: flex; gap: 6px; }
  .watch { margin-top: 10px; }
  .people button:disabled { opacity: 1; cursor: default; }
  .size { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .stepper { display: inline-flex; align-items: center; gap: 12px; }
  .stepper b { font-family: var(--display); font-weight: 700; font-size: 1.5rem; min-width: 1.4em; text-align: center; }
</style>
