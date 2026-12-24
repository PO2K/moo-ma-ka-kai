<!-- Landing screen: say who you are, then join a friend's room by code or open a new one. -->
<script lang="ts">
  import Card from '../lib/Card.svelte';
  import HowTo from '../lib/HowTo.svelte';
  import { codeFromHash, commitName, createRoom, enterRoom, game, toast } from '../lib/game.svelte';

  let name = $state(game.name);
  let code = $state(codeFromHash());
  let nameInput: HTMLInputElement;
  /** Tried to go on without a nickname: say so next to the field. */
  let noName = $state(false);
  /** Came in through a friend's link: joining that room is the main thing to do. */
  const invited = /^\d{4}$/.test(codeFromHash());
  const codeOk = $derived(/^\d{4}$/.test(code.trim()));

  /** Returns true when the nickname is usable; otherwise focuses the field. */
  function ready(): boolean {
    if (commitName(name)) return true;
    noName = true;
    nameInput.focus();
    return false;
  }

  function create() {
    if (ready()) createRoom();
  }

  function join() {
    const c = code.trim();
    if (!/^\d{4}$/.test(c)) return toast('รหัสห้องเป็นตัวเลข 4 หลัก');
    if (ready()) enterRoom(c);
  }
</script>

<main class="scroll home two-col">
  <div class="stack">
    <header class="hero">
      <div class="fan" aria-hidden="true">
        <Card id="003" /><Card id="115" /><Card id="221" /><Card id="334" />
      </div>
      <h1>คิดแต่ไม่ถึง</h1>
      <p class="lead">เกมไพ่ทายกฎลับ เล่นกับเพื่อนบนมือถือ ไม่ต้องติดตั้งอะไร</p>
      <ul class="facts">
        <li>2-12 คน</li>
        <li>เล่นในเบราว์เซอร์</li>
        <li>ไม่ต้องสมัคร</li>
      </ul>
    </header>

    <!-- The two steps: the right-hand column on desktop. -->
    <div class="stack steps">
    <section class="panel">
      <h2 class="step"><span class="n">1</span>คุณชื่ออะไร</h2>
      <input id="nm" class="field" class:bad={noName} maxlength="16" placeholder="ชื่อเล่น เช่น พี" autocomplete="nickname" aria-label="ชื่อเล่นของคุณ"
        aria-invalid={noName} aria-describedby={noName ? 'nm-err' : undefined}
        bind:value={name} bind:this={nameInput} oninput={() => (noName = false)}
        onkeydown={(e) => e.key === 'Enter' && (codeOk ? join() : create())} />
      {#if noName}<p id="nm-err" class="err">ใส่ชื่อเล่นก่อน เพื่อนจะได้รู้ว่าเป็นคุณ</p>{/if}
    </section>

    <section class="panel">
      <h2 class="step"><span class="n">2</span>{invited ? 'เพื่อนชวนคุณเข้าห้องนี้' : 'เลือกว่าจะเล่นแบบไหน'}</h2>

      {#snippet joinBox()}
        <div class="choice">
          {#if !invited}<p class="what">มีรหัสห้องจากเพื่อนแล้ว</p>{/if}
          <div class="join">
            <input id="cd" class="field code" inputmode="numeric" maxlength="4" placeholder="0000" aria-label="รหัสห้อง 4 หลัก"
              bind:value={code} oninput={() => (code = code.replace(/\D/g, ''))}
              onkeydown={(e) => e.key === 'Enter' && join()} />
            <button class="btn" class:fill={invited || codeOk} disabled={game.busy} onclick={join}>เข้าห้อง</button>
          </div>
        </div>
      {/snippet}
      {#snippet createBox()}
        <div class="choice">
          {#if !invited}<p class="what">เริ่มวงใหม่ แล้วส่งรหัสให้เพื่อน</p>{/if}
          <button class="btn wide" class:fill={!invited && !codeOk} disabled={game.busy} onclick={create}>
            {game.busy ? 'กำลังสร้างห้อง…' : invited ? 'หรือสร้างห้องใหม่ของคุณเอง' : 'สร้างห้องใหม่'}
          </button>
        </div>
      {/snippet}

      {#if invited}
        {@render joinBox()}
        {@render createBox()}
      {:else}
        {@render createBox()}
        <p class="or" aria-hidden="true">หรือ</p>
        {@render joinBox()}
      {/if}
    </section>

    </div>

    <section class="how">
      <h2 class="sec">เกมนี้เล่นยังไง</h2>
      <ol class="glance">
        <li><b>1 คนรู้กฎลับ</b>เช่น "เลขคู่กับเลขคี่ต้องสลับกัน"</li>
        <li><b>คนอื่นลงไพ่เดา</b>คนรู้กฎบอกแค่ว่าผ่านหรือไม่ผ่าน</li>
        <li><b>หมดมือแล้วทายกฎ</b>ทายถูกคนแรกชนะ</li>
      </ol>
      <details>
        <summary>อ่านกติกาเต็ม</summary>
        <HowTo />
      </details>
    </section>
  </div>
</main>

<style>
  .hero { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; }
  h1 { font-size: clamp(2.5rem, 13vw, 4rem); letter-spacing: -.01em; transform: rotate(-2deg); }
  .lead { font-size: 1.0625rem; max-width: 20em; }
  .facts { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
  .facts li { font-size: .8125rem; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--chalk-line); color: var(--chalk-dim); }

  /* Four cards fanned out like a hand. */
  .fan { display: flex; margin: 6px 0 2px; padding-left: 14px; }
  .fan :global(.card) { margin-left: -14px; }
  .fan :global(.card:nth-child(1)) { transform: rotate(-9deg); }
  .fan :global(.card:nth-child(2)) { transform: rotate(-3deg) translateY(-5px); }
  .fan :global(.card:nth-child(3)) { transform: rotate(4deg) translateY(-4px); }
  .fan :global(.card:nth-child(4)) { transform: rotate(10deg); }

  .step { display: flex; align-items: center; gap: 10px; font-size: 1.0625rem; }
  .n {
    flex: none; width: 1.7em; height: 1.7em; border-radius: 50%;
    display: grid; place-items: center;
    background: var(--accent); color: var(--card-ink); font-size: .9375rem;
  }

  .field {
    width: 100%; min-height: 52px; padding: 8px 14px;
    border: 2px solid var(--chalk-line); border-radius: 14px;
    background: rgba(0, 0, 0, .18); color: var(--chalk); font-size: 1.0625rem;
  }
  .field::placeholder { color: var(--chalk-dim); opacity: .7; }
  .field:focus { border-color: var(--chalk); }
  .field.bad { border-color: var(--no); }
  .err { color: var(--no); font-size: .875rem; }

  .choice { display: flex; flex-direction: column; gap: 6px; }
  .what { font-size: .875rem; color: var(--chalk-dim); }
  .wide { width: 100%; }
  .join { display: flex; gap: 10px; }
  .join .field { flex: 1; min-width: 0; }
  .code { font-family: var(--display); font-size: 1.5rem; letter-spacing: .3em; text-align: center; }
  .or { display: flex; align-items: center; gap: 10px; font-size: .875rem; color: var(--chalk-dim); }
  .or::before, .or::after { content: ""; flex: 1; border-top: 1.5px dashed var(--chalk-line); }

  /* The game in three lines. */
  .glance { list-style: none; margin: 0 0 10px; padding: 0; counter-reset: g; display: flex; flex-direction: column; gap: 8px; }
  .glance li { counter-increment: g; display: grid; grid-template-columns: 2em 1fr; column-gap: 8px; color: var(--chalk-dim); font-size: .9375rem; }
  .glance li::before {
    content: counter(g); grid-row: span 2; align-self: start;
    width: 2em; height: 2em; border-radius: 50%; display: grid; place-items: center;
    border: 1.5px solid var(--chalk-line); color: var(--chalk); font-family: var(--display);
  }
  .glance b { color: var(--chalk); font-weight: 600; }
  summary { cursor: pointer; font-size: .875rem; color: var(--chalk-dim); text-decoration: underline; }

  /* Desktop: title and how-to on the left, the two steps on the right. */
  @media (min-width: 900px) {
    .hero { grid-column: 1; grid-row: 1; align-self: end; }
    .how { grid-column: 1; grid-row: 2; align-self: start; }
    .steps { grid-column: 2; grid-row: 1 / span 2; }
  }
</style>
