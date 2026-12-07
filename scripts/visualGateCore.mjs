/**
 * Pixel-level checks of the visual integrity gate (docs/VISUAL_QA.md, layer 3): pure functions over an RGBA buffer, no browser and no
 * dependencies, so vitest tests them on synthetic images (scripts/visualGateCore.test.ts) and scripts/visualGate.mjs runs them on real frames.
 * A frame passes when none of the checks below fails; each failure is a short sentence naming the check and the number.
 *
 * meta: { hour, weather: clear|partly|overcast|rain|storm|snow|fog, season, eye: boolean (eye-level frame: the top band is sky), kind }
 */

const clamp01 = x => Math.max(0, Math.min(1, x));

/** Shrink an RGBA buffer to at most `maxW` wide by box averaging (keeps the analysis cheap and the noise down). */
export function downsample(data, w, h, maxW = 192) {
  const k = Math.max(1, Math.floor(w / maxW));
  const W = Math.floor(w / k), H = Math.floor(h / k);
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const o = ((y * k + j) * w + x * k + i) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; }
    const n = k * k * 255, p = (y * W + x) * 3;
    out[p] = r / n; out[p + 1] = g / n; out[p + 2] = b / n;
  }
  return { px: out, W, H };
}

const lumOf = (px, i) => 0.2126 * px[i * 3] + 0.7152 * px[i * 3 + 1] + 0.0722 * px[i * 3 + 2];

/** Mean color of rows [y0, y1) as [r, g, b]. */
function bandMean(px, W, y0, y1) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 3; r += px[p]; g += px[p + 1]; b += px[p + 2]; n++; }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
}

/** Largest connected area of near-identical color, as a share of the frame (4-neighbour flood on a coarse color quantization). */
export function largestBlob(px, W, H) {
  const key = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) key[i] = (Math.round(px[i * 3] * 11) * 12 + Math.round(px[i * 3 + 1] * 11)) * 12 + Math.round(px[i * 3 + 2] * 11);
  const seen = new Uint8Array(W * H), stack = [];
  let best = 0;
  for (let s = 0; s < W * H; s++) {
    if (seen[s]) continue;
    let n = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(); n++;
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && !seen[i - 1] && key[i - 1] === key[s]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < W - 1 && !seen[i + 1] && key[i + 1] === key[s]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !seen[i - W] && key[i - W] === key[s]) { seen[i - W] = 1; stack.push(i - W); }
      if (y < H - 1 && !seen[i + W] && key[i + W] === key[s]) { seen[i + W] = 1; stack.push(i + W); }
    }
    if (n > best) best = n;
  }
  return best / (W * H);
}

