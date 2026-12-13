import { hallWithCorridor, pillarHall, rooms, type Room } from "../core/rooms";
import { tapSound } from "../core/tap";
import { SAMPLE_RATE } from "../core/render";
import type { Req, Res } from "./worker";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const allRooms: Room[] = [...rooms, hallWithCorridor(), pillarHall()];
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

// ---------- state ----------
let room = allRooms[0]!;
const pose = { x: 0, y: 0, facing: Math.PI / 2 };
const keys = new Set<string>();
let ctx: AudioContext | null = null;
let tapBuf: AudioBuffer | null = null;
const stats = { lastTapComputeMs: NaN, lastTapLatencyMs: NaN, lastStepComputeMs: NaN, taps: 0, steps: 0, errors: [] as string[] };
(window as any).__demo = { stats, pose: () => ({ ...pose }), tap: () => tap(), step: () => step(), move: (dx: number, dy: number) => { pose.x += dx; pose.y += dy; }, setRoom: (id: string) => setRoom(id), enableAudio: () => enableAudio() };

// ---------- worker RPC with pose cache ----------
let reqId = 0;
const pending = new Map<number, (r: Res) => void>();
worker.onmessage = (e: MessageEvent<Res>) => { pending.get(e.data.id)?.(e.data); pending.delete(e.data.id); };
worker.onerror = (e) => { stats.errors.push(String(e.message)); };
const request = (quality: Req["quality"], p = pose): Promise<Res> =>
  new Promise((resolve) => { const id = ++reqId; pending.set(id, resolve); worker.postMessage({ id, roomId: room.id, x: p.x, y: p.y, facing: p.facing, quality } satisfies Req); });

interface Cached { roomId: string; x: number; y: number; facing: number; res: Res }
let cache: Cached | null = null;
let cacheInflight: Promise<void> | null = null;
const near = (c: Cached) => c.roomId === room.id && Math.hypot(c.x - pose.x, c.y - pose.y) < 0.15 && Math.abs(Math.atan2(Math.sin(c.facing - pose.facing), Math.cos(c.facing - pose.facing))) < 0.07;

/** 姿勢が止まったら先読みして、叩いた瞬間に遅延なく鳴らせるようにする */
let prefetchTimer = 0;
function schedulePrefetch() {
  clearTimeout(prefetchTimer);
  prefetchTimer = window.setTimeout(() => {
    const p = { ...pose }, rid = room.id;
    cacheInflight = request("tap", p).then((res) => { cache = { roomId: rid, x: p.x, y: p.y, facing: p.facing, res }; });
  }, 120);
}

// ---------- audio ----------
async function enableAudio() {
  if (ctx) return;
  ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  await ctx.resume();
  const t = tapSound(ctx.sampleRate);
  tapBuf = ctx.createBuffer(1, t.length, ctx.sampleRate);
  tapBuf.copyToChannel(t as Float32Array<ArrayBuffer>, 0);
  $<HTMLButtonElement>("btn-audio").disabled = true;
  schedulePrefetch();
}

function play(res: Res, gain: number, dryGain: number) {
  if (!ctx || !tapBuf) return;
  const buf = ctx.createBuffer(2, res.L.length, ctx.sampleRate);
  buf.copyToChannel(res.L as Float32Array<ArrayBuffer>, 0);
  buf.copyToChannel(res.R as Float32Array<ArrayBuffer>, 1);
  const src = ctx.createBufferSource(); src.buffer = tapBuf;
  const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = gain;
  const dry = ctx.createGain(); dry.gain.value = dryGain;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.ratio.value = 12;
  src.connect(dry).connect(ctx.destination);
  src.connect(conv).connect(wet).connect(lim).connect(ctx.destination);
  src.start();
  src.onended = () => { conv.disconnect(); wet.disconnect(); };
}

async function tap() {
  if (!ctx) await enableAudio();
  const t0 = performance.now();
  stats.taps++;
  let res: Res;
  if (cache && near(cache)) res = cache.res;
  else { res = await request("tap"); cache = { roomId: room.id, x: pose.x, y: pose.y, facing: pose.facing, res }; }
  // 転送済みバッファはワーカー側から移管されているので、再利用のため複製して再生する
  const playable: Res = { ...res, L: res.L.slice(), R: res.R.slice() };
  play(playable, 1, 1);
  stats.lastTapComputeMs = res.ms;
  stats.lastTapLatencyMs = performance.now() - t0;
}

let stepAt = 0;
async function step() {
  if (!ctx || !$<HTMLInputElement>("steps").checked) return;
  const res = await request("step");
  stats.lastStepComputeMs = res.ms; stats.steps++;
  play(res, 0.5, 0.25);
}

// ---------- world ----------
function setRoom(id: string) {
  room = allRooms.find((r) => r.id === id)!;
  $<HTMLSelectElement>("room").value = id;
  Object.assign(pose, room.start);
  cache = null;
  schedulePrefetch();
}

