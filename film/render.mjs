import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const W = 1920,
  H = 1080,
  fps = 30,
  c = createCanvas(W, H),
  x = c.getContext("2d");
for (const weight of [500, 700])
  GlobalFonts.registerFromPath(
    "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-" +
      weight +
      "-normal.woff",
    "J" + weight,
  );
const imgs = {};
for (const name of fs.readdirSync("assets").filter((n) => n.endsWith(".png")))
  imgs[name.slice(0, -4)] = await loadImage("assets/" + name);
const pi = Math.PI,
  clamp = (t) => Math.min(1, Math.max(0, t)),
  lerp = (a, b, t) => a + (b - a) * t;
function ease(t, d = 0, l = 0.55) {
  t = clamp((t - d) / l);
  return 1 - (1 - t) ** 4;
}
function smooth(t, d = 0, l = 0.7) {
  t = clamp((t - d) / l);
  return t * t * t * (10 + t * (-15 + 6 * t));
}
const mint = "#64f0ce",
  white = "#fafaff",
  ink = "#13172a",
  violet = "#6143e9";
function path(points) {
  x.beginPath();
  points.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
  x.closePath();
}
function fill(col) {
  x.fillStyle = col;
  x.fill();
}
function grad(x1, y1, x2, y2, colors) {
  const g = x.createLinearGradient(x1, y1, x2, y2);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}
