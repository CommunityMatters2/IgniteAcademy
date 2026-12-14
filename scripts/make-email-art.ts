/**
 * Generates the animated GIF banners used in reminder emails (public/email/*.gif).
 * Gmail and Outlook strip CSS animation, but animated GIFs play everywhere.
 *
 *   npx tsx scripts/make-email-art.ts
 *
 * Only needed when the artwork changes; the output is committed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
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

/** Green "I" bar with the soft offset shadow from the logo. */
function mark(ctx: SKRSContext2D, cx: number, cy: number, h: number) {
  const w = h * 0.2;
  ctx.fillStyle = "rgba(2,190,98,0.35)";
  ctx.fillRect(cx - w / 2 + w * 0.18, cy - h / 2 + w * 0.18, w, h);
  ctx.fillStyle = GREEN;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
}

/** Two gold arcs orbiting the mark. They're symmetric, so half a turn loops seamlessly. */
function orbit(ctx: SKRSContext2D, cx: number, cy: number, r: number, t: number) {
  const rot = t * Math.PI;
  ctx.strokeStyle = GOLD;
  ctx.lineCap = "round";
  ctx.lineWidth = 6;
  for (const base of [0, Math.PI]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, base + rot + 0.35, base + rot + 2.45);
    ctx.stroke();
  }
  // Sparkles ride the ends of the arcs.
  for (const base of [0, Math.PI]) {
    const a = base + rot + 2.75;
    sparkle(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 15 + 4 * Math.sin(TAU * t * 2));
  }
}

type Bit = { x: number; y: number; s: number; color: string; spin: number; phase: number };
const rand = (() => {
  let seed = 7; // deterministic: same art on every run
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
})();
const confetti: Bit[] = Array.from({ length: 16 }, () => ({
  x: rand() * W,
  y: rand(),
  s: 5 + rand() * 7,
  color: [GREEN, GOLD, "#FFFFFF", GOLD, GREEN][Math.floor(rand() * 5)],
  spin: rand() < 0.5 ? 1 : -1,
  phase: rand(),
}));

/** Confetti falls exactly one screen per loop, so frame 0 follows the last frame. */
function drawConfetti(ctx: SKRSContext2D, t: number, keepOut: (x: number, y: number) => boolean) {
  for (const b of confetti) {
    const y = ((b.y + t) % 1) * (H + 40) - 20;
    const x = b.x + Math.sin(TAU * (t + b.phase)) * 10;
    if (keepOut(x, y)) continue;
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
    ctx.globalAlpha = 0.35 + 0.65 * k;
    sparkle(ctx, x, y, r * (0.6 + 0.4 * k));
    ctx.globalAlpha = 1;
  });
}

/** Student banner: the IGNITE mark with a spinning orbit and confetti. */
function studentFrame(ctx: SKRSContext2D, t: number) {
  const cx = W / 2;
  const cy = H / 2;
  drawConfetti(ctx, t, (x, y) => Math.hypot(x - cx, y - cy) < 120);
  // Soft green glow (static: an animated gradient would bloat the GIF).
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 140);
  g.addColorStop(0, "rgba(2,190,98,0.22)");
  g.addColorStop(1, "rgba(2,190,98,0)");
  ctx.fillStyle = g;
  ctx.fillRect(cx - 150, cy - 150, 300, 300);
  orbit(ctx, cx, cy, 96, t);
  mark(ctx, cx, cy, 130 + 6 * Math.sin(TAU * t));
  twinkles(ctx, t, [
    [150, 70, 14],
    [640, 90, 12],
    [110, 220, 10],
    [680, 230, 15],
  ]);
}

/** Admin banner: a checklist card whose rows tick off one by one. */
function adminFrame(ctx: SKRSContext2D, t: number) {
  const cardW = 300;
  const cardH = 196;
  const x0 = (W - cardW) / 2;
  const y0 = (H - cardH) / 2;
  ctx.fillStyle = "#1E1E22";
  ctx.strokeStyle = "#2E2E34";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x0, y0, cardW, cardH, 22);
  ctx.fill();
  ctx.stroke();
  // Green header strip.
  ctx.fillStyle = GREEN;
  ctx.beginPath();
  ctx.roundRect(x0 + 24, y0 + 22, 90, 12, 6);
  ctx.fill();

  for (let i = 0; i < 3; i++) {
    const y = y0 + 70 + i * 40;
    const start = 0.12 + i * 0.2;
    // Each tick pops in (overshoots a little), then everything resets at the end of the loop.
    const p = t < start ? 0 : Math.min(1, (t - start) / 0.1);
    const fade = t > 0.9 ? 1 - (t - 0.9) / 0.1 : 1;
    const scale = p === 0 ? 0 : p < 1 ? 1.25 * p : 1;
    ctx.fillStyle = "#2E2E34";
    ctx.beginPath();
    ctx.arc(x0 + 40, y, 13, 0, TAU);
    ctx.fill();
    if (scale > 0) {
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(x0 + 40, y);
      ctx.scale(scale, scale);
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = BG;
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-1.5, 5);
      ctx.lineTo(6.5, -5);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = p > 0 && fade > 0.5 ? "#4A4A52" : "#3A3A42";
    ctx.beginPath();
    ctx.roundRect(x0 + 66, y - 6, [180, 140, 160][i], 12, 6);
    ctx.fill();
  }
  // A gold badge bounces on the card corner.
  const bob = Math.sin(TAU * t) * 6;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(x0 + cardW - 12, y0 + 10 + bob, 24, 0, TAU);
  ctx.fill();
  sparkle(ctx, x0 + cardW - 12, y0 + 10 + bob, 14, BG);
  twinkles(ctx, t, [
    [170, 80, 14],
    [610, 70, 12],
    [140, 230, 11],
    [650, 225, 15],
  ]);
}

function render(name: string, draw: (ctx: SKRSContext2D, t: number) => void) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const frames: Uint8ClampedArray[] = [];
  for (let f = 0; f < FRAMES; f++) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    draw(ctx, f / FRAMES);
    frames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, W, H).data));
  }
  // One shared palette (sampled from several frames) avoids colour flicker between frames.
  const sample = new Uint8ClampedArray(frames[0].length * 3);
  [0, Math.floor(FRAMES / 3), Math.floor((2 * FRAMES) / 3)].forEach((f, i) => sample.set(frames[f], i * frames[0].length));
  const colors: number[][] = quantize(sample, 63);
  while (colors.length < 63) colors.push([0, 0, 0]);
  // Index 63 is reserved as "transparent": after the first frame, pixels that didn't change
  // are left transparent so the previous frame shows through. That keeps the file small.
  const TRANSPARENT = 63;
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

mkdirSync("public/email", { recursive: true });
render("student-hero", studentFrame);
render("admin-hero", adminFrame);
