<!--
  A round in progress.

  Two interchangeable boards share the same actions:
  - 3D (default): a three.js table — pile, pending card, opponents and your hand are all in the scene.
  - 2D: the original DOM board, used if WebGL is unavailable or the player prefers it.
  The ledge at the bottom holds the status line and the buttons for your role.

  On a desktop-width window (900px and up) a side panel joins the board: players,
  observers and recent plays. Things the panel shows are then hidden on the board
  (the `narrow` class), so nothing appears twice.
-->
<script lang="ts">
  import type { LogEntry, View } from '../../shared/protocol';
  import Avatar from '../lib/Avatar.svelte';
  import Card from '../lib/Card.svelte';
  import MiniCard from '../lib/MiniCard.svelte';
  import PileAll from '../lib/PileAll.svelte';
  import { cardLabel } from '../lib/cards';
  import { game, nameOf, send, toast } from '../lib/game.svelte';
  import { store } from '../lib/storage';
  import { latestSet, watchersOf } from '../lib/table';

  let { room }: { room: View } = $props();

  const turnId = $derived(room.order[room.turn]);
  const iJudge = $derived(room.judge === room.me);
  const iPlay = $derived(room.order.includes(room.me));
  const pending = $derived(room.pending);
  /** A "no playable card" claim is waiting for the judge. */
  const challenge = $derived(pending?.k === 'challenge' ? pending : null);
  /** It is my turn and nothing is waiting for a verdict. */
  const canPick = $derived(turnId === room.me && !pending);
  const recentPile = $derived(room.pile.slice(-5));
  const recentLog = $derived(room.log.slice(-6).reverse());
  const sideLog = $derived(room.log.slice(-8).reverse());
  /** The cards accepted most recently: the ones the next play is measured against. */
  const latest = $derived(latestSet(room));
  const watchers = $derived(watchersOf(room));
  const isOn = (id: string) => room.players.find((p) => p.id === id)?.on ?? false;
  /** Who must act now: the one naming the rule, the judge while something awaits a ruling, else the player to move. */
  const activeId = $derived(room.guess ? room.guess.who : room.pending ? room.judge : room.order[room.turn]);

  /** Someone has emptied their hand and the rule is being guessed. */
  const guess = $derived(room.guess);
  const myGuess = $derived(guess?.who === room.me);

  const status = $derived(
    guess ? (
      myGuess ? (guess.out.includes(room.me) ? 'วนกลับมาที่คุณแล้ว ทายกฎอีกครั้ง' : 'ตาคุณทายแล้ว กฎลับคือข้อไหน')
      : guess.out.length ? `${nameOf(guess.out[guess.out.length - 1])} ทายผิด ตอนนี้ ${nameOf(guess.who)} กำลังทาย`
      : `${nameOf(guess.who)} ลงหมดมือแล้ว กำลังทายกฎ`)
    : iJudge ? (
      challenge ? `${nameOf(challenge.u)} บอกว่าไม่มีใบลงได้ ถ้ามี เลือกใบที่ลงได้ให้ 1 ใบ`
      : pending ? `${nameOf(pending.u)} ลง ${pending.c.map(cardLabel).join(' → ')}`
      : `รอ ${nameOf(turnId)} ลงไพ่`)
    : !iPlay ? (room.players.find((p) => p.id === room.me)?.watch ? 'คุณเป็นผู้ชม' : 'รอบนี้คุณเป็นผู้ชม จะได้เล่นรอบถัดไป')
    : pending?.u === room.me ? (challenge ? 'หงายไพ่ทั้งมือแล้ว รอคนรู้กฎตัดสิน' : 'รอคนรู้กฎตัดสิน')
    : challenge ? `${nameOf(challenge.u)} บอกว่าไม่มีใบลงได้ หงายไพ่ทั้งมือให้ดู`
    : canPick ? 'ตาคุณแล้ว แตะไพ่ตามลำดับที่จะลง กี่ใบก็ได้'
    : `ตาของ ${nameOf(turnId)}`,
  );

  /* ---------- The server's own check of the rule, shown to the judge only ---------- */

  const auto = $derived(iJudge ? room.auto : null);
  /** Pending run: position (from 1) of the first card that breaks the rule, 0 if every card passes. */
  const firstBad = $derived(auto && pending?.k === 'play' ? auto.indexOf(false) + 1 : 0);
  /** Challenge: the cards in the shown hand that do fit. */
  const fitting = $derived(auto && challenge ? room.shown.filter((_, i) => auto[i]) : []);
  const autoNote = $derived(
    !auto || !pending ? ''
    : challenge ? (fitting.length ? `ระบบตรวจ: มี ${fitting.length} ใบลงได้` : 'ระบบตรวจ: ไม่มีใบลงได้')
    : !firstBad ? (pending.c.length > 1 ? 'ระบบตรวจ: ผ่านทุกใบ' : 'ระบบตรวจ: ผ่าน')
    : pending.c.length > 1 ? `ระบบตรวจ: ไม่ผ่านที่ใบที่ ${firstBad} (${cardLabel(pending.c[firstBad - 1])})`
    : 'ระบบตรวจ: ไม่ผ่าน',
  );

  /** Ask before sending a verdict that disagrees with the check. The judge keeps the final say. */
  function sure(agrees: boolean): boolean {
    return !auto || agrees || confirm(`${autoNote}\nไม่ตรงกับที่คุณกด ยืนยันตามที่กดใช่ไหม`);
  }

  function verdict(ok: boolean) {
    if (sure(ok === !firstBad)) send({ t: 'verdict', ok });
  }

  /** What a log entry (or the verdict stamp) says about the outcome. */
  function outcome(e: LogEntry): string {
    if (e.k === 'guess') return 'ทายกฎผิด';
    if (e.k === 'challenge') return e.ok ? 'ไม่มีใบลงได้จริง ได้มือใหม่น้อยลง 1 ใบ' : 'มีใบลงได้ จั่วคืน 1 ใบ';
    return e.ok ? 'ผ่าน' : 'ไม่ผ่าน';
  }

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
      stamp = { ok: last.ok, text: `${nameOf(last.u)} ${outcome(last)}` };
      clearTimeout(stampTimer);
      stampTimer = setTimeout(() => (stamp = null), 1600);
    }
    hadPending = now;
  });

  /** The "every accepted card" sheet is open. */
  let showAll = $state(false);

  /* ---------- Actions ---------- */

  /** Tap to add a card to the end of the run; tap again to take it out. */
  function pick(card: string) {
    if (!canPick) return;
    game.sel = game.sel.includes(card) ? game.sel.filter((c) => c !== card) : [...game.sel, card];
  }

  function play() {
    if (!game.sel.length) return;
    send({ t: 'play', c: game.sel });
    game.sel = [];
  }

  function challengeJudge() {
    if (!confirm('หงายไพ่ทั้งมือให้ทุกคนดูใช่ไหม ถ้าไม่มีใบลงได้จริง คุณจะได้มือใหม่ที่น้อยลง 1 ใบ ถ้ามีใบลงได้ คนรู้กฎจะลงให้ 1 ใบ แล้วคุณจั่วคืน 1 ใบ')) return;
    send({ t: 'challenge' });
    game.sel = [];
  }

  /* ---------- Judge answering a challenge ---------- */

  /** Card from the challenger's hand that the judge will play for them. */
  let fit = $state<string | null>(null);
  $effect(() => {
    if (fit && !room.shown.includes(fit)) fit = null;
  });

  function resolve(card: string | null) {
    if (!sure(card === null ? fitting.length === 0 : fitting.includes(card))) return;
    send({ t: 'resolve', c: card });
    fit = null;
  }

  function guessRule(i: number) {
    send({ t: 'guess', i });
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
      <p class="where">โจทย์ลับ ดูที่ไพ่ที่ลง</p>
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

<!-- Phones only (the desktop panel lists observers). Shares the row of links, to take as little height from the 3D table as it can. -->
{#snippet watcherLine()}
  {#if watchers.length}
    <ul class="watchers narrow" aria-label="ผู้ชม">
      <li class="dim">ผู้ชม</li>
      {#each watchers as p (p.id)}
        <li><Avatar />{p.name}{p.id === room.me ? ' (คุณ)' : ''}{p.on ? '' : ' (หลุด)'}</li>
      {/each}
    </ul>
  {/if}
{/snippet}

<!-- `pictures`: draw the cards themselves (desktop panel), not their names (the tighter phone log). -->
{#snippet logRow(entry: LogEntry, pictures = false)}
  <li>
    <span class="who">{nameOf(entry.u)}</span>
    <span class="cards">
      {#if entry.k === 'challenge'}<span class="dim">หงายมือ</span>{/if}
      {#each entry.c as c (c)}{#if pictures}<Card id={c} size="xs" />{:else}<MiniCard id={c} />{/if}{/each}
    </span>
    <span class={entry.ok ? 'v-ok' : 'v-no'}>{outcome(entry)}</span>
  </li>
{/snippet}

{#snippet boardLinks()}
  <div class="links">
    <button class="linkbtn" onclick={() => (showAll = true)}>ดูไพ่ที่ผ่านทั้งหมด ({room.all.length})</button>
    <button class="linkbtn" onclick={() => setMode(!use3d)}>{use3d ? 'มุมมอง 2D' : 'มุมมอง 3D'}</button>
    {#if !iJudge && room.host === room.me}
      <button class="linkbtn" onclick={cancelRound}>ยกเลิกรอบนี้</button>
    {/if}
    {@render watcherLine()}
  </div>
{/snippet}

<div class="play-screen">
<div class="cols">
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
          <button aria-pressed={game.sel.includes(c)} disabled={!canPick} onclick={() => pick(c)}>{cardLabel(c)}</button>
        {/each}
      </div>
    {/if}
  </main>
{:else}
  <!-- ============ 2D board ============ -->
  <main class="scroll">
    <div class="stack">
      <!-- Everyone's card count; the current turn is highlighted. -->
      <div class="chips narrow">
        <span class="chip judge">{nameOf(room.judge)} รู้กฎ</span>
        <span class="chip">กองจั่ว<b>{room.deck}</b></span>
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
            {@const top = i === recentPile.length - 1}
            <Card id={c} size={top ? 'lg' : 'sm'} old={!top && !latest.includes(c)} latest={latest.includes(c)} />
          {/each}
        </div>
      </div>

      {#if challenge}
        <div class="pending">
          <p>
            {nameOf(challenge.u)} บอกว่าไม่มีใบลงได้ ไพ่ทั้งมือหงายอยู่ด้านล่าง รอคนรู้กฎตัดสิน
          </p>
        </div>
      {:else if pending}
        <div class="pending">
          <div class="run">
            {#each pending.c as c (c)}
              <Card id={c} size={pending.c.length > 1 ? 'sm' : 'md'} />
            {/each}
          </div>
          <p>
            {nameOf(pending.u)} ลง{pending.c.length > 1 ? `${pending.c.length} ใบ เรียงจากซ้ายไปขวา` : 'ใบนี้'}
            รอคนรู้กฎตัดสิน
          </p>
        </div>
      {/if}

      {#if recentLog.length}
        <div class="narrow">
          <h2 class="sec">ที่ลงไปล่าสุด</h2>
          <ul class="log">
            {#each recentLog as entry}
              {@render logRow(entry)}
            {/each}
          </ul>
        </div>
      {/if}

      {@render boardLinks()}
    </div>
  </main>
{/if}

  <!-- ============ Side panel (desktop only) ============ -->
  <aside class="side" aria-label="ผู้เล่นและไพ่ที่ลงไปแล้ว">
    <section>
      <h2 class="sec">ผู้เล่น</h2>
      <ul class="roster">
        {#each room.order as id (id)}
          <li class:turn={id === activeId} aria-current={id === activeId ? 'true' : undefined}>
            <span class="mark" aria-hidden="true">{id === activeId ? '▶' : ''}</span>
            <span class="who">{nameOf(id)}{id === room.me ? ' (คุณ)' : ''}</span>
            {#if !isOn(id)}<span class="tag plain">หลุด</span>{/if}
            <span class="count">{room.counts[id] ?? 0} ใบ</span>
          </li>
        {/each}
        <li class:turn={room.judge === activeId} aria-current={room.judge === activeId ? 'true' : undefined}>
          <span class="mark" aria-hidden="true">{room.judge === activeId ? '▶' : ''}</span>
          <span class="who">{nameOf(room.judge)}{iJudge ? ' (คุณ)' : ''}</span>
          {#if !isOn(room.judge)}<span class="tag plain">หลุด</span>{/if}
          <span class="tag">คนรู้กฎ</span>
        </li>
        <li class="dim">
          <span class="mark" aria-hidden="true"></span>
          <span class="who">กองจั่ว</span>
          <span class="count">{room.deck} ใบ</span>
        </li>
      </ul>
    </section>

    {#if watchers.length}
      <section>
        <h2 class="sec">ผู้ชม</h2>
        <ul class="roster">
          {#each watchers as p (p.id)}
            <li>
              <Avatar />
              <span class="who">{p.name}{p.id === room.me ? ' (คุณ)' : ''}</span>
              {#if !p.on}<span class="tag plain">หลุด</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section>
      <h2 class="sec">ที่ลงไปล่าสุด</h2>
      {#if sideLog.length}
        <ul class="log">
          {#each sideLog as entry}
            {@render logRow(entry, true)}
          {/each}
        </ul>
      {:else}
        <p class="dim">ยังไม่มีใครลงไพ่</p>
      {/if}
    </section>
  </aside>
</div>

{#if showAll}
  <PileAll cards={room.all} onclose={() => (showAll = false)} />
{/if}

<!-- ============ Ledge: status and the buttons for your role ============ -->
<footer class="ledge">
  <p class="status">{status}</p>
  {#if autoNote}<p class="auto">{autoNote}</p>{/if}

  {#if guess}
    {#if myGuess}
      <!-- Three rules, one of them real. The pick goes to the server; nobody else sees which one it was. -->
      <div class="opts">
        {#each guess.opts as text, i (i)}
          <button class="btn" onclick={() => guessRule(i)}>{text}</button>
        {/each}
      </div>
    {/if}
  {:else if iJudge && challenge}
    <!-- The challenger's whole hand. Everyone sees it; only the judge can pick from it. -->
    <div class="hand">
      {#each room.shown as c (c)}
        <div class="shown">
          <Card id={c} selected={fit === c} onclick={() => (fit = fit === c ? null : c)} />
          {#if auto}<span class="tag" class:yes={fitting.includes(c)}>{fitting.includes(c) ? 'ลงได้' : 'ไม่ได้'}</span>{/if}
        </div>
      {/each}
    </div>
    <div class="actions">
      <button class="btn no" onclick={() => resolve(null)}>ไม่มีใบลงได้จริง</button>
      <button class="btn ok" disabled={!fit} onclick={() => resolve(fit)}>
        {fit ? `ลง ${cardLabel(fit)} ให้` : 'เลือกใบที่ลงได้'}
      </button>
    </div>
  {:else if challenge && challenge.u !== room.me}
    <!-- Everyone else looks at the open hand while the judge decides. -->
    <div class="hand">
      {#each room.shown as c (c)}<Card id={c} size="sm" />{/each}
    </div>
  {:else if iJudge}
    <div class="actions">
      <button class="btn no" disabled={!pending} onclick={() => verdict(false)}>ไม่ผ่าน</button>
      <button class="btn ok" disabled={!pending} onclick={() => verdict(true)}>
        {pending && pending.c.length > 1 ? 'ผ่านทุกใบ' : 'ผ่าน'}
      </button>
    </div>
  {:else if iPlay}
    {#if !use3d}
      <div class="hand">
        {#each room.hand as c (c)}
          <Card id={c} selected={game.sel.includes(c)} onclick={() => pick(c)} />
        {/each}
      </div>
    {/if}
    {#if canPick && game.sel.length > 1}
      <!-- The order matters: each card is checked against the one before it. -->
      <p class="order">
        ลำดับที่จะลง
        {#each game.sel as c, i (c)}
          {#if i}<span aria-hidden="true">→</span>{/if}
          <MiniCard id={c} />
        {/each}
      </p>
    {/if}
    <div class="actions">
      <button class="btn" disabled={!canPick} onclick={challengeJudge}>ไม่มีใบลงได้</button>
      <button class="btn ink fill" disabled={!canPick || !game.sel.length} onclick={play}>
        {!canPick || !game.sel.length ? 'ลงไพ่'
          : game.sel.length === 1 ? `ลง ${cardLabel(game.sel[0])}`
          : `ลง ${game.sel.length} ใบ`}
      </button>
    </div>
  {/if}
</footer>
</div>

<style>
  /* ---------- Shared ---------- */
  .play-screen { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .cols { flex: 1; min-height: 0; display: flex; }
  .cols > main { min-width: 0; }
  .watchers {
    list-style: none; margin: 0; padding: 0;
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: .875rem;
  }
  .watchers li { display: flex; align-items: center; gap: 5px; }
  .tools { margin-top: 10px; }
  .links { display: flex; gap: 18px; flex-wrap: wrap; align-items: center; }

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
  .chip.judge { border-color: var(--accent); color: var(--accent); }

  .pile { display: flex; align-items: flex-end; gap: 8px; min-height: 158px; overflow-x: auto; padding: 14px; }

  .pending {
    display: flex; align-items: center; gap: 14px; padding: 12px;
    border: 2px dashed var(--chalk); border-radius: 16px;
  }
  .pending :global(.card) { animation: drop .28s ease-out; }
  .run { display: flex; gap: 6px; flex: none; max-width: 60%; overflow-x: auto; padding: 4px 2px; }
  .cards { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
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
    /* Above the 3D stage: on a short phone the stage's minimum height pushes it down over the ledge. */
    position: relative; z-index: 1;
    flex: none; background: var(--ledge); color: var(--ledge-ink);
    border-top: 5px solid var(--ledge-edge);
    padding: 10px 14px 14px;
    box-shadow: 0 -6px 14px rgba(0, 0, 0, .25);
  }
  .status { font-weight: 600; margin-bottom: 6px; }
  .hand { display: flex; gap: 6px; overflow-x: auto; padding: 16px 4px 8px; }
  .actions { display: flex; gap: 10px; margin-top: 6px; }
  .actions .btn { flex: 1; }
  .actions .btn.fill { flex: 2; }
  .opts { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
  .opts .btn { text-align: left; white-space: normal; height: auto; padding-top: 10px; padding-bottom: 10px; }
  .auto { font-size: .875rem; margin-bottom: 4px; }
  .shown { flex: none; display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .tag { font-size: .75rem; opacity: .6; }
  .tag.yes { font-weight: 700; opacity: 1; }
  .order { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: .875rem; margin-top: 4px; }

  /* ---------- Side panel: hidden on phones, a right-hand column on desktop ---------- */
  .side { display: none; }
  .roster { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .roster li {
    display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 2px 10px;
    border: 1.5px solid transparent; border-radius: 12px; font-size: .9375rem;
  }
  .roster li.turn { border-color: var(--chalk); background: rgba(244, 243, 255, .12); }
  .mark { flex: none; width: 1em; font-size: .75rem; }
  .count { font-family: var(--display); font-weight: 700; white-space: nowrap; }
  /* The `.tag` rule above shrinks and dims the ledge's "fits / does not fit" pills; the panel's tags keep the global look. */
  .roster .tag { font-size: .8125rem; opacity: 1; }
  /* The panel is narrow: name and outcome share a line, the cards go on the next, and a long outcome wraps. */
  .side .log li { flex-wrap: wrap; align-items: flex-start; gap: 2px 10px; }
  .side .log .who { flex: 1 1 40%; }
  .side .log .v-ok, .side .log .v-no { flex: 0 1 auto; max-width: 60%; white-space: normal; text-align: right; }
  .side .log .cards { order: 3; flex-basis: 100%; justify-content: flex-start; gap: 6px; padding: 2px 0 6px; }

  @media (min-width: 900px) {
    .side {
      flex: none; width: 300px; overflow-y: auto;
      display: flex; flex-direction: column; gap: 20px;
      padding: 14px 18px 18px; border-left: 1.5px dashed var(--chalk-line);
    }
    .narrow { display: none; }
  }
</style>
