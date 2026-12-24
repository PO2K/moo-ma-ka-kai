/**
 * The 3D card table (three.js).
 *
 * Owns the renderer and every mesh. Call `update(view, sel)` whenever the game
 * view or the selected card changes: the scene diffs against what is already on
 * the table and animates each card to its new pose, so a played card flies from
 * the hand to the middle and on to the pile. Poses come from layout.ts.
 *
 * Rendering is on demand — the loop stops once everything has settled.
 */
import {
  AmbientLight, BoxGeometry, CircleGeometry, CylinderGeometry, DirectionalLight, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster,
  RingGeometry, Scene, Sprite, SpriteMaterial, Vector2, WebGLRenderer,
  type CanvasTexture, type Material,
} from 'three';
import type { View } from '../../../shared/protocol';
import { latestSet } from '../table';
import { CARD_H, CARD_W, computeLayout, CROWDED, fitCamera, holdsCards, LABEL_BACK, pileX, pileZ, seatPose, type CardSlot, type Pose, type Seat } from './layout';
import { backTexture, faceTexture, frameTexture, FRAME_MARGIN, labelTexture, type Assets, type LabelKind } from './textures';

interface CardObj {
  mesh: Mesh;
  target: Pose;
  zone: CardSlot['zone'];
  owner: string | null;
  bob: boolean;
  /** Flying away to be removed on arrival (e.g. a rejected card returning to an opponent). */
  dying: boolean;
}

interface LabelObj {
  sprite: Sprite;
  texture: CanvasTexture;
  signature: string;
}

const CARD_THICKNESS = 0.016;
const LABEL_HEIGHT = 0.6;
/** Seconds the highlight frames take to settle after new cards are accepted. */
const FRAME_PULSE = 0.6;

