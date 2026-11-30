<!--
  Svelte wrapper around the three.js table. The scene is created once the
  textures are ready, then kept in sync with the `room` and `sel` props.
  Loaded lazily (see Play.svelte) so three.js is not part of the first page load.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { View } from '../../shared/protocol';
  import { TableScene } from './three/TableScene';
  import { loadAssets } from './three/textures';

  interface Props {
    room: View;
    /** Selected cards, in play order. */
    sel: string[];
    /** A card in the viewer's hand was tapped. */
    onpick: (card: string) => void;
    /** WebGL could not start; the parent should switch to the 2D board. */
    onfail: () => void;
  }
  let { room, sel, onpick, onfail }: Props = $props();

  let host: HTMLDivElement;
  // $state.raw: the scene is a plain class instance, not something to make deeply reactive.
  let scene = $state.raw<TableScene | null>(null);

  onMount(() => {
    let cancelled = false;
    let created: TableScene | null = null;

    loadAssets()
      .then((assets) => {
        if (cancelled) return;
        created = new TableScene(host, assets, (card) => onpick(card));
        scene = created;
      })
      .catch((e) => {
        console.error('3D table failed to start', e);
        if (!cancelled) onfail();
      });

    return () => {
      cancelled = true;
      created?.dispose();
    };
  });

  // Push every new view or selection into the scene.
  $effect(() => {
    scene?.update(room, sel);
  });
</script>

<div class="host" bind:this={host} aria-hidden="true"></div>

<style>
  .host { position: absolute; inset: 0; }
</style>
