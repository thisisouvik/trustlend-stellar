// Original 30-bar score. Sample-accurate, seeded synthesis, no recordings.
import fs from "node:fs";
const sr = 48000,
  n = 60 * sr,
  L = new Float32Array(n),
  R = new Float32Array(n),
  tau = 2 * Math.PI;
let seed = 904;
const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1;
function sound(s, d, pan, gen) {
  const start = Math.round(s * sr),
    l = Math.sqrt(1 - pan),
    r = Math.sqrt(1 + pan);
  for (let j = 0; j < d * sr && j + start < n; j++) {
    const t = j / sr,
      v = gen(t) * Math.min(1, (d - t) * 80);
    L[start + j] += l * v;
    R[start + j] += r * v;
  }
}
function note(s, p, d, g, pan = 0, kind = "key") {
  const f = 440 * 2 ** ((p - 69) / 12);
  sound(s, d, pan, (t) => {
    const x = tau * f * t;
    if (kind === "pad")
      return (
        g *
        Math.sin((Math.PI * t) / d) ** 1.4 *
        (Math.sin(x) + 0.55 * Math.sin(x * 1.002) + 0.18 * Math.sin(x * 2))
      );
    const b = kind === "bass",
      bell = kind === "bell";
    return (
      g *
      Math.min(1, t * (b ? 65 : 350)) *
      Math.exp(-t * (bell ? 3.3 : b ? 3 : 4.5)) *
      (Math.sin(x + 0.45 * Math.sin(2 * x) * Math.exp(-13 * t)) +
        0.23 * Math.sin(x * (bell ? 3.012 : 2)) * Math.exp(-3 * t) +
        0.1 * Math.sin(3 * x))
    );
  });
}
const chords = [
  [38, 57, 61, 64, 66],
  [42, 57, 61, 64, 69],
  [33, 56, 59, 61, 64],
  [40, 56, 59, 62, 66],
  [38, 54, 57, 61, 64],
  [37, 52, 56, 59, 64],
  [35, 54, 57, 61, 66],
  [40, 56, 59, 64, 68],
];
for (let i = 0; i < 30; i++) {
  const s = i * 2,
    c = chords[i >= 28 ? 2 : i % 8],
    full = (i >= 3 && i < 12) || (i >= 14 && i < 26);
  for (let k = 1; k < 5; k++) {
    note(s + 0.025 * k, c[k], 2.7, 0.038, (k - 2.5) * 0.38, "pad");
    note(s + 0.012 * k, c[k], 1.35, 0.064, (k - 2.5) * 0.34);
  }
  if (i === 29) break;
  for (const u of full ? [0, 0.75, 1.25, 1.75] : [0, 1.25])
    note(s + u, c[0] + (u === 1.75 ? 12 : 0), 0.57, 0.19, 0, "bass");
  if (i % 4 !== 3 || i >= 26)
    for (const [k, u] of i % 2
      ? [
          [2, 0.25],
          [3, 0.625],
          [4, 1.25],
        ]
      : [
          [4, 0.375],
          [3, 0.75],
          [2, 1.125],
          [1, 1.75],
        ]) {
      note(s + u, c[k] + 12, 1.1, 0.07, (k - 2) * 0.28, "bell");
      note(s + u + 0.375, c[k] + 12, 0.7, 0.018, -(k - 2) * 0.34, "bell");
    }
  for (const u of full ? [0, 0.5, 1, 1.5] : [0]) {
    sound(
      s + u,
      0.34,
      0,
      (t) => 0.48 * Math.sin(tau * (49 * t + 2.9 * (1 - Math.exp(-41 * t)))) * Math.exp(-14 * t),
    );
  }
  if (full) {
    for (let j = 0; j < 16; j++) {
      let a = 0;
      sound(s + j * 0.125 + (j % 2 ? 0.011 : 0), 0.12, j % 4 === 2 ? 0.36 : -0.38, (t) => {
        const v = noise(),
          h = v - a;
        a = v;
        return (j % 4 === 2 ? 0.049 : 0.017) * h * Math.exp(-t * (j % 4 === 2 ? 34 : 110));
      });
    }
    for (const u of [0.5, 1.5])
      sound(s + u, 0.2, 0, (t) => 0.135 * (noise() + 0.5 * Math.sin(tau * 181 * t)) * Math.exp(-24 * t));
  }
}
for (const s of [2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 56]) {
  let v = 0;
  sound(s - 0.42, 0.59, s % 4 ? 0.24 : -0.24, (t) => {
    v = 0.87 * v + 0.13 * noise();
    return 0.19 * v * Math.sin((Math.PI * t) / 0.59) ** 3;
  });
}
for (const s of [1.5, 8.5, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 57]) {
  note(s, 85, 0.45, 0.046, -0.25, "bell");
  note(s + 0.11, 92, 0.55, 0.037, 0.22, "bell");
}
const out = Buffer.alloc(n * 4);
for (let i = 0; i < n; i++) {
  const env = Math.min(1, i / 400, (n - i) / 57000);
  for (const [j, a] of [L, R].entries()) {
    const d = i > 18000 ? a[i - 18000] * 0.12 : 0;
    out.writeInt16LE(Math.round(30400 * env * Math.tanh((a[i] + d) * 1.48)), 4 * i + 2 * j);
  }
}
fs.mkdirSync("work", { recursive: true });
fs.writeFileSync("work/score.pcm", out);