export function analyze(data, w, h, meta) {
  const { px, W, H } = downsample(data, w, h);
  const N = W * H;
  const fail = [];
  const night = meta.hour < 5 || meta.hour > 20.2, dusk = !night && (meta.hour < 7 || meta.hour > 17.6);
  const foggy = meta.weather === 'fog', snowy = meta.weather === 'snow' || meta.season === 'winter', grey = ['overcast', 'rain', 'storm', 'fog', 'snow'].includes(meta.weather);

  // luminance statistics
  let sum = 0, sum2 = 0, crushed = 0, blown = 0;
  for (let i = 0; i < N; i++) { const l = lumOf(px, i); sum += l; sum2 += l * l; if (l < 0.03) crushed++; if (l > 0.97) blown++; }
  const mean = sum / N, std = Math.sqrt(Math.max(0, sum2 / N - mean * mean));
  const crushedF = crushed / N, blownF = blown / N;
  if (!Number.isFinite(mean)) fail.push('frame has non-finite pixels');
  if (std < (night ? 0.004 : 0.012)) fail.push(`frame is one flat color (luminance spread ${std.toFixed(3)})`);
  const [lo, hi] = night ? [0.008, 0.5] : dusk ? [0.04, 0.88] : [0.14, 0.9];
  if (mean < lo) fail.push(`frame is crushed dark (mean luminance ${mean.toFixed(3)} < ${lo})`);
  if (mean > hi) fail.push(`frame is blown out (mean luminance ${mean.toFixed(3)} > ${hi})`);
  if (!night && crushedF > 0.5) fail.push(`${(crushedF * 100).toFixed(0)}% of the frame is crushed black`);
  if (night && crushedF > 0.985) fail.push(`night frame is ${(crushedF * 100).toFixed(1)}% pure black (no moonlit shape at all)`);
  // (the eye inside a tree crown or against a wall: a large dark mass in daylight)
  let dark = 0;
  for (let i = 0; i < N; i++) if (lumOf(px, i) < 0.1) dark++;
  if (!night && dark / N > 0.3) fail.push(`${(dark / N * 100).toFixed(0)}% of a daytime frame is near-black (the camera inside geometry?)`);
  if (blownF > (snowy ? 0.55 : 0.3)) fail.push(`${(blownF * 100).toFixed(0)}% of the frame is blown to white`);

  // sky band and horizon (eye-level frames only)
  const band = Math.max(1, Math.floor(H * 0.1));
  const sky = bandMean(px, W, 0, band), ground = bandMean(px, W, Math.floor(H * 0.62), Math.floor(H * 0.95));
  if (meta.eye) {
    const [r, g, b] = sky, skyL = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (!night && !dusk) {
      if (!grey && meta.hour >= 9 && meta.hour <= 16.5 && !(b >= g * 0.97 && b > r + 0.03)) fail.push(`clear daytime sky is not blue (rgb ${[r, g, b].map(v => v.toFixed(2))})`);
      if (g < Math.min(r, b) - 0.04) fail.push(`sky is lavender / magenta (rgb ${[r, g, b].map(v => v.toFixed(2))})`);
    }
    if (night && skyL > 0.3) fail.push(`night sky is bright (luminance ${skyL.toFixed(2)})`);
    if (!foggy && !night) {
      const d = Math.hypot(sky[0] - ground[0], sky[1] - ground[1], sky[2] - ground[2]);
      if (d < 0.05) fail.push(`no horizon: sky band and ground band are the same color (distance ${d.toFixed(3)})`);
    }
  }

  // placeholder colors: missing-texture magenta anywhere, debug-gray in the lower part
  let magenta = 0, flatGray = 0, lower = 0;
  for (let i = 0; i < N; i++) {
    const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
    if (r > 0.8 && b > 0.8 && g < 0.3) magenta++;
    if (i >= N * 0.4) { lower++; const m = (r + g + b) / 3; if (Math.abs(r - g) < 0.008 && Math.abs(g - b) < 0.008 && m > 0.45 && m < 0.55) flatGray++; }
  }
  if (magenta / N > 0.002) fail.push(`${(magenta / N * 100).toFixed(2)}% saturated magenta (a missing material?)`);
  if (!grey && flatGray / lower > 0.04) fail.push(`${(flatGray / lower * 100).toFixed(1)}% of the lower frame is flat placeholder gray`);

  // one giant uniform blob
  const blob = largestBlob(px, W, H), blobMax = night || foggy || snowy ? 0.8 : 0.45;
  if (blob > blobMax) fail.push(`a single flat color fills ${(blob * 100).toFixed(0)}% of the frame (limit ${(blobMax * 100).toFixed(0)}%)`);

  // edge density: mean luminance gradient
  let edge = 0;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; edge += Math.abs(lumOf(px, i + 1) - lumOf(px, i)) + Math.abs(lumOf(px, i + W) - lumOf(px, i)); }
  edge /= 2 * N;
  const edgeLo = night || foggy ? 0.0008 : 0.0025;
  if (edge < edgeLo) fail.push(`frame has almost no detail (edge density ${edge.toFixed(4)})`);
  if (edge > 0.2) fail.push(`frame is noise (edge density ${edge.toFixed(3)})`);

  return { pass: fail.length === 0, failures: fail, stats: { mean: +mean.toFixed(3), std: +std.toFixed(3), crushed: +crushedF.toFixed(3), blown: +blownF.toFixed(3), blob: +blob.toFixed(2), edge: +edge.toFixed(4), sky: sky.map(v => +v.toFixed(2)), ground: ground.map(v => +v.toFixed(2)), magenta: +(magenta / N).toFixed(4) } };
}
export { clamp01 };
