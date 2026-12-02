<!-- Picks the screen from the game store. Each room screen receives a non-null view. -->
<script lang="ts">
  import { game } from './lib/game.svelte';
  import Celebrate from './lib/Celebrate.svelte';
  import TopBar from './lib/TopBar.svelte';
  import Home from './screens/Home.svelte';
  import Lobby from './screens/Lobby.svelte';
  import Play from './screens/Play.svelte';
  import End from './screens/End.svelte';
</script>

{#if game.screen === 'home'}
  <Home />
{:else}
  <TopBar />
  {#if !game.room}
    <main class="scroll">
      <p class="dim">
        {game.link === 'retry' ? 'ยังเชื่อมต่อห้องไม่ได้ ตรวจอินเทอร์เน็ตแล้วรอสักครู่' : 'กำลังเข้าห้อง…'}
      </p>
    </main>
  {:else if game.room.phase === 'play' || game.room.phase === 'guess'}
    <Play room={game.room} />
  {:else if game.room.phase === 'end'}
    <End room={game.room} />
  {:else}
    <Lobby room={game.room} />
  {/if}
{/if}

{#if game.party}
  <Celebrate who={game.party.who} rule={game.party.rule} />
{/if}

{#if game.toast}
  <div class="toast" role="status">{game.toast}</div>
{/if}

<style>
  .toast {
    position: fixed; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 12px); transform: translateX(-50%);
    max-width: min(92vw, 480px); padding: 10px 16px; border-radius: 12px;
    background: var(--chalk); color: var(--board-deep); font-weight: 600; z-index: 20; text-align: center;
  }
</style>