export class TableScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(38, 1, 0.1, 200);
  private readonly raycaster = new Raycaster();
  private readonly resizeObserver: ResizeObserver;

  private readonly cardGeometry = new BoxGeometry(CARD_W, CARD_H, CARD_THICKNESS);
  private readonly edgeMaterial: MeshLambertMaterial;
  private readonly backMaterial: MeshLambertMaterial;
  private readonly faceMaterials = new Map<string, MeshLambertMaterial>();
  private readonly disposables: { dispose(): void }[] = [];

  private readonly cards = new Map<string, CardObj>();
  private readonly labels = new Map<string, LabelObj>();
  private readonly turnRing: Mesh;
  /** Glowing borders for the cards accepted most recently; each rides along as a child of its card's mesh. */
  private readonly glows: Mesh[] = [];
  private readonly glowGeometry: PlaneGeometry;
  private readonly glowMaterial: MeshBasicMaterial;
  /** The cards currently bordered, joined, to notice when the set changes. */
  private framed = '';
  /** Seconds left of the frames' landing pulse. */
  private framePulse = 0;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Desktop-sized window: the same breakpoint at which Play.svelte shows its side panel. */
  private readonly desktop = window.matchMedia('(min-width: 900px)');
  private chalkCircle!: Mesh;

  private view: View | null = null;
  private sel: string[] = [];
  private seats: Seat[] = [];
  private frame = 0;
  private lastTime = 0;
  private downAt: { x: number; y: number } | null = null;

  /** Throws if WebGL is unavailable; the caller falls back to the 2D board. */
  constructor(
    private readonly host: HTMLElement,
    private readonly assets: Assets,
    private readonly onPick: (card: string) => void,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap; // PCFSoftShadowMap was removed from three; this one is already filtered
    const canvas = this.renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:manipulation';
    host.appendChild(canvas);

    this.edgeMaterial = this.track(new MeshLambertMaterial({ color: 0xfffaf0 }));
    this.backMaterial = this.track(new MeshLambertMaterial({ map: this.track(backTexture(assets)), transparent: true, alphaTest: 0.5 }));

    this.buildRoom();
    this.turnRing = this.buildTurnRing();
    const margin = 2 * FRAME_MARGIN * CARD_W;
    this.glowGeometry = this.track(new PlaneGeometry(CARD_W + margin, CARD_H + margin));
    // Unlit, so the border stays bright whatever the lighting.
    this.glowMaterial = this.track(new MeshBasicMaterial({ map: this.track(frameTexture(assets)), transparent: true, depthWrite: false }));

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  /** Show a new game view and/or selection. */
  update(view: View, sel: string[]): void {
    this.view = view;
    this.sel = sel;
    this.apply();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const label of this.labels.values()) { label.texture.dispose(); label.sprite.material.dispose(); }
    for (const material of this.faceMaterials.values()) { material.map?.dispose(); material.dispose(); }
    for (const d of this.disposables) d.dispose();
    this.cardGeometry.dispose();
    this.renderer.dispose();
    canvas.remove();
  }

  /* ---------- static scenery ---------- */

  /** Remember something to dispose with the scene. */
  private track<T extends { dispose(): void }>(resource: T): T {
    this.disposables.push(resource);
    return resource;
  }

  /** Table, felt and lights. */
  private buildRoom(): void {
    const { colors } = this.assets;

    // Wooden table with a felt top in the board colour.
    const rim = new Mesh(
      this.track(new CylinderGeometry(5.3, 5.3, 0.4, 72)),
      this.track(new MeshLambertMaterial({ color: colors.ledge })),
    );
    rim.position.y = -0.21;
    rim.receiveShadow = true;
    this.scene.add(rim);

    const felt = new Mesh(
      this.track(new CircleGeometry(5.0, 72)),
      this.track(new MeshLambertMaterial({ color: colors.board })),
    );
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    // A chalk circle marks where accepted cards go.
    const chalk = new Mesh(
      this.track(new RingGeometry(2.05, 2.09, 96)),
      this.track(new MeshBasicMaterial({ color: colors.chalk, transparent: true, opacity: 0.22 })),
    );
    chalk.rotation.x = -Math.PI / 2;
    chalk.position.set(0, 0.004, pileZ(1));
    this.scene.add(chalk);
    this.chalkCircle = chalk;

    this.scene.add(new AmbientLight(0xffffff, 1.9));
    const sun = new DirectionalLight(0xfff4e0, 1.6);
    sun.position.set(-3, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = sun.shadow.camera;
    s.left = -6; s.right = 6; s.top = 6; s.bottom = -6; s.near = 1; s.far = 25;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  /** Chalk ring drawn under the seat of whoever's turn it is. */
  private buildTurnRing(): Mesh {
    const ring = new Mesh(
      this.track(new RingGeometry(0.62, 0.7, 48)),
      this.track(new MeshBasicMaterial({ color: this.assets.colors.chalk })),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    this.scene.add(ring);
    return ring;
  }

  /** Put a border on each of the most recently accepted cards still on the table, and pulse when the set changes. */
  private syncFrames(): void {
    const meshes = latestSet(this.view!)
      .map((card) => this.cards.get(`c:${card}`))
      .filter((obj) => obj?.zone === 'pile')
      .map((obj) => obj!.mesh);
    while (this.glows.length < meshes.length) {
      const glow = new Mesh(this.glowGeometry, this.glowMaterial);
      glow.position.z = CARD_THICKNESS / 2 + 0.003; // just in front of the card's face
      glow.renderOrder = 5;
      this.glows.push(glow);
    }
    this.glows.forEach((glow, i) => {
      if (i >= meshes.length) glow.removeFromParent();
      else if (glow.parent !== meshes[i]) meshes[i].add(glow);
    });
    const framed = meshes.map((m) => m.userData.card).join();
    if (framed !== this.framed) {
      this.framed = framed;
      this.framePulse = this.calm ? 0 : FRAME_PULSE;
    }
  }

  /* ---------- syncing meshes with the game view ---------- */

  private faceMaterial(card: string): MeshLambertMaterial {
    let material = this.faceMaterials.get(card);
    if (!material) {
      material = new MeshLambertMaterial({ map: faceTexture(this.assets, card), transparent: true, alphaTest: 0.5 });
      this.faceMaterials.set(card, material);
    }
    return material;
  }

  private createCard(slot: CardSlot): CardObj {
    const front = slot.card ? this.faceMaterial(slot.card) : this.backMaterial;
    // BoxGeometry face order: +x, -x, +y, -y, +z (front), -z (back).
    const materials: Material[] = [this.edgeMaterial, this.edgeMaterial, this.edgeMaterial, this.edgeMaterial, front, this.backMaterial];
    const mesh = new Mesh(this.cardGeometry, materials);
    mesh.rotation.order = 'YXZ';
    if (slot.card) mesh.userData.card = slot.card;

    const start = slot.spawn ?? slot;
    mesh.position.set(...start.pos);
    mesh.rotation.set(start.rot[0], start.rot[1], start.rot[2]);
    mesh.scale.setScalar(start.scale);
    this.scene.add(mesh);
    return { mesh, target: slot, zone: slot.zone, owner: slot.owner, bob: false, dying: false };
  }

  private removeCard(key: string, obj: CardObj): void {
    this.scene.remove(obj.mesh);
    this.cards.delete(key);
  }

  private apply(): void {
    if (!this.view) return;
    // Viewers without a hand get a closer camera; this only changes between rounds.
    fitCamera(this.camera, this.camera.aspect, holdsCards(this.view), this.desktop.matches);
    const layout = computeLayout(this.view, this.sel, this.camera.aspect, this.desktop.matches);
    this.seats = layout.seats;
    const seen = new Set<string>();

    for (const slot of layout.slots) {
      seen.add(slot.key);
      let obj = this.cards.get(slot.key);
      if (!obj) {
        obj = this.createCard(slot);
        this.cards.set(slot.key, obj);
      }
      obj.target = slot;
      obj.zone = slot.zone;
      obj.owner = slot.owner;
      obj.bob = !!slot.bob;
      obj.dying = false;
      obj.mesh.userData.pickable = !!slot.pickable;
      // The hand floats well above the felt, where a shadow reads as a dark slab behind the cards.
      obj.mesh.castShadow = slot.zone !== 'hand';
    }

    for (const [key, obj] of this.cards) {
      if (seen.has(key) || obj.dying) continue;
      // A rejected card goes back to the opponent who played it; anything else just leaves.
      // (A long accepted run can push its first cards past the visible pile: those are not rejected.)
      const rejected = obj.zone === 'pending' && !this.view?.pile.includes(key.slice(2));
      const seat = rejected ? this.seats.find((s) => s.id === obj.owner) : undefined;
      if (seat) {
        obj.target = seatPose(seat, this.camera.aspect);
        obj.bob = false;
        obj.dying = true;
        obj.mesh.userData.pickable = false;
      } else {
        this.removeCard(key, obj);
      }
    }

    this.syncFrames();
    this.syncLabels();
    this.kick();
  }

  /** Name tags above each seat, and the ring under the current player. */
  private syncLabels(): void {
    const view = this.view!;
    const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? '?';
    const crowded = this.seats.length > CROWDED;
    const height = crowded ? LABEL_HEIGHT * 0.8 : LABEL_HEIGHT;
    const seen = new Set<string>();
    this.turnRing.visible = false;

    for (const [i, seat] of this.seats.entries()) {
      seen.add(seat.id);
      const kind: LabelKind = seat.isJudge ? 'judge' : seat.isTurn ? 'turn' : 'plain';
      const text = seat.isJudge ? `${nameOf(seat.id)} รู้กฎ` : `${nameOf(seat.id)}  ${seat.count}`;
      const signature = `${kind}|${text}`;

      let label = this.labels.get(seat.id);
      if (!label || label.signature !== signature) {
        const { texture, aspect } = labelTexture(this.assets, text, kind);
        if (label) {
          label.texture.dispose();
          label.sprite.material.map = texture;
          label.sprite.material.needsUpdate = true;
          label.texture = texture;
          label.signature = signature;
        } else {
          const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false }));
          sprite.renderOrder = 10; // always readable, never hidden behind a card
          this.scene.add(sprite);
          label = { sprite, texture, signature };
          this.labels.set(seat.id, label);
        }
        label.sprite.userData.aspect = aspect;
      }
      label.sprite.scale.set(height * label.sprite.userData.aspect, height, 1);
      // On a crowded table every other tag sits a row further back, so neighbours do not cover each other.
      const back = LABEL_BACK + (crowded && i % 2 ? 0.62 : 0);
      label.sprite.position.set(seat.pos[0], 0.6, seat.pos[2] - back);
      label.sprite.renderOrder = seat.isTurn ? 12 : seat.isJudge ? 11 : 10;

      if (seat.isTurn) {
        this.turnRing.visible = true;
        this.turnRing.position.set(seat.pos[0], 0.006, seat.pos[2]);
      }
    }

    for (const [id, label] of this.labels) {
      if (seen.has(id)) continue;
      this.scene.remove(label.sprite);
      label.texture.dispose();
      label.sprite.material.dispose();
      this.labels.delete(id);
    }
  }

  /* ---------- animation loop (runs only while something is moving) ---------- */

  private kick(): void {
    if (this.frame || document.hidden) return;
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.frame = 0;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const ease = 1 - Math.exp(-dt * 10); // frame-rate independent smoothing
    let busy = false;

    for (const [key, obj] of this.cards) {
      const { mesh, target } = obj;
      const bobY = obj.bob ? Math.sin(now * 0.003) * 0.05 : 0;
      const dx = target.pos[0] - mesh.position.x;
      const dy = target.pos[1] + bobY - mesh.position.y;
      const dz = target.pos[2] - mesh.position.z;
      const drx = target.rot[0] - mesh.rotation.x;
      const dry = target.rot[1] - mesh.rotation.y;
      const drz = target.rot[2] - mesh.rotation.z;
      const ds = target.scale - mesh.scale.x;

      mesh.position.set(mesh.position.x + dx * ease, mesh.position.y + dy * ease, mesh.position.z + dz * ease);
      mesh.rotation.set(mesh.rotation.x + drx * ease, mesh.rotation.y + dry * ease, mesh.rotation.z + drz * ease);
      mesh.scale.setScalar(mesh.scale.x + ds * ease);

      const remaining = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + Math.abs(drx) + Math.abs(dry) + Math.abs(drz) + Math.abs(ds);
      if (obj.dying && remaining < 0.08) this.removeCard(key, obj);
      else if (remaining > 0.003 || obj.bob) busy = true;
    }

    if (this.framePulse > 0) {
      this.framePulse = Math.max(0, this.framePulse - dt);
      busy = true;
    }
    // Starts 30% oversized and shrinks onto the card.
    const glowScale = 1 + 0.3 * (this.framePulse / FRAME_PULSE) ** 2;
    for (const glow of this.glows) glow.scale.setScalar(glowScale);

    this.renderer.render(this.scene, this.camera);
    if (busy && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  };

  private onVisibility = (): void => {
    if (!document.hidden) this.kick();
  };

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    fitCamera(this.camera, w / h, holdsCards(this.view), this.desktop.matches);
    this.chalkCircle.position.set(pileX(w / h, this.desktop.matches), this.chalkCircle.position.y, pileZ(w / h));
    this.apply(); // card tilt depends on the camera angle
    this.kick();
  }

  /* ---------- tapping a card in hand ---------- */

  private onPointerDown = (e: PointerEvent): void => {
    this.downAt = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    const down = this.downAt;
    this.downAt = null;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return; // a drag, not a tap

    const rect = this.renderer.domElement.getBoundingClientRect();
    const point = new Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(point, this.camera);
    const pickable = [...this.cards.values()].filter((c) => c.mesh.userData.pickable).map((c) => c.mesh);
    // Hits come back nearest-first, which is the card visually on top of the fan.
    const hit = this.raycaster.intersectObjects(pickable, false)[0];
    if (hit) this.onPick(hit.object.userData.card as string);
  };
}
