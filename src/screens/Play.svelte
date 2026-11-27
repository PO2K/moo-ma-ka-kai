<!--
  A round in progress.

  Two interchangeable boards share the same actions:
  - 3D (default): a three.js table — pile, pending card, opponents and your hand are all in the scene.
  - 2D: the original DOM board, used if WebGL is unavailable or the player prefers it.
  The ledge at the bottom holds the status line and the buttons for your role.
-->
<script lang="ts">
  import type { View } from '../../shared/protocol';
  import Card from '../lib/Card.svelte';
  import MiniCard from '../lib/MiniCard.svelte';
  import { cardLabel } from '../lib/cards';
  import { game, nameOf, send, toast } from '../lib/game.svelte';
  import { store } from '../lib/storage';

  let { room }: { room: View } = $props();

  const turnId = $derived(room.order[room.turn]);
  const iJudge = $derived(room.judge === room.me);
  const iPlay = $derived(room.order.includes(room.me));
  const pending = $derived(room.pending);
  /** It is my turn and nothing is waiting for a verdict. */
  const canPick = $derived(turnId === room.me && !pending);
  const recentPile = $derived(room.pile.slice(-5));
  const recentLog = $derived(room.log.slice(-6).reverse());

  const status = $derived(
    iJudge ? (pending ? `${nameOf(pending.u)} ลง ${cardLabel(pending.c)}` : `รอ ${nameOf(turnId)} ลงไพ่`)
    : !iPlay ? 'รอบนี้เริ่มไปแล้ว คุณจะได้เล่นรอบถัดไป'
    : pending?.u === room.me ? 'รอคนรู้กฎตัดสิน'
    : canPick ? 'ตาคุณแล้ว เลือกไพ่ 1 ใบ'
    : `ตาของ ${nameOf(turnId)}`,
  );

  /* ---------- 2D / 3D switch (remembered per device) ---------- */

  let use3d = $state(store.get('knr-view') !== '2d');

  function setMode(next3d: boolean) {
    use3d = next3d;
    store.set('knr-view', next3d ? '3d' : '2d');
  }

  function on3dFail() {
    use3d = false; // not stored: try 3D again next visit
    toast('เครื่องนี้เปิดโต๊ะ 3D ไม่ได้ ใช้มุมมอง 2D แทน');
  }

  /* ---------- Verdict stamp: flashes over the 3D table when the judge rules ---------- */

  let stamp = $state<{ ok: boolean; text: string } | null>(null);
  let stampTimer: ReturnType<typeof setTimeout> | undefined;
  let hadPending = false; // plain variable: previous value, not reactive state

  $effect(() => {
    const now = !!room.pending;
    const last = room.log.at(-1);
    if (hadPending && !now && last) {
      stamp = { ok: last.ok, text: `${nameOf(last.u)} ${last.ok ? 'ผ่าน' : 'ไม่ผ่าน'}` };
      clearTimeout(stampTimer);
      stampTimer = setTimeout(() => (stamp = null), 1600);
    }
    hadPending = now;
  });

  /* ---------- Actions ---------- */

  function pick(card: string) {
    if (canPick) game.sel = game.sel === card ? null : card;
  }

  function play() {
    if (!game.sel) return;
    send({ t: 'play', c: game.sel });
    game.sel = null;
  }

  function endRound() {
    if (confirm('จบรอบและเฉลยโจทย์ใช่ไหม')) send({ t: 'end' });
  }

  function cancelRound() {
    if (confirm('ยกเลิกรอบนี้แล้วกลับไปหน้ารวมคนใช่ไหม')) send({ t: 'lobby' });
  }
</script>

