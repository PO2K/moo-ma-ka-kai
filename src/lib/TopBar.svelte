<!-- Room header: code, connection status, leave. -->
<script lang="ts">
  import { game, leaveRoom } from './game.svelte';

  function leave() {
    if (confirm('ออกจากห้องนี้ใช่ไหม')) leaveRoom();
  }
</script>

<header>
  <span class="code">ห้อง {game.code}</span>
  {#if game.link === 'retry'}
    <span class="dim" role="status">กำลังเชื่อมต่อใหม่…</span>
  {/if}
  <button class="linkbtn" onclick={leave}>ออกจากห้อง</button>
</header>

<style>
  header {
    display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
    padding: 12px 18px 10px; border-bottom: 1.5px dashed var(--chalk-line);
  }
  .code { font-family: var(--display); font-size: 1.25rem; }
</style>
