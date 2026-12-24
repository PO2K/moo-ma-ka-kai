<!-- Waiting room: invite friends, see who plays and who watches, pick who knows the rule, start. -->
<script lang="ts">
  import type { View } from '../../shared/protocol';
  import { MAX_WATCHERS } from '../../shared/protocol';
  import Avatar from '../lib/Avatar.svelte';
  import { nameOf, send, toast } from '../lib/game.svelte';

  let { room }: { room: View } = $props();

  const isHost = $derived(room.host === room.me);
  const hostOnline = $derived(room.players.find((p) => p.id === room.host)?.on ?? false);
  const me = $derived(room.players.find((p) => p.id === room.me));
  /** A round needs the judge and one player; observers do not count. */
  const seated = $derived(room.players.filter((p) => !p.watch));
  const watching = $derived(room.players.filter((p) => p.watch));
  const enough = $derived(seated.length >= 2);
  /** Hand the room's link to a friend: the phone's share sheet if it has one, else the clipboard. */
  async function invite() {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: 'คิดแต่ไม่ถึง', text: `มาเล่นด้วยกัน ห้อง ${room.code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย');
      }
    } catch (e) {
      // Closing the share sheet is not an error; anything else means the link could not be handed over.
      if ((e as Error).name !== 'AbortError') toast(`คัดลอกไม่ได้ บอกรหัส ${room.code} ให้เพื่อนแทน`);
    }
  }

  /** Observer seats nobody has taken. */
  const free = $derived(Math.max(0, MAX_WATCHERS - watching.length));
</script>

<!-- What goes inside and under one taken seat. -->
{#snippet person(p: View['players'][number])}
  <span class="seat taken" class:mine={p.id === room.me} class:is-judge={p.id === room.judge}><Avatar /></span>
  <span class="who">{p.name}{p.id === room.me ? ' (คุณ)' : ''}</span>
  {#if p.id === room.judge}<span class="tag">คนรู้กฎ</span>{/if}
  {#if p.id === room.host}<span class="tag plain">หัวห้อง</span>{/if}
  {#if !p.on}<span class="tag plain">หลุด</span>{/if}
{/snippet}

<main class="scroll two-col">
  <div class="stack">
    <!-- Two groups. On a phone they dissolve into one list, with the start controls moved last. -->
    <div class="group">
    <section class="panel invite">
      <p class="dim">ชวนเพื่อนด้วยรหัสห้องนี้</p>
      <div class="bigcode" aria-label="รหัสห้อง {room.code}">{room.code}</div>
      <button class="btn small" onclick={invite}>ส่งลิงก์ให้เพื่อน</button>
    </section>

    {#if isHost}
      <section class="panel go">
        <div class="size">
          <span>ไพ่คนละ</span>
          <span class="stepper">
            <button class="btn small" aria-label="ลดจำนวนไพ่" disabled={room.handSize <= 4} onclick={() => send({ t: 'size', n: room.handSize - 1 })}>−</button>
            <b>{room.handSize}</b>
            <button class="btn small" aria-label="เพิ่มจำนวนไพ่" disabled={room.handSize >= 10} onclick={() => send({ t: 'size', n: room.handSize + 1 })}>+</button>
            <span>ใบ</span>
          </span>
        </div>
        <button class="btn fill" disabled={!enough} onclick={() => send({ t: 'start' })}>เริ่มรอบ</button>
        <p class="hint center">
          {enough ? `${nameOf(room.judge)} จะเป็นคนรู้กฎ อีก ${seated.length - 1} คนลงไพ่` : 'ต้องมีผู้เล่นอย่างน้อย 2 คน รอเพื่อนเข้าห้องก่อน'}
        </p>
      </section>
    {:else}
      <section class="panel wait go" role="status">
        <p><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>รอ {nameOf(room.host)} เริ่มรอบ</p>
        <p class="hint">ไพ่คนละ {room.handSize} ใบ {nameOf(room.judge)} เป็นคนรู้กฎ</p>
        {#if !hostOnline}
          <button class="btn" onclick={() => send({ t: 'claimHost' })}>หัวห้องหลุดไปแล้ว ขอเป็นหัวห้องแทน</button>
        {/if}
      </section>
    {/if}
    </div>
    <div class="group">
    <section class="panel">
      <h2 class="head">ผู้เล่น <span class="count">{seated.length} คน</span></h2>
      {#if isHost}<p class="hint">แตะที่คนเพื่อเลือกคนรู้กฎ</p>{/if}
      <ul class="seats">
        {#each seated as p (p.id)}
          <li>
            {#if isHost && p.id !== room.judge}
              <!-- The host taps a seat to hand the judge seat to that person. -->
              <button class="pick" aria-label="ให้ {p.name} เป็นคนรู้กฎ" onclick={() => send({ t: 'judge', id: p.id })}>{@render person(p)}</button>
            {:else}
              {@render person(p)}
            {/if}
          </li>
        {/each}
        {#if me?.watch}
          <!-- A free seat: an observer taps it to play again. -->
          <li>
            <button class="seat" aria-label="เข้าเล่น" onclick={() => send({ t: 'watch', on: false })}>+</button>
            <span class="who dim">เข้าเล่น</span>
          </li>
        {/if}
      </ul>
    </section>

    <section class="panel">
      <h2 class="head">ผู้ชม <span class="count">{watching.length}/{MAX_WATCHERS} คน</span></h2>
      <p class="hint">{me?.watch ? 'คุณดูเฉยๆ ไม่ได้ไพ่ แตะ + ในแถวผู้เล่นเพื่อกลับมาเล่น' : 'อยากดูเฉยๆ แตะ + เพื่อนั่งเป็นผู้ชม'}</p>
      <!-- One circle per observer seat. A free one shows a plus: tap it to watch without playing. -->
      <ul class="seats">
        {#each watching as p (p.id)}
          <li>{@render person(p)}</li>
        {/each}
        {#each { length: free } as _}
          <li>
            {#if me && !me.watch}
              <button class="seat" aria-label="เข้าเป็นผู้ชม" onclick={() => send({ t: 'watch', on: true })}>+</button>
            {:else}
              <span class="seat" aria-hidden="true"></span>
            {/if}
          </li>
        {/each}
      </ul>
    </section>

    </div>
  </div>
</main>

<style>
  .group { display: contents; }
  .go { order: 1; }
  /* Desktop: invite and start on the left, the seats on the right. */
  @media (min-width: 900px) {
    .group { display: flex; flex-direction: column; gap: 14px; }
    .go { order: 0; }
  }
  .invite { align-items: center; text-align: center; gap: 6px; }
  .invite .btn { margin-top: 10px; }
  .bigcode { font-family: var(--display); font-size: clamp(3.5rem, 20vw, 5rem); line-height: 1; letter-spacing: .1em; margin-right: -.1em; }
  .size { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .stepper { display: inline-flex; align-items: center; gap: 12px; }
  .stepper b { font-family: var(--display); font-weight: 700; font-size: 1.5rem; min-width: 1.4em; text-align: center; }
  .head { font-size: 1.0625rem; display: flex; align-items: baseline; gap: 8px; }
  .count { font-family: var(--body); font-weight: 400; font-size: .875rem; color: var(--chalk-dim); }
  .hint { font-size: .875rem; color: var(--chalk-dim); }
  .center { text-align: center; }
  .wait { align-items: center; text-align: center; gap: 4px; }
  /* Three dots that take turns to light up while waiting. */
  .dots { display: inline-flex; gap: 4px; margin-right: 8px; }
  .dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--chalk); animation: blink 1.2s infinite both; }
  .dots i:nth-child(2) { animation-delay: .2s; }
  .dots i:nth-child(3) { animation-delay: .4s; }
  @keyframes blink { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .dots i { animation: none; } }
  /* Seats, for players and observers alike: rows of five circles with the name underneath. */
  .seats { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px 8px; }
  .seats li, .pick { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; }
  .pick { width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; }
  .seat {
    width: 52px; height: 52px; border-radius: 50%; padding: 0;
    display: grid; place-items: center;
    border: 1.5px dashed var(--chalk-line); background: transparent;
    color: var(--chalk-dim); font-family: var(--display); font-size: 1.75rem; line-height: 1;
  }
  .seat.taken { border: 0; } /* the picture has its own ring */
  .seat.mine { box-shadow: 0 0 0 2px var(--chalk); }
  .seat.is-judge { box-shadow: 0 0 0 3px var(--accent); }
  .seat :global(.avatar) { width: 100%; height: 100%; }
  .who { max-width: 100%; font-size: .8125rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seats .tag { font-size: .6875rem; padding: 1px 7px; }
</style>