<!-- Only the judge's view carries `rule`; the server never sends it to anyone else. -->
{#snippet slate()}
  {#if iJudge && room.rule}
    <div class="slate">
      <p class="where">{room.rule.at === 'card' ? 'โจทย์ลับ ดูที่ไพ่ที่ลง' : 'โจทย์ลับ ดูที่คนลงไพ่'}</p>
      <p class="rule">{room.rule.t}</p>
      <div class="row tools">
        {#if room.fresh}
          <button class="btn small" onclick={() => send({ t: 'reroll' })}>สุ่มโจทย์ใหม่</button>
        {/if}
        <button class="btn small" onclick={() => send({ t: 'skip' })}>ข้ามตานี้</button>
        <button class="btn small" onclick={endRound}>จบรอบ</button>
      </div>
    </div>
  {/if}
{/snippet}

{#snippet boardLinks()}
  <div class="links">
    <button class="linkbtn" onclick={() => setMode(!use3d)}>{use3d ? 'มุมมอง 2D' : 'มุมมอง 3D'}</button>
    {#if !iJudge && room.host === room.me}
      <button class="linkbtn" onclick={cancelRound}>ยกเลิกรอบนี้</button>
    {/if}
  </div>
{/snippet}

{#if use3d}
  <!-- ============ 3D board ============ -->
  <main class="main3d">
    <div class="above">
      {@render slate()}
      {@render boardLinks()}
    </div>

    <div class="stage">
      {#await import('../lib/Table3D.svelte')}
        <p class="dim loading">กำลังจัดโต๊ะ…</p>
      {:then { default: Table3D }}
        <Table3D {room} sel={game.sel} onpick={pick} onfail={on3dFail} />
      {:catch}
        <p class="dim loading">โหลดโต๊ะ 3D ไม่สำเร็จ ลองสลับเป็นมุมมอง 2D</p>
      {/await}

      {#if stamp}
        <div class="stamp" class:ok={stamp.ok} role="status">{stamp.text}</div>
      {/if}
    </div>

    <!-- The canvas is not reachable by keyboard or screen reader, so mirror the hand as hidden buttons. -->
    {#if iPlay}
      <div class="sr-only">
        {#each room.hand as c (c)}
          <button aria-pressed={game.sel === c} disabled={!canPick} onclick={() => pick(c)}>{cardLabel(c)}</button>
        {/each}
      </div>
    {/if}
  </main>
{:else}
  <!-- ============ 2D board ============ -->
  <main class="scroll">
    <div class="stack">
      <!-- Everyone's card count; the current turn is highlighted. -->
      <div class="chips">
        <span class="chip judge">{nameOf(room.judge)} รู้กฎ</span>
        {#each room.order as id (id)}
          <span class="chip" class:turn={id === turnId}>
            {nameOf(id)}{id === room.me ? ' (คุณ)' : ''}<b>{room.counts[id] ?? 0}</b>
          </span>
        {/each}
      </div>

      {@render slate()}

      <div>
        <h2 class="sec">ไพ่ที่ผ่านแล้ว ใบล่าสุดอยู่ขวาสุด</h2>
        <div class="pile">
          {#each recentPile as c, i (c)}
            {@const latest = i === recentPile.length - 1}
            <Card id={c} size={latest ? 'lg' : 'sm'} old={!latest} />
          {/each}
        </div>
      </div>

      {#if pending}
        <div class="pending">
          <Card id={pending.c} />
          <p>{nameOf(pending.u)} ลงใบนี้ รอคนรู้กฎตัดสิน</p>
        </div>
      {/if}

      {#if recentLog.length}
        <div>
          <h2 class="sec">ที่ลงไปล่าสุด</h2>
          <ul class="log">
            {#each recentLog as entry}
              <li>
                <span class="who">{nameOf(entry.u)}</span>
                <MiniCard id={entry.c} />
                <span class={entry.ok ? 'v-ok' : 'v-no'}>{entry.ok ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {@render boardLinks()}
    </div>
  </main>
{/if}

<!-- ============ Ledge: status and the buttons for your role ============ -->
<footer class="ledge">
  <p class="status">{status}</p>

  {#if iJudge}
    <div class="actions">
      <button class="btn no" disabled={!pending} onclick={() => send({ t: 'verdict', ok: false })}>ไม่ผ่าน</button>
      <button class="btn ok" disabled={!pending} onclick={() => send({ t: 'verdict', ok: true })}>ผ่าน</button>
    </div>
  {:else if iPlay}
    {#if !use3d}
      <div class="hand">
        {#each room.hand as c (c)}
          <Card id={c} selected={game.sel === c} onclick={() => pick(c)} />
        {/each}
      </div>
    {/if}
    <div class="actions">
      <button class="btn ink fill" disabled={!canPick || !game.sel} onclick={play}>
        {game.sel && canPick ? `ลง ${cardLabel(game.sel)}` : 'ลงไพ่'}
      </button>
    </div>
  {/if}
</footer>

<style>
  /* ---------- Shared ---------- */
  .tools { margin-top: 10px; }
  .links { display: flex; gap: 18px; }

  /* ---------- 3D board ---------- */
  .main3d { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .above { padding: 8px 18px 0; display: flex; flex-direction: column; gap: 6px; }
  .above :global(.slate) { padding: 10px 14px; }
  .above :global(.slate .rule) { font-size: 1.0625rem; }
  .stage {
    position: relative; flex: 1; min-height: 220px; overflow: hidden;
    background: radial-gradient(90% 70% at 50% 45%, transparent 30%, var(--board-deep) 100%);
  }
  .loading { position: absolute; inset: 0; display: grid; place-items: center; }

  .stamp {
    position: absolute; left: 50%; top: 38%; transform: translate(-50%, -50%) rotate(-6deg);
    padding: 6px 22px; border: 4px solid var(--no); border-radius: 14px; color: var(--no);
    background: var(--board-deep);
    font-family: var(--display); font-size: clamp(1.5rem, 8vw, 2.5rem); white-space: nowrap;
    pointer-events: none; animation: stamp .22s ease-out;
  }
  .stamp.ok { border-color: var(--ok); color: var(--ok); }
  @keyframes stamp {
    from { transform: translate(-50%, -50%) rotate(-6deg) scale(1.6); opacity: 0; }
  }

  .sr-only {
    position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip-path: inset(50%); white-space: nowrap;
  }

  /* ---------- 2D board ---------- */
  .chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; }
  .chip {
    flex: none; padding: 4px 12px; border-radius: 12px; border: 1.5px solid var(--chalk-line);
    font-size: .875rem; white-space: nowrap;
  }
  .chip b { font-family: var(--display); font-weight: 700; margin-left: 6px; }
  .chip.turn { border: 2px solid var(--chalk); background: rgba(244, 241, 230, .12); }
  .chip.judge { border-color: var(--c-yellow); color: var(--c-yellow); }

  .pile { display: flex; align-items: flex-end; gap: 8px; min-height: 134px; overflow-x: auto; padding: 4px 2px 8px; }

  .pending {
    display: flex; align-items: center; gap: 14px; padding: 12px;
    border: 2px dashed var(--chalk); border-radius: 16px;
  }
  .pending :global(.card) { animation: drop .28s ease-out; }
  @keyframes drop {
    from { transform: translateY(-26px) rotate(-8deg); opacity: 0; }
  }

  .log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .log li { display: flex; align-items: center; gap: 10px; font-size: .9375rem; }
  .who { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .v-ok { color: var(--ok); font-weight: 600; white-space: nowrap; }
  .v-no { color: var(--no); font-weight: 600; white-space: nowrap; }

  @media (prefers-reduced-motion: reduce) {
    .pending :global(.card), .stamp { animation: none; }
  }

  /* ---------- The wooden ledge ---------- */
  .ledge {
    flex: none; background: var(--ledge); color: var(--ledge-ink);
    border-top: 5px solid var(--ledge-edge);
    padding: 10px 14px 14px;
    box-shadow: 0 -6px 14px rgba(0, 0, 0, .25);
  }
  .status { font-weight: 600; margin-bottom: 6px; }
  .hand { display: flex; gap: 6px; overflow-x: auto; padding: 16px 4px 8px; }
  .actions { display: flex; gap: 10px; margin-top: 6px; }
  .actions .btn { flex: 1; }
</style>
