/**
 * Canvas-drawn textures for the 3D table: card faces, the card back, and the
 * name labels above each seat. Everything is drawn with the 2D canvas API so
 * the 3D cards match the look of the DOM cards (same fonts, colours, animals).
 */
import { CanvasTexture, SRGBColorSpace } from 'three';
import { ANIMALS, COLOR_KEYS, parseCard, pips } from '../cards';

export interface Assets {
  /** The four animal faces, rasterised from the SVG symbols in index.html. */
  animals: HTMLImageElement[];
  /** Font stacks from the `--display` and `--body` tokens. */
  fonts: { display: string; body: string };
  colors: Record<'blue' | 'pink' | 'yellow' | 'ink' | 'chalk' | 'board' | 'boardDeep' | 'ledge' | 'ledgeEdge', string>;
}

const TEX_W = 256;
const TEX_H = 364; // same 1 : 1.42 ratio as the card mesh
/** Picture area of a card face, in texture units. */
const ART = { x: 40, y: 80, w: 176, h: 170 };
/** Card textures are drawn in TEX_W x TEX_H units, then rasterised this much larger so they stay sharp on phones. */
const TEX_SCALE = 1.5;

/** Read a design token from app.css so the 3D scene follows the same palette. */
function token(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Turn one `<symbol id="an-N">` from the page into an image the canvas can draw. */
function animalImage(index: number): Promise<HTMLImageElement> {
  const inner = document.getElementById(`an-${index}`)?.innerHTML ?? '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256">${inner}</svg>`;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`animal ${index} failed to load`));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

/** Wait for the web fonts (canvas text does not re-render when a font arrives late). */
async function fontsReady(fonts: Assets['fonts']): Promise<void> {
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
  const load = Promise.all([
    document.fonts.load(`700 56px ${fonts.display}`, 'หมูหมากาไก่123456?'),
    document.fonts.load(`600 44px ${fonts.body}`, 'รู้กฎ'),
  ]).then(() => undefined, () => undefined);
  await Promise.race([load, timeout]);
}

export async function loadAssets(): Promise<Assets> {
  const fonts = {
    display: token('--display', '"Playpen Sans Thai", sans-serif'),
    body: token('--body', '"Playpen Sans Thai", sans-serif'),
  };
  const [animals] = await Promise.all([Promise.all([0, 1, 2, 3].map(animalImage)), fontsReady(fonts)]);
  return {
    animals,
    fonts,
    colors: {
      blue: token('--c-blue', '#9ad6f0'),
      pink: token('--c-pink', '#f7b1c6'),
      yellow: token('--c-yellow', '#f7dc72'),
      ink: token('--card-ink', '#1f1b4d'),
      chalk: token('--chalk', '#f4f3ff'),
      board: token('--board', '#3b34a8'),
      boardDeep: token('--board-deep', '#29237d'),
      ledge: token('--ledge', '#b98a56'),
      ledgeEdge: token('--ledge-edge', '#d7ad7c'),
    },
  };
}

function makeCanvas(w: number, h: number, scale = 1): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  return [canvas, ctx];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function finish(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4; // keeps cards lying flat on the table readable
  return texture;
}

/**
 * Front of a card: number in two corners, that many animals, Thai word. Corners are transparent.
 * The picture area reaches far enough left that the animal still shows on the
 * strip that stays visible when the hand is fanned.
 */
export function faceTexture(assets: Assets, id: string): CanvasTexture {
  const { a, c, n } = parseCard(id);
  const [canvas, ctx] = makeCanvas(TEX_W, TEX_H, TEX_SCALE);

  roundRect(ctx, 0, 0, TEX_W, TEX_H, 34);
  ctx.fillStyle = assets.colors[COLOR_KEYS[c]];
  ctx.fill();

  ctx.fillStyle = assets.colors.ink;
  ctx.textBaseline = 'alphabetic';

  ctx.font = `700 64px ${assets.fonts.display}`;
  ctx.textAlign = 'left';
  ctx.fillText(String(n), 22, 72);
  ctx.save();
  ctx.translate(TEX_W - 22, TEX_H - 72);
  ctx.rotate(Math.PI);
  ctx.fillText(String(n), 0, 0);
  ctx.restore();

  // As many animals as the card's number. Nothing else on the face shows the animal, so the count stays honest.
  for (const p of pips(n)) {
    const size = p.s * ART.w;
    ctx.drawImage(assets.animals[a], ART.x + p.x * ART.w - size / 2, ART.y + p.y * ART.h - size / 2, size, size);
  }

  ctx.font = `700 62px ${assets.fonts.display}`;
  ctx.textAlign = 'center';
  ctx.fillText(ANIMALS[a], TEX_W / 2, 304);

  return finish(canvas);
}

/** Back of every card: a dark panel in a wooden frame with a question mark. */
export function backTexture(assets: Assets): CanvasTexture {
  const [canvas, ctx] = makeCanvas(TEX_W, TEX_H, TEX_SCALE);

  // A wide wooden frame keeps the back visible against the dark felt.
  roundRect(ctx, 0, 0, TEX_W, TEX_H, 34);
  ctx.fillStyle = assets.colors.ledgeEdge;
  ctx.fill();
  roundRect(ctx, 26, 26, TEX_W - 52, TEX_H - 52, 16);
  ctx.fillStyle = assets.colors.boardDeep;
  ctx.fill();

  ctx.fillStyle = assets.colors.chalk;
  ctx.font = `700 170px ${assets.fonts.display}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', TEX_W / 2, TEX_H / 2 + 8);

  return finish(canvas);
}

export type LabelKind = 'plain' | 'turn' | 'judge';

/** A name tag. Returns the texture and its width/height ratio for sizing the sprite. */
export function labelTexture(assets: Assets, text: string, kind: LabelKind): { texture: CanvasTexture; aspect: number } {
  const font = `600 46px ${assets.fonts.body}`;
  const [probe, probeCtx] = makeCanvas(1, 1);
  probeCtx.font = font;
  const textW = Math.ceil(probeCtx.measureText(text).width);
  probe.width = 0; // release

  const padX = 26;
  const w = textW + padX * 2;
  const h = 84;
  const [canvas, ctx] = makeCanvas(w, h);

  roundRect(ctx, 3, 3, w - 6, h - 6, 26);
  ctx.fillStyle = kind === 'turn' ? assets.colors.chalk : assets.colors.boardDeep;
  ctx.globalAlpha = kind === 'turn' ? 1 : 0.86;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 4;
  ctx.strokeStyle = kind === 'judge' ? assets.colors.yellow : assets.colors.chalk;
  ctx.stroke();

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = kind === 'turn' ? assets.colors.boardDeep : kind === 'judge' ? assets.colors.yellow : assets.colors.chalk;
  ctx.fillText(text, w / 2, h / 2 + 2);

  return { texture: finish(canvas), aspect: w / h };
}