const RADIUS = 0.3;
function blocked(x: number, y: number): boolean {
  for (const w of room.world.walls) {
    const ex = w.bx - w.ax, ey = w.by - w.ay, l2 = ex * ex + ey * ey;
    const t = Math.max(0, Math.min(1, ((x - w.ax) * ex + (y - w.ay) * ey) / l2));
    if (Math.hypot(x - (w.ax + t * ex), y - (w.ay + t * ey)) < RADIUS) return true;
  }
  return false;
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let moved = false;
  const turn = (keys.has("ArrowLeft") || keys.has("q") ? 1 : 0) - (keys.has("ArrowRight") || keys.has("e") ? 1 : 0);
  if (turn) { pose.facing += turn * 2.2 * dt; moved = true; }
  const fwd = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0), side = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0);
  if ((fwd || side) && !blindMode) {
    const v = 2 * dt, c = Math.cos(pose.facing), s = Math.sin(pose.facing);
    const nx = pose.x + (c * fwd + s * side) * v, ny = pose.y + (s * fwd - c * side) * v;
    if (!blocked(nx, ny)) { pose.x = nx; pose.y = ny; moved = true; if (now > stepAt) { stepAt = now + 550; void step(); } }
  }
  if (moved) schedulePrefetch();
  if (!blindMode) draw();
  hud();
  requestAnimationFrame(frame);
}

function draw() {
  const cv = $<HTMLCanvasElement>("map"), g = cv.getContext("2d")!;
  g.clearRect(0, 0, cv.width, cv.height);
  const xs = room.world.walls.flatMap((w) => [w.ax, w.bx]), ys = room.world.walls.flatMap((w) => [w.ay, w.by]);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  const sc = Math.min(cv.width / (x1 - x0), cv.height / (y1 - y0));
  const X = (x: number) => (x - x0) * sc, Y = (y: number) => cv.height - (y - y0) * sc;
  const col: Record<string, string> = { wood: "#c93", ruinStone: "#99a", rock: "#a76", cloth: "#6a8" };
  g.lineWidth = 3;
  for (const w of room.world.walls) { g.strokeStyle = col[w.mat.name] ?? "#fff"; g.beginPath(); g.moveTo(X(w.ax), Y(w.ay)); g.lineTo(X(w.bx), Y(w.by)); g.stroke(); }
  g.save(); g.translate(X(pose.x), Y(pose.y)); g.rotate(-pose.facing);
  g.fillStyle = "#4c8"; g.beginPath(); g.moveTo(10, 0); g.lineTo(-7, 6); g.lineTo(-7, -6); g.closePath(); g.fill(); g.restore();
}

const f = (x: number) => (Number.isFinite(x) ? x.toFixed(0) : "-");
function hud() {
  $("hud").textContent = `${room.title} | pos (${pose.x.toFixed(1)}, ${pose.y.toFixed(1)}) | 叩き: IR生成 ${f(stats.lastTapComputeMs)}ms / 叩いてから発音まで ${f(stats.lastTapLatencyMs)}ms | 足音IR ${f(stats.lastStepComputeMs)}ms`;
}

// ---------- blind test ----------
let blindMode = false;
const answers: { room: string; size: string; material: string; truthSize: string; truthMat: string; taps: number }[] = [];
let queue: Room[] = [];
let tapsThisRoom = 0;
function startBlind() {
  blindMode = true; answers.length = 0; $("blind-result").innerHTML = "";
  queue = [...rooms, ...rooms].sort(() => Math.random() - 0.5);
  $("explore").hidden = true; $("blind").hidden = false;
  nextBlind();
}
function nextBlind() {
  const r = queue.shift();
  if (!r) return finishBlind();
  room = r; Object.assign(pose, r.start); pose.facing = Math.random() * Math.PI * 2; cache = null; tapsThisRoom = 0;
  document.querySelectorAll<HTMLInputElement>("#blind input[type=radio]").forEach((i) => (i.checked = false));
  $("blind-progress").textContent = `${10 - queue.length} / 10`;
  schedulePrefetch();
}
function finishBlind() {
  const ok = (k: "size" | "mat") => answers.filter((a) => (k === "size" ? a.size === a.truthSize : a.material === a.truthMat)).length;
  $("blind-result").innerHTML = `<p>広さ ${ok("size")}/${answers.length}、素材 ${ok("mat")}/${answers.length}（偶然正答: 広さ 25%、素材 33%）</p><pre>${JSON.stringify(answers, null, 1)}</pre>`;
  (window as any).__blind = answers;
}
$("btn-blind").onclick = async () => { await enableAudio(); startBlind(); };
$("btn-answer").onclick = () => {
  const v = (n: string) => document.querySelector<HTMLInputElement>(`input[name=${n}]:checked`)?.value;
  const size = v("size"), mat = v("mat");
  if (!size || !mat) return;
  answers.push({ room: room.id, size, material: mat, truthSize: room.truth.size, truthMat: room.truth.material, taps: tapsThisRoom });
  nextBlind();
};
$("btn-blind-stop").onclick = () => { blindMode = false; queue = []; finishBlind(); $("explore").hidden = false; };

// ---------- wiring ----------
const sel = $<HTMLSelectElement>("room");
allRooms.forEach((r) => sel.add(new Option(r.title, r.id)));
sel.onchange = () => setRoom(sel.value);
$("btn-audio").onclick = () => void enableAudio();
window.addEventListener("keydown", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === " ") { e.preventDefault(); if (!e.repeat) { tapsThisRoom++; void tap(); } return; }
  keys.add(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
setRoom(allRooms[0]!.id);
requestAnimationFrame(frame);
