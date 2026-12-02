<!-- Landing screen: nickname, create a room, or join one by code. -->
<script lang="ts">
  import Card from '../lib/Card.svelte';
  import { codeFromHash, commitName, createRoom, enterRoom, game, toast } from '../lib/game.svelte';

  let name = $state(game.name);
  let code = $state(codeFromHash());
  let nameInput: HTMLInputElement;

  /** Returns true when the nickname is usable; otherwise focuses the field. */
  function ready(): boolean {
    if (commitName(name)) return true;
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

<main class="scroll home">
  <div class="stack">
    <div class="fan" aria-hidden="true">
      <Card id="003" /><Card id="115" /><Card id="221" /><Card id="334" />
    </div>
    <h1>คิดแต่ไม่ถึง</h1>
    <p class="lead">เกมไพ่ผักผลไม้ที่มีคนรู้กฎอยู่คนเดียว ที่เหลือต้องลงไพ่เดาเอาเอง แล้วทายให้ถูกว่ากฎคืออะไร</p>

    <div>
      <label for="nm">ชื่อเล่นของคุณ</label>
      <input id="nm" class="field" maxlength="16" placeholder="เช่น พี" autocomplete="nickname" bind:value={name} bind:this={nameInput} />
    </div>
    <button class="btn fill" disabled={game.busy} onclick={create}>
      {game.busy ? 'กำลังสร้างห้อง…' : 'สร้างห้องใหม่'}
    </button>

    <div>
      <label for="cd">หรือเข้าห้องของเพื่อน</label>
      <div class="join">
        <input id="cd" class="field" inputmode="numeric" maxlength="4" placeholder="รหัส 4 หลัก" bind:value={code}
          onkeydown={(e) => e.key === 'Enter' && join()} />
        <button class="btn" disabled={game.busy} onclick={join}>เข้าห้อง</button>
      </div>
    </div>

    <details>
      <summary>เล่นยังไง</summary>
      <ol>
        <li>แต่ละรอบมีคนรู้กฎ 1 คน แอปจะสุ่มโจทย์ให้เห็นคนเดียว</li>
        <li>คนอื่นผลัดกันลงไพ่ จะลงใบเดียวหรือเรียงหลายใบก็ได้ คนรู้กฎกดว่าผ่านหรือไม่ผ่าน ถ้าลงหลายใบต้องถูกทุกใบ</li>
        <li>ผ่านแล้วไพ่อยู่บนกอง ไม่ผ่านก็เก็บกลับขึ้นมือ</li>
        <li>คิดว่าไม่มีใบไหนลงได้ ให้หงายทั้งมือให้ทุกคนดู ถ้าไม่มีจริงจะได้มือใหม่ที่น้อยลง 1 ใบ ถ้ามีใบลงได้ คนรู้กฎจะลงให้ 1 ใบ แล้วคุณจั่วคืน 1 ใบ</li>
        <li>ใครลงหมดมือก่อนได้ทายกฎจาก 3 ตัวเลือก ทายถูกชนะ ทายผิดคนถัดไปได้ทายต่อ จนกว่าจะมีคนทายถูก</li>
      </ol>
    </details>
  </div>
</main>

<style>
  h1 { font-size: clamp(2.5rem, 14vw, 4.5rem); letter-spacing: -.01em; transform: rotate(-2deg); transform-origin: left; }
  .lead { font-size: 1.125rem; max-width: 22em; }

  /* Four cards fanned out like a hand. */
  .fan { display: flex; margin: 6px 0 2px; padding-left: 6px; }
  .fan :global(.card) { margin-left: -14px; }
  .fan :global(.card:nth-child(1)) { transform: rotate(-9deg); }
  .fan :global(.card:nth-child(2)) { transform: rotate(-3deg) translateY(-5px); }
  .fan :global(.card:nth-child(3)) { transform: rotate(4deg) translateY(-4px); }
  .fan :global(.card:nth-child(4)) { transform: rotate(10deg); }

  label { display: block; font-size: .875rem; color: var(--chalk-dim); margin-bottom: 4px; }
  .field {
    width: 100%; min-height: 48px; padding: 8px 14px;
    border: 2px dashed var(--chalk-line); border-radius: 14px;
    background: transparent; color: var(--chalk);
  }
  .field::placeholder { color: var(--chalk-dim); }
  .join { display: flex; gap: 10px; }
  .join .field { flex: 1; min-width: 0; }

  details { border-top: 1.5px dashed var(--chalk-line); padding-top: 12px; }
  summary { cursor: pointer; font-weight: 600; }
  ol { margin: 8px 0 0; padding-left: 1.3em; color: var(--chalk-dim); }
</style>