function round(l, t, w, h, r) {
  x.beginPath();
  x.roundRect(l, t, w, h, r);
}
function type(word, X, Y, size, color = white, bold = true) {
  x.font = size + "px J" + (bold ? 700 : 500);
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  x.fillStyle = color;
  const m = x.measureText(word);
  x.fillText(word, X, Y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}
function line(text, t, y = 146, dark = true, size = 79) {
  const reveal = ease(t, 0, 0.58);
  x.save();
  x.beginPath();
  x.rect(0, y - size, W, size * 1.75);
  x.clip();
  type(text, 960, y + size * 1.4 * (1 - reveal), size, dark ? white : ink);
  x.restore();
}
function ground(dark) {
  const canvas = createCanvas(W, H),
    ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(910, 735, 30, 1020, 550, 1150);
  const palette = dark
    ? ["#4533a0", "#221852", "#100f26", "#0a0c16"]
    : ["#dbd9ff", "#efeaff", "#f8f9ff", "#dfdffe"];
  palette.forEach((color, i) => g.addColorStop(i / 3, color));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const p = ctx.getImageData(0, 0, W, H);
  let seed = 4;
  for (let i = 0; i < p.data.length; i += 4) {
    const v = ((seed = Math.imul(seed, 48271) >>> 0) / 4294967296) * 4 - 2;
    for (let j = 0; j < 3; j++) p.data[i + j] += v;
  }
  ctx.putImageData(p, 0, 0);
  return canvas;
}
const grounds = [ground(false), ground(true)];
function bg(dark, t) {
  x.drawImage(grounds[+dark], 0, 0);
  x.save();
  x.translate(960, 765);
  x.rotate(0.09 * Math.sin(t * 1.3) - 0.095);
  for (let j = 0; j < 6; j++) {
    x.beginPath();
    x.ellipse(0, 0, 795 + 87 * j, 330 + 39 * j, 0, 0, 2 * pi);
    x.lineWidth = 1.6;
    x.strokeStyle = dark ? "#c7baff23" : "#6c53df23";
    x.stroke();
    const a = t * 0.46 + j * 1.8;
    x.beginPath();
    x.arc((795 + 87 * j) * Math.cos(a), (330 + 39 * j) * Math.sin(a), j % 2 ? 4 : 7, 0, 2 * pi);
    fill(dark ? "#afa0ff" : "#8d78ef");
  }
  x.restore();
}
// Orthographic glass stack. Top and edges are independently shaded in camera space.
function stack(t, X, Y, w, angle, gap, pitch = 0.42) {
  x.save();
  x.translate(X, Y);
  for (let layer = 2; layer >= 0; layer--) {
    const radius = w * (1 + 0.03 * Math.sin(t * 2 + layer));
    const pts = Array.from({ length: 4 }, (_, j) => [
      Math.cos(angle + (pi * j) / 2) * radius,
      Math.sin(angle + (pi * j) / 2) * pitch * radius + (layer - 1) * gap,
    ]);
    const thick = w * 0.118;
    for (let j = 0; j < 4; j++) {
      const a = pts[j],
        b = pts[(j + 1) % 4];
      if (a[0] <= b[0]) continue;
      path([a, b, [b[0], b[1] + thick], [a[0], a[1] + thick]]);
      fill(grad(a[0], 0, b[0], 0, ["#eee8ff", "#734be9", "#352296", "#9e83ff", "#4020bb", "#c9acf9"]));
    }
    path(pts);
    fill(grad(-radius, -gap, radius, gap, ["#c2caff", "#7655fa", "#bfabff", "#6741dc", "#3d28cb"]));
    x.strokeStyle = "#eeeaff";
    x.lineWidth = 2.8;
    x.stroke();
    x.save();
    x.clip();
    let z = radius * (2.3 * ((t * 0.45 + 0.16 * layer) % 1) - 1.15);
    x.fillStyle = grad(z - 145, 0, z + 145, 75, ["#ffffff00", "#ffffff75", "#ffffff00"]);
    x.fillRect(-w * 1.2, -900, w * 2.4, 1800);
    x.restore();
  }
  x.restore();
}
function mark(X, Y, s) {
  x.save();
  x.translate(X - s / 2, Y - s / 2);
  x.scale(s / 36, s / 36);
  path([
    [18, 1],
    [35, 10],
    [18, 19],
    [1, 10],
  ]);
  fill("#8467ff");
  path([
    [1, 15],
    [18, 24],
    [35, 15],
    [35, 21],
    [18, 30],
    [1, 21],
  ]);
  fill("#b6a2ff");
  path([
    [1, 24],
    [18, 33],
    [35, 24],
    [35, 27],
    [18, 36],
    [1, 27],
  ]);
  fill("#6246f6");
  x.restore();
}
function brand(y, s, t) {
  x.save();
  x.translate(960, y);
  const scale = 1 + 0.32 * (1 - ease(t, 0, 0.6));
  x.scale(scale, scale);
  mark(-2.71 * s, 0, s * 1.17);
  type("TrustLend", 0.75 * s, 0, s);
  x.restore();
}
function check(t, X, Y) {
  const a = ease(t, 0, 0.46);
  x.save();
  x.translate(X, Y);
  x.scale(1 + 0.55 * (1 - a), 1 + 0.55 * (1 - a));
  x.beginPath();
  x.arc(0, 0, 70, 0, 2 * pi * a);
  fill(mint);
  x.beginPath();
  x.moveTo(-32, 1);
  x.lineTo(-9, 23);
  x.lineTo(35, -22);
  x.strokeStyle = "#102946";
  x.lineCap = "round";
  x.lineJoin = "round";
  x.lineWidth = 14;
  x.setLineDash([120 * smooth(t, 0.15, 0.36), 130]);
  x.stroke();
  x.restore();
}
// Camera positions use CSS pixels from a 2x product capture.
function crop(name, box, frame, zoom = 1) {
  const [cx, cy, sw] = box,
    [X, Y, width, height] = frame;
  const scale = (width / sw) * zoom;
  x.save();
  round(X - width / 2, Y - height / 2, width, height, 32);
  x.clip();
  const h = height / scale;
  x.drawImage(
    imgs[name],
    2 * cx - width / scale,
    2 * cy - h,
    (width * 2) / scale,
    2 * h,
    X - width / 2,
    Y - height / 2,
    width,
    height,
  );
  x.restore();
  round(X - width / 2, Y - height / 2, width, height, 32);
  x.lineWidth = 2.5;
  x.strokeStyle = "#ffffff75";
  x.stroke();
}
function pointer(X, Y, t) {
  x.save();
  x.translate(X + 185 * (1 - ease(t, 0, 0.46)), Y + 214 * (1 - ease(t, 0, 0.46)));
  const s = ease(t, 0, 0.15) * (1 - 0.22 * Math.sin(clamp((t - 0.47) / 0.22) * pi));
  x.scale(s, s);
  path([
    [0, 0],
    [13, 64],
    [26, 48],
    [40, 75],
    [53, 68],
    [39, 42],
    [61, 39],
  ]);
  fill("#1b1534");
  x.lineWidth = 4;
  x.lineJoin = "round";
  x.strokeStyle = white;
  x.stroke();
  x.restore();
}
const scenes = [
  [0, "opening"],
  [4, "brand"],
  [8, "auth", "Start with your Stellar wallet.", [1090, 514, 527], [1090, 576, 545], false],
  [12, "request", "How much do you need?", [665, 380, 752], [490, 371, 407], false],
  [16, "request", "Review the term and rate.", [528, 501, 460], [655, 810, 725], false],
  [20, "amount"],
  [23, "marketplace", "See who you’re funding.", [847, 611, 1140], [583, 602, 422], true],
  [27, "marketplace", "Compare rates and terms.", [622, 609, 620], [1160, 604, 457], true],
  [30, "pools", "Prefer a lending pool?", [842, 470, 1130], [565, 436, 566], false],
  [34, "lender-portfolio-dark", "Track your interest in XLM.", [845, 318, 1190], [850, 289, 385], true],
  [38, "repay", "Repay in full or in part.", [845, 602, 1140], [627, 632, 679], false],
  [42, "tasks", "Repayments count toward trust.", [843, 459, 1145], [975, 471, 323], false],
  [
    46,
    "borrower-dashboard-light",
    "Your score helps set your limit.",
    [422, 270, 285],
    [563, 267, 596],
    false,
  ],
  [50, "landing-dark", "Open source. Built on Stellar.", [1023, 372, 784], [717, 431, 1320], true],
  [54, "outro"],
];
function render(time) {
  const idx = scenes.findLastIndex((s) => s[0] <= time),
    [start, shot, text, A, B, dark] = scenes[idx];
  const t = time - start,
    d = (scenes[idx + 1]?.[0] ?? 60) - start;
  x.save();
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "low";
  bg(dark ?? true, Math.min(time, 59));
  if (shot === "opening") {
    const move = ease(t, 0, 1.2),
      hit = smooth(t, 0.75, 0.66),
      exit = smooth(t, 3.55, 0.55);
    stack(
      t,
      960,
      751 + exit * 440,
      335 + 170 * (1 - move),
      0.04 + (1 - move) * 1.23 + 0.13 * Math.sin(t * 1.4),
      103 + 80 * (1 - hit),
      0.38,
    );
    if (t < 1.05) {
      type("500 XLM", 960, 232 - 70 * smooth(t, 0.86, 0.2), 137 + 40 * (1 - move));
      type("Loan balance", 960, 373, 54, "#c4bbff", false);
    } else {
      check(t - 1.05, 960, 447 + 40 * (1 - hit));
      line("Loan repaid.", t - 1.05, 173, true, 112);
      if (t > 1.9) line("What stays with you?", t - 1.9, 300, true, 66);
    }
  } else if (shot === "brand") {
    const a = ease(t, 0, 0.8);
    brand(246 + (1 - a) * 145, 121, t);
    line("Your repayment history.", t - 0.38, 474, true, 92);
    if (t > 1.6) line("Borrow and lend on Stellar Testnet.", t - 1.6, 636, true, 65);
    stack(t, 960, 1120 - 240 * ease(t, 0.6, 1.2), 245, t * 0.25, 48, 0.29);
  } else if (shot === "amount") {
    const a = smooth(t, 0.27, 1.5);
    line(t < 1.5 ? "Maya requests 500 XLM." : "A lender reviews it.", t % 1.5, 169, true, 94);
    const px = lerp(460, 1460, a),
      py = 728 - 135 * Math.sin(pi * a);
    for (const [j, xx] of [460, 1460].entries()) {
      stack(t, xx, 743, 211, 0.25 * (j ? 1 : -1) * Math.cos(t * 1.6), 57);
      type(j ? "Lender" : "Borrower", xx, 977, 53, (j ? a : 1 - a) > 0.5 ? mint : white);
    }
    x.beginPath();
    x.moveTo(460, 510);
    x.bezierCurveTo(650, 210, 1270, 210, 1460, 510);
    x.setLineDash([9, 19]);
    x.lineWidth = 3;
    x.strokeStyle = "#bcb5ff";
    x.stroke();
    x.setLineDash([]);
    round(px - 195, py - 300, 390, 136, 68);
    fill(mint);
    type("500 XLM", px, py - 232, 66, ink);
  } else if (shot === "outro") {
    const a = smooth(t, 1.3, 1.0),
      stop = Math.min(t, 4.95);
    if (t < 2.04) {
      stack(t, 960, 661 + 640 * a, 414 + 110 * (1 - ease(t)), 0.09 + t * 0.73, 108, 0.42);
      line("Try both sides on testnet.", t, 198 - 370 * a, true, 85);
    }
    if (t >= 1.85) {
      const u = t - 1.85;
      const settle = smooth(stop, 3.58, 1.38);
      brand(430 + 260 * (1 - ease(u)) - 102 * settle, 155 - 23 * settle, u);
      line("trustlendborrow.vercel.app", u - 0.59, 657 - 58 * settle, true, 62 + 12 * settle);
      const b = smooth(stop, 2.56, 1.35) * (1 + 0.18 * settle);
      round(960 - 432 * b, 751 - 53 * settle, 864 * b, 6, 3);
      fill(mint);
      if (t > 3.95) line("Try it on Stellar Testnet", t - 3.95, 815, true, 52);
    }
  } else {
    const a = ease(t, 0, 0.74),
      pan = smooth(t, d * 0.32, d * 0.36),
      leaving = smooth(t, d - 0.32, 0.45);
    const box = A.map((v, i) => lerp(v, B[i], pan));
    const flat = shot === "landing-dark",
      height = flat ? 746 : 650,
      width = flat ? 1650 : 1584;
    const push = shot === "marketplace" || shot === "repay" || shot === "tasks";
    const frame = [
      960 + (idx % 2 ? -1 : 1) * (1 - a) * 410,
      630 + (1 - a) * 255 + leaving * 150,
      width + (push ? 120 * (1 - pan) : 0),
      height + (push ? 100 * (1 - pan) : 0),
    ];
    line(text, t, 143 - 235 * leaving, dark, shot === "borrower-dashboard-light" ? 75 : 81);
    crop(shot, box, frame, 1 + (0.036 * t) / d + 0.115 * (1 - a));
    if (shot === "auth") pointer(852, 718, t - 2.68);
    if (shot === "request" && start === 12) pointer(770, 688, t - 2.74);
    if (start === 27) pointer(1560, 697, t - 2.1);
    if (shot === "repay") pointer(1320, 654, t - 2.86);
    if (shot === "borrower-dashboard-light") {
      const y = 801;
      x.strokeStyle = violet;
      x.lineWidth = 8;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(1010, y);
      x.lineTo(1010 + 445 * ease(t, 2.55, 0.6), y);
      x.stroke();
    }
  }
  x.restore();
}
fs.mkdirSync("work/frames", { recursive: true });
if (process.argv[2] === "stills") {
  const times = [
    0.6, 2.9, 6.5, 8.98, 11.4, 15, 16.95, 19, 21, 24, 26.3, 29.5, 31, 33, 35, 37.4, 39, 41.3, 43, 45, 47,
    49, 51, 53.5, 55, 58.7,
  ];
  for (const t of times) {
    render(t);
    fs.writeFileSync(
      "work/frames/" + String(Math.round(t * 100)).padStart(4, "0") + ".png",
      c.toBuffer("image/png"),
    );
  }
} else {
  const proof = process.argv[2] === "proof",
    start = proof ? 18 : 0,
    duration = proof ? 8 : 60;
  const file = process.env.FILM_OUT ?? (proof ? "work/proof.mp4" : "../docs/media/trustlend.mp4");
  const child = spawn(
    ffmpeg.path,
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgba",
      "-video_size",
      "1920x1080",
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
      "-ss",
      String(start),
      "-f",
      "s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-i",
      "work/score.pcm",
      "-t",
      String(duration),
      "-vf",
      "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
      "-c:v",
      "libx264",
      "-threads",
      "4",
      "-preset",
      "veryfast",
      "-crf",
      proof ? "21" : "17",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-colorspace",
      "bt709",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      file,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const end = once(child, "close");
  for (let j = 0; j < duration * fps; j++) {
    render(start + j / fps);
    if (!child.stdin.write(c.data())) await once(child.stdin, "drain");
    if (j % 150 === 0) console.log("Second", j / fps);
  }
  child.stdin.end();
  const [code] = await end;
  if (code) process.exit(code);
}
