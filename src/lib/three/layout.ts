/**
 * Where everything sits on the 3D table.
 *
 * Pure geometry: given the game view, the selected card and the canvas aspect
 * ratio, return a pose for every card plus the opponents' seats. No WebGL in
 * here, so it can be unit-tested in Node.
 *
 * World: the table top is the plane y = 0. The viewer sits at +z looking
 * towards -z, so "far" seats have negative z and the viewer's hand is near +z.
 * Rotations are Euler angles in YXZ order (heading first, then tilt, then roll).
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { View } from '../../../shared/protocol';

export const CARD_W = 1;
export const CARD_H = 1.42;

type Vec3 = [number, number, number];

export interface Pose {
  pos: Vec3;
  rot: Vec3;
  scale: number;
}

export interface CardSlot extends Pose {
  /** Stable identity so a card keeps its mesh while it moves between zones. */
  key: string;
  /** Card id for a face we know, or null for a face-down card in someone else's hand. */
  card: string | null;
  zone: 'hand' | 'pile' | 'pending' | 'seat';
  /** Player the card belongs to right now (hand owner, or who played the pending card). */
  owner: string | null;
  /** Where a newly created mesh starts before flying to its pose. */
  spawn?: Pose;
  /** Hovers gently (the card awaiting a verdict). */
  bob?: boolean;
  /** Can be tapped (cards in the viewer's own hand). */
  pickable?: boolean;
}

export interface Seat {
  id: string;
  pos: Vec3;
  heading: number;
  isJudge: boolean;
  isTurn: boolean;
  /** Cards in hand; null for the judge, who holds none. */
  count: number | null;
}

export interface Layout {
  slots: CardSlot[];
  seats: Seat[];
}

