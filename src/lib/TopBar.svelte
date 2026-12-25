<!-- Room header: code, connection status, sound on/off, leave. Under it, how to play as a fold-out that stays one tap away. -->
<script lang="ts">
  import { game, leaveRoom, toggleSound } from './game.svelte';
  import HowTo from './HowTo.svelte';

  function leave() {
    if (confirm('ออกจากห้องนี้ใช่ไหม')) leaveRoom();
  }
</script>

<header>
  <span class="code">ห้อง {game.code}</span>
  {#if game.link === 'retry'}
    <span class="dim" role="status">กำลังเชื่อมต่อใหม่…</span>
  {/if}
  <span class="tools">
    <button class="linkbtn" onclick={toggleSound}>{game.sound ? 'เสียง: เปิด' : 'เสียง: ปิด'}</button>
    <button class="linkbtn" onclick={leave}>ออกจากห้อง</button>
  </span>
</header>

<details>
  <summary>เล่นยังไง</summary>
  <div class="body"><HowTo /></div>
</details>

<style>
  header {
    display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
    padding: 12px 18px 10px; border-bottom: 1.5px dashed var(--chalk-line);
  }
  .code { font-family: var(--display); font-size: 1.25rem; }
  .tools { display: flex; gap: 16px; margin-left: auto; }

  details { flex: none; padding: 6px 18px; border-bottom: 1.5px dashed var(--chalk-line); font-size: .9375rem; }
  summary { cursor: pointer; font-weight: 600; }
  /* Open, it must not push the table off a small phone: scroll inside instead. */
  .body { max-height: 38vh; overflow-y: auto; padding-bottom: 6px; }
</style>
