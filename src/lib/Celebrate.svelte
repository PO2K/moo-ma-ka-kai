<!--
  Shown to everyone for a few seconds when someone names the rule: confetti and the
  rule itself in the middle of the screen. It then fades out to the end screen underneath.
  Tap anywhere to skip it.
-->
<script lang="ts">
  import { game, nameOf } from './game.svelte';

  let { who, rule }: { who: string; rule: string } = $props();

  /** How long the whole thing stays up; the last part of it is the fade-out. */
  const SHOW_MS = 5500;
  const COLORS = ['var(--c-green)', 'var(--c-purple)', 'var(--c-orange)', 'var(--c-white)', 'var(--accent)'];

  /** Paper pieces with random column, size, speed and spin. Fixed for the life of the component. */
  const pieces = Array.from({ length: 80 }, (_, i) => ({
    left: Math.random() * 100,
    size: 7 + Math.random() * 8,
    delay: Math.random() * 0.9,
    fall: 2.2 + Math.random() * 1.8,
    drift: (Math.random() - 0.5) * 30,
    spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540),
    color: COLORS[i % COLORS.length],
    round: i % 4 === 0,
  }));

  const close = () => (game.party = null);

  $effect(() => {
    const timer = setTimeout(close, SHOW_MS);
    return () => clearTimeout(timer);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="party" style="--show:{SHOW_MS}ms" onclick={close}>
  <div class="confetti" aria-hidden="true">
    {#each pieces as p}
      <i
        class:round={p.round}
        style="left:{p.left}%;width:{p.size}px;height:{p.size * 0.6}px;background:{p.color};
          --drift:{p.drift}vw;--spin:{p.spin}deg;animation-duration:{p.fall}s;animation-delay:{p.delay}s"
      ></i>
    {/each}
  </div>

  <div class="answer" role="status">
    <p class="who">{who === game.room?.me ? 'คุณทายถูก!' : `${nameOf(who)} ทายถูก!`}</p>
    <p class="label">กฎลับคือ</p>
    <p class="rule">{rule}</p>
  </div>
</div>

<style>
  .party {
    position: fixed; inset: 0; z-index: 30; overflow: hidden;
    display: grid; place-items: center; padding: 24px;
    background: color-mix(in srgb, var(--board-deep) 88%, transparent);
    animation: leave .5s ease-in calc(var(--show) - 500ms) forwards;
  }
  @keyframes leave { to { opacity: 0; } }

  .answer {
    max-width: min(92vw, 520px); padding: 22px 24px 26px; text-align: center;
    border: 3px solid var(--accent); border-radius: 22px; background: var(--board-deep);
    box-shadow: 0 14px 40px rgba(0, 0, 0, .45);
    animation: pop .55s cubic-bezier(.2, 1.5, .4, 1) both;
  }
  .who { font-family: var(--display); font-weight: 700; font-size: clamp(1.75rem, 8vw, 2.5rem); color: var(--accent); }
  .label { margin-top: 10px; font-size: .9375rem; color: var(--chalk-dim); }
  .rule {
    margin-top: 4px; font-family: var(--display); font-weight: 700; line-height: 1.35;
    font-size: clamp(1.375rem, 6.2vw, 2rem);
    animation: rise .5s ease-out .35s both;
  }
  @keyframes pop { from { transform: scale(.3) rotate(-8deg); opacity: 0; } }
  @keyframes rise { from { transform: translateY(14px); opacity: 0; } }

  .confetti { position: absolute; inset: 0; pointer-events: none; }
  .confetti i {
    position: absolute; top: -24px; border-radius: 2px; opacity: 0;
    animation-name: fall; animation-timing-function: linear; animation-fill-mode: forwards;
  }
  .confetti i.round { border-radius: 50%; }
  @keyframes fall {
    0% { transform: translate(0, 0) rotate(0); opacity: 1; }
    100% { transform: translate(var(--drift), 108vh) rotate(var(--spin)); opacity: 1; }
  }

  @media (prefers-reduced-motion: reduce) {
    .confetti { display: none; }
    .answer, .rule { animation: none; }
  }
</style>