const FACE_UP = -Math.PI / 2;
const FACE_DOWN = Math.PI / 2;
const HAND_Z = 3.3;
const HAND_Y = 0.78;
/** More opponents than this and the table switches to its tighter arrangement. */
export const CROWDED = 6;
/** Name tags sit this far behind their seat, so they clear the face-down cards. */
export const LABEL_BACK = 0.8;
/** Where the card awaiting a verdict hovers for a viewer without a hand: big and close, since judging it is their whole job. */
const WATCH_PENDING = { pos: [0, 1.0, 2.3] as Vec3, scale: 1.5 };
/** Pose a card is dealt from: face-down in the middle of the table. */
const DECK: Pose = { pos: [0, 0.3, 0.2], rot: [FACE_DOWN, 0, 0], scale: 0.9 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * How phone-like the canvas is: 1 for a tall portrait screen, 0 for landscape.
 * On a portrait screen the width is what limits the zoom, so there is spare
 * height. The layout spends it on bigger cards and a deeper table.
 */
export function narrowness(aspect: number): number {
  return clamp((0.95 - aspect) / 0.35, 0, 1);
}

/** Size of the cards in the viewer's hand. */
const handScale = (aspect: number) => 1 + 0.3 * narrowness(aspect);
/** Furthest a hand card's centre may sit from the middle; bigger cards overlap more instead of spreading wider. */
const handSpan = (aspect: number) => 2.1 - 0.3 * narrowness(aspect);
/** Half the width the hand needs on screen, including the fan's rotation. */
const handReach = (aspect: number) => handSpan(aspect) + handScale(aspect) * 0.5 + 0.15;
/** How far the seats are pushed back from the middle. */
const depth = (aspect: number) => 1 + 0.5 * narrowness(aspect);
/** Size of the face-down cards in front of each opponent. */
const seatScale = (aspect: number) => 0.5 + 0.12 * narrowness(aspect);
/** Size of the accepted cards in the middle. */
const pileScale = (aspect: number) => 1 + 0.2 * narrowness(aspect);
/** Centre of the pile; `TableScene` draws the chalk circle around it. */
export const pileZ = (aspect: number) => 0.45 - 0.85 * narrowness(aspect);
/** Distance between neighbouring pile cards, before `pileScale`. */
const pileSpacing = (crowded: boolean) => (crowded ? 0.42 : 0.58);
/** The newest pile card is drawn larger than the ones before it. */
const NEWEST_SCALE = 1.15;
/** Cards of the pile that stay on the table. */
const PILE_SHOWN = 5;

/**
 * Should the cards awaiting a verdict sit beside the pile, not in front of it?
 * Only on a desktop window with a landscape canvas: that canvas is seen from a
 * flat angle, where cards hovering in front would hide the newest pile cards.
 * While cards are waiting, the pile moves left of centre and they take the right.
 * Narrower windows keep the cards in front whatever their canvas shape.
 */
export function pendingBeside(aspect: number, desktop: boolean): boolean {
  return desktop && aspect >= 1;
}

/** Sideways shift of the pile while cards await a verdict beside it (see `pendingBeside`). */
export const pileX = (aspect: number, desktop: boolean) => (pendingBeside(aspect, desktop) ? -1.1 : 0);
/** Left and right edge of the space for pending cards when they sit beside the pile. Its left edge clears a full pile. */
const RUN_LEFT = 1.0;
const RUN_RIGHT = 3.5;

/** Where the cards awaiting a verdict hover when they are in front of the pile. */
function pendingFront(aspect: number, hasHand: boolean): { pos: Vec3; scale: number } {
  if (!hasHand) return WATCH_PENDING;
  const narrow = narrowness(aspect);
  return { pos: [0, 1.25 - 0.2 * narrow, 1.75 - 0.35 * narrow], scale: 1.3 - 0.12 * narrow };
}

/**
 * Camera elevation above the table. Tall phone screens look down more steeply
 * so the table fills the height; wide screens get a flatter, more dramatic angle.
 */
export function elevationFor(aspect: number): number {
  const t = clamp((aspect - 0.6) / 0.8, 0, 1);
  return rad(64 - 16 * t);
}

/** Points that must stay on screen, whatever the aspect ratio. */
function mustFit(aspect: number, hasHand: boolean, desktop: boolean): Vector3[] {
  const reach = handReach(aspect);
  const d = depth(aspect);
  const near = hasHand
    ? [
        new Vector3(-reach, HAND_Y, HAND_Z), new Vector3(reach, HAND_Y, HAND_Z), // hand, left and right
        new Vector3(0, 0.05, HAND_Z + 0.75 * handScale(aspect)),                 // bottom edge of the hand
      ]
    : [
        // No hand to show (the judge, or someone waiting for the next round):
        // only the card awaiting a verdict needs room, so the camera can move in.
        new Vector3(-1.2, WATCH_PENDING.pos[1], WATCH_PENDING.pos[2]), new Vector3(1.2, WATCH_PENDING.pos[1], WATCH_PENDING.pos[2]),
        new Vector3(0, 0.1, WATCH_PENDING.pos[2] + 1.0),
      ];
  // With the pile and the pending cards side by side: the far edge of each, so the camera never moves as they fill up.
  const front = pendingFront(aspect, hasHand);
  const pileEdge = pileX(aspect, desktop) - ((PILE_SHOWN - 1) / 2) * pileSpacing(false) * pileScale(aspect) - 0.6;
  const side = pendingBeside(aspect, desktop)
    ? [new Vector3(RUN_RIGHT, front.pos[1], front.pos[2]), new Vector3(pileEdge, 0.05, pileZ(aspect))]
    : [];
  return [
    ...near,
    ...side,
    new Vector3(-2.75, 0.6, -1.4 * d), new Vector3(2.75, 0.6, -1.4 * d),     // side seats and labels
    new Vector3(0, 1.0, -2.9 * d - 0.2 - LABEL_BACK),                                    // far seat label
  ];
}

/** Does this viewer hold cards this round? The judge and late joiners do not. */
export function holdsCards(view: View | null): boolean {
  return !view || view.order.includes(view.me);
}

/** Aim the camera at the table and pull back just far enough to fit everything. */
export function fitCamera(camera: PerspectiveCamera, aspect: number, hasHand = true, desktop = false): void {
  const elevation = elevationFor(aspect);
  // Without a hand along the near edge, look further back so the table stays centred.
  const target = new Vector3(0, 0.2, hasHand ? 0.35 : -0.45);
  const dir = new Vector3(0, Math.sin(elevation), Math.cos(elevation));
  const points = mustFit(aspect, hasHand, desktop);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();

  const fits = (distance: number) => {
    camera.position.copy(target).addScaledVector(dir, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    return points.every((p) => {
      const n = p.clone().project(camera);
      return Math.abs(n.x) <= 0.94 && Math.abs(n.y) <= 0.94;
    });
  };

  // Binary search for the closest distance at which every point is visible.
  let lo = 4;
  let hi = 60;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid; else lo = mid;
  }
  fits(hi);
}

/** Everyone except the viewer, left to right around the far side of the table. */
export function seatsFor(view: View, aspect: number): Seat[] {
  const me = view.order.indexOf(view.me);
  // Start with the player after me so turn order runs clockwise from my left.
  const ids = me >= 0 ? [...view.order.slice(me + 1), ...view.order.slice(0, me)] : [...view.order];
  if (view.judge !== view.me) ids.splice(Math.ceil(ids.length / 2), 0, view.judge); // judge sits opposite

  // The highlighted seat: whose turn it is, or who is naming the rule.
  const turnId = view.phase === 'guess' ? view.guess?.who : view.phase === 'play' ? view.order[view.turn] : undefined;
  const d = depth(aspect);
  // A crowded table wraps further round the sides to give each seat more room.
  const arc = ids.length > CROWDED ? 78 : 65;
  return ids.map((id, i) => {
    const theta = ids.length === 1 ? 0 : rad(-arc + (2 * arc * i) / (ids.length - 1));
    const isJudge = id === view.judge;
    return {
      id,
      pos: [2.2 * Math.sin(theta), 0, -2.9 * d * Math.cos(theta) - 0.2],
      heading: -theta,
      isJudge,
      isTurn: id === turnId,
      count: isJudge ? null : (view.counts[id] ?? 0),
    };
  });
}

/** Small repeatable tilt so the pile looks hand-placed, not machine-aligned. */
function jitter(card: string): number {
  const seed = Number(card[0]) * 7 + Number(card[1]) * 13 + Number(card[2]) * 29;
  return ((seed % 11) - 5) * 0.03;
}

/** Face-down pose at a seat, used for opponents' cards and as a fly-in/fly-out point. */
export function seatPose(seat: Seat, aspect: number, offset = 0, lift = 0): Pose {
  const scale = seatScale(aspect);
  const dx = offset * 0.34 * scale;
  return {
    pos: [seat.pos[0] + dx * Math.cos(seat.heading), 0.012 + lift, seat.pos[2] - dx * Math.sin(seat.heading)],
    rot: [FACE_DOWN, seat.heading - offset * 0.14, 0],
    scale,
  };
}

/** `desktop`: the window is desktop-sized (see `pendingBeside`). */
export function computeLayout(view: View, sel: string[], aspect: number, desktop = false): Layout {
  const slots: CardSlot[] = [];
  const seats = seatsFor(view, aspect);
  const tilt = elevationFor(aspect) * 0.86; // lean cards back so they face the camera
  const pendingCards = view.pending?.c ?? [];

  // --- Opponents: a small face-down fan per seat ---
  const crowded = seats.length > CROWDED;
  const maxBacks = crowded ? 3 : 5;
  for (const seat of seats) {
    const shown = Math.min(seat.count ?? 0, maxBacks);
    for (let j = 0; j < shown; j++) {
      slots.push({
        key: `b:${seat.id}:${j}`, card: null, zone: 'seat', owner: seat.id,
        ...seatPose(seat, aspect, j - (shown - 1) / 2, j * 0.004),
      });
    }
  }

  // --- Pile: the last five accepted cards in a row, newest on the right and on top ---
  const recent = view.pile.slice(-PILE_SHOWN);
  const pile = pileScale(aspect);
  const pileAt = pileZ(aspect);
  // Centred, except while cards wait beside it: an empty right half makes the table look lopsided.
  const pileLeft = pendingCards.length ? pileX(aspect, desktop) : 0;
  recent.forEach((card, i) => {
    const latest = i === recent.length - 1;
    slots.push({
      key: `c:${card}`, card, zone: 'pile', owner: null,
      pos: [pileLeft + (i - (recent.length - 1) / 2) * pileSpacing(crowded) * pile, 0.012 * (i + 1), pileAt],
      rot: [FACE_UP, jitter(card), 0],
      scale: (latest ? NEWEST_SCALE : 0.85) * pile,
    });
  });

  // --- Pending: hovering above the table, facing the camera, in play order from left to right ---
  if (view.pending) {
    const who = view.pending.u;
    const from = seats.find((s) => s.id === who);
    // Kept near the pile: players need to compare the cards with the ones already accepted.
    const base = pendingFront(aspect, holdsCards(view));
    const n = pendingCards.length;
    const shrink = n > 2 ? Math.max(0.6, 1 - 0.1 * (n - 2)) : 1; // a long run uses smaller cards
    const scale = base.scale * shrink;
    const beside = pendingBeside(aspect, desktop);
    // In front: centred, as wide as the hand. Beside: from the pile's right-hand neighbour to the table's edge.
    const room = beside ? RUN_RIGHT - RUN_LEFT - scale * CARD_W : 2 * handSpan(aspect);
    const gap = Math.min(0.8 * scale, room / Math.max(n - 1, 1));
    const first = beside ? RUN_LEFT + (scale * CARD_W) / 2 : base.pos[0] - ((n - 1) / 2) * gap;
    pendingCards.forEach((card, i) => {
      slots.push({
        key: `c:${card}`, card, zone: 'pending', owner: who,
        pos: [first + i * gap, base.pos[1], base.pos[2] + i * 0.014],
        scale,
        rot: [-tilt, 0, 0], bob: true,
        spawn: from ? seatPose(from, aspect) : undefined,
      });
    });
  }

  // --- My hand: a fan along the near edge (pending cards have already left it) ---
  const hand = view.hand.filter((c) => !pendingCards.includes(c));
  const size = handScale(aspect);
  const spacing = Math.min(0.78 * size, (2 * handSpan(aspect)) / Math.max(hand.length - 1, 1));
  hand.forEach((card, i) => {
    const t = i - (hand.length - 1) / 2;
    const raise = sel.includes(card) ? 0.42 * size : 0; // slide the selected card up along its own face
    slots.push({
      key: `c:${card}`, card, zone: 'hand', owner: view.me, pickable: true, spawn: DECK,
      pos: [
        t * spacing,
        HAND_Y + raise * Math.cos(tilt),
        // Each card sits a hair in front of the one to its left, so the fan overlaps consistently.
        HAND_Z + i * 0.014 - raise * Math.sin(tilt),
      ],
      rot: [-tilt, 0, -t * 0.045],
      scale: size,
    });
  });

  return { slots, seats };
}
