/**
 * Generates the animated GIF banners used in reminder emails (public/email/*.gif).
 * Gmail and Outlook strip CSS animation, but animated GIFs play everywhere.
 *
 *   npx tsx scripts/make-email-art.ts
 *
 * Both banners show the official full logo (public/brand/logo-full-dark.png: IA mark,
 * gold orbit and the IGNITE ACADEMY wordmark) unchanged in every frame, so clients that
 * only show the first frame (e.g. Outlook desktop) still show the complete logo. Only the
 * confetti and sparkles around it move.
 *
 * Only needed when the artwork changes; the output is committed. After changing it, bump
 * BANNER_VERSION in src/emails/parts.tsx so inboxes don't show a cached copy.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createCanvas, loadImage, type Image, type SKRSContext2D } from "@napi-rs/canvas";
// @ts-expect-error gifenc ships without types
import { GIFEncoder, applyPalette, quantize } from "gifenc";

const W = 780;
const H = 300;
const FRAMES = 24;
const DELAY = 85; // ms per frame → ~2 s loop
const BG = "#141416";
const GREEN = "#02BE62";
const GOLD = "#FDDD5A";
const TAU = Math.PI * 2;

/** Where the logo sits: centered, 262 px tall (the file is 1903 × 941). */
const LOGO_H = 262;
const LOGO_W = Math.round((LOGO_H * 1903) / 941);
const LOGO_X = Math.round((W - LOGO_W) / 2);
const LOGO_Y = Math.round((H - LOGO_H) / 2);
const inLogo = (x: number, y: number) => x > LOGO_X - 14 && x < LOGO_X + LOGO_W + 14 && y > LOGO_Y - 14 && y < LOGO_Y + LOGO_H + 14;

/** Four-point sparkle, like the ones on the IGNITE mark. */
function sparkle(ctx: SKRSContext2D, x: number, y: number, r: number, color = GOLD) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    const b = a + Math.PI / 4;
    ctx.lineTo(Math.cos(b) * r * 0.22, Math.sin(b) * r * 0.22);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

type Bit = { x: number; y: number; s: number; color: string; spin: number; phase: number };
const rand = (() => {
  let seed = 7; // deterministic: same art on every run
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
})();
/** Confetti only falls in the side margins, never over the logo. */
const confetti: Bit[] = Array.from({ length: 18 }, (_, i) => {
  const left = i % 2 === 0;
  const margin = LOGO_X - 20;
  return {
    x: left ? 10 + rand() * margin : W - 10 - rand() * margin,
    y: rand(),
    s: 5 + rand() * 7,
    color: [GREEN, GOLD, "#FFFFFF", GOLD, GREEN][Math.floor(rand() * 5)],
    spin: rand() < 0.5 ? 1 : -1,
    phase: rand(),
  };
});

/** Confetti falls exactly one screen per loop, so frame 0 follows the last frame. */
function drawConfetti(ctx: SKRSContext2D, t: number) {
  for (const b of confetti) {
    const y = ((b.y + t) % 1) * (H + 40) - 20;
    const x = b.x + Math.sin(TAU * (t + b.phase)) * 8;
    if (inLogo(x, y)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(b.spin * TAU * (t + b.phase));
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = b.color;
    ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
    ctx.restore();
  }
}

function twinkles(ctx: SKRSContext2D, t: number, spots: [number, number, number][]) {
  spots.forEach(([x, y, r], i) => {
    const k = 0.5 + 0.5 * Math.sin(TAU * (t + i / spots.length));
    ctx.globalAlpha = 0.3 + 0.7 * k;
    sparkle(ctx, x, y, r * (0.55 + 0.45 * k));
    ctx.globalAlpha = 1;
  });
}

function drawLogo(ctx: SKRSContext2D, logo: Image) {
  // Soft green glow behind the mark (static, so it adds nothing to the file size).
  const cx = W / 2;
  const cy = LOGO_Y + LOGO_H * 0.36;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 130);
  g.addColorStop(0, "rgba(2,190,98,0.16)");
  g.addColorStop(1, "rgba(2,190,98,0)");
  ctx.fillStyle = g;
  ctx.fillRect(cx - 140, cy - 140, 280, 280);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(logo, LOGO_X, LOGO_Y, LOGO_W, LOGO_H);
}

const SIDE_SPARKLES: [number, number, number][] = [
  [70, 62, 13],
  [210, 40, 9],
  [705, 70, 12],
  [575, 44, 9],
  [95, 238, 10],
  [690, 232, 14],
];

/** Student banner: the full logo with confetti and twinkling sparkles. */
function studentFrame(ctx: SKRSContext2D, t: number, logo: Image) {
  drawConfetti(ctx, t);
  drawLogo(ctx, logo);
  twinkles(ctx, t, SIDE_SPARKLES);
}

/** Admin banner: the full logo with calmer twinkling sparkles (no confetti). */
function adminFrame(ctx: SKRSContext2D, t: number, logo: Image) {
  drawLogo(ctx, logo);
  twinkles(ctx, t, [...SIDE_SPARKLES, [150, 150, 8], [632, 150, 8]]);
}

function render(name: string, logo: Image, draw: (ctx: SKRSContext2D, t: number, logo: Image) => void) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const frames: Uint8ClampedArray[] = [];
  for (let f = 0; f < FRAMES; f++) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    draw(ctx, f / FRAMES, logo);
    frames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data));
  }
  // One shared palette (sampled from several frames) avoids colour flicker between frames.
  const sample = new Uint8ClampedArray(frames[0].length * 3);
  [0, Math.floor(FRAMES / 3), Math.floor((2 * FRAMES) / 3)].forEach((f, i) => sample.set(frames[f], i * frames[0].length));
  const colors: number[][] = quantize(sample, 127);
  while (colors.length < 127) colors.push([0, 0, 0]);
  // Index 127 is reserved as "transparent": after the first frame, pixels that didn't change
  // are left transparent so the previous frame shows through. That keeps the file small.
  const TRANSPARENT = 127;
  const palette = [...colors, [255, 0, 255]];
  const gif = GIFEncoder();
  let prev: Uint8Array | null = null;
  for (const data of frames) {
    const index: Uint8Array = applyPalette(data, colors);
    const out = new Uint8Array(index);
    if (prev) for (let p = 0; p < out.length; p++) if (index[p] === prev[p]) out[p] = TRANSPARENT;
    gif.writeFrame(out, W, H, {
      palette,
      delay: DELAY,
      repeat: 0,
      dispose: 1, // keep the previous frame underneath
      ...(prev ? { transparent: true, transparentIndex: TRANSPARENT } : {}),
    });
    prev = index;
  }
  gif.finish();
  const bytes: Uint8Array = gif.bytes();
  writeFileSync(`public/email/${name}.gif`, bytes);
  console.log(`✓ public/email/${name}.gif  ${(bytes.length / 1024).toFixed(0)} KB`);
}

async function main() {
  const logo = await loadImage("public/brand/logo-full-dark.png");
  mkdirSync("public/email", { recursive: true });
  render("student-hero", logo, studentFrame);
  render("admin-hero", logo, adminFrame);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
