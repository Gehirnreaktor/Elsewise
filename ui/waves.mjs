// waves.mjs: das Punktmeer im Setup. Wellen aus Punkten laufen zum Horizont, ab und zu geht eine lila Inferenzwelle durch.
//
// Hier steht nur das Rechnen und Zeichnen. Die Verbindung zur Oberflaeche ist waves.jsx.

// Das Aussehen. Diese Werte darfst du frei aendern.
export const sea = {
  height: 1, // Wellenhoehe
  eye: 0.2, // Augenhoehe. Kleiner heisst flacherer Blick.
  yaw: -40, // Blickwinkel in Grad: minus dreht die Kamera nach links, plus nach rechts (hoechstens 40)
  fade: 0.5, // Ausblenden zum Horizont. 0: gar nicht, 1: beginnt schon weit vorne
  soft: 0, // Weichheit der Kaemme. 0 ist spitz, 1 ist rund.
  speed: 1.25, // Tempo der Wellen
  dense: 0.6, // Punktdichte
  dot: 0.75, // Punktgroesse
  pause: 6, // Sekunden zwischen zwei Inferenzwellen
  run: 8, // so viele Sekunden laeuft eine
  power: 0.5, // Hoehe der Inferenzwelle
  spray: 0.8, // Gischt: Menge 1
  rise: 1, // Gischt: Auftrieb 0.6
};

const mix = (a, b, t) => a + (b - a) * t;
const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a.toFixed(2)})`;
// Zufallsgebirge: feste Zufallszahlen auf einem Gitter, dazwischen weich verbunden.
const table = new Float32Array(65536);
let seed = 7;
for (let i = 0; i < table.length; i++) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  table[i] = seed / 4294967296;
}
const noise = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y);
  let a = x - i,
    b = y - j;
  a = a * a * a * (a * (a * 6 - 15) + 10);
  b = b * b * b * (b * (b * 6 - 15) + 10);
  const p = (j & 255) << 8,
    q = ((j + 1) & 255) << 8,
    l = i & 255,
    r = (i + 1) & 255;
  return mix(mix(table[p + l], table[p + r], a), mix(table[q + l], table[q + r], a), b);
};
// Kaemme: "soft" rundet sie ab. 0 ist spitz wie ein Grat, 1 rund wie eine Duene.
const ridge = (x, y, soft) => {
  const n = 2 * noise(x, y) - 1,
    k = 0.02 + 0.75 * soft;
  const h = (Math.sqrt(1 + k * k) - Math.sqrt(n * n + k * k)) / (Math.sqrt(1 + k * k) - k);
  return h * h * (3 - 2 * h);
};

// 16 Stufen grau und 16 Stufen lila. Punkte einer Stufe malen wir zusammen, das ist schnell.
const steps = 16;
const colors = [];
for (let i = 1; i <= steps; i++) {
  const t = i / steps;
  colors.push(rgba(mix(120, 236, t), mix(122, 230, t), mix(130, 238, t), 0.1 + 0.85 * t));
}
for (let i = 1; i <= steps; i++) {
  const t = i / steps,
    w = Math.max(0, t - 0.72) / 0.28; // die hellsten Stufen werden fast weiss
  const [r, g, b] = [mix(96, 150, t), mix(48, 84, t), mix(170, 240, t)];
  colors.push(rgba(mix(r, 236, w), mix(g, 214, w), mix(b, 255, w), 0.25 + 0.75 * t));
}
// Dieselben Farben noch einmal in 16 Stufen durchsichtiger, damit das Meer zum Horizont hin weich verschwindet.
const veils = 16;
const layerSize = 2 * steps;

// Ein Meer, das auf "ctx" (die Zeichenflaeche eines Canvas) malt.
export function createWaves(ctx, look = sea) {
  let W = 0,
    H = 0; // Groesse in Pixeln
  const bucket = Array.from({ length: layerSize * (veils + 1) }, () => []);
  const spray = []; // Gischt: jeder Eintrag ist ein Pixel, das aufsteigt und vergeht
  let crests = []; // Stellen auf dem Kamm, an denen gerade Gischt entstehen kann
  let flow = 40,
    clock = 0,
    wave = -1,
    wait = 1.5;

  function draw() {
    if (W < 2 || H < 2) return; // Groesse steht noch nicht fest oder das Bild ist gerade ausgeblendet
    ctx.fillStyle = "#0b0d0f";
    ctx.fillRect(0, 0, W, H);
    // Je kleiner die Augenhoehe, desto tiefer der Blick: Der Horizont rueckt zur Mitte, die Ferne wird laenger und flacher.
    const horizon = H * mix(0.42, 0.24, Math.min(1, look.eye / 1.6)),
      far = 34 / Math.pow(look.eye, 0.9);
    const fall = (H - horizon) * 1.22,
      small = Math.min(1, H / 520);
    const sky = ctx.createLinearGradient(0, horizon - H * 0.2, 0, horizon + H * 0.22);
    sky.addColorStop(0, "#7c42cb00");
    sky.addColorStop(0.5, "#7c42cb1f");
    sky.addColorStop(1, "#7c42cb00");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const rows = Math.round(mix(92, 172, small) * look.dense),
      cols = Math.round(((W * 1.3) / (6.4 * mix(0.75, 1, small))) * look.dense);
    const top = new Float32Array(W + 2).fill(H + 60); // je Spalte: was naeher liegt, verdeckt alles darunter
    for (const b of bucket) b.length = 0;
    crests = [];
    const ys = new Float32Array(cols + 1),
      xs = new Float32Array(cols + 1);
    // Kamera drehen: Der Fluchtpunkt wandert zur Seite, und die Punktreihen liegen schraeg vor uns.
    // "d" zaehlt ab hier entlang der Laufrichtung der Wellen, "e" ist die Entfernung von der Kamera.
    const turn = (look.yaw * Math.PI) / 180,
      sin = Math.sin(turn),
      cos = Math.cos(turn),
      L = Math.log(far);
    const vanish = ((-Math.tan(turn) / 0.7) * W) / 2,
      reach = 0.56 * W,
      view = 0.9 * W;
    const left = Math.min(-reach, vanish + ((-reach - vanish) * 0.9) / 0.56),
      right = Math.max(reach, vanish + ((reach - vanish) * 0.9) / 0.56);
    const tilt = Math.abs(sin) * 0.78;
    const first = sin ? -Math.pow(Math.max(0, -Math.log(cos - tilt)) / L, 0.8) : 0;
    const end = sin ? Math.pow(1 + Math.log(Math.max(1, cos + tilt)) / L, 0.8) : 1;
    const count = Math.round(rows * (end - first));
    // Die Inferenzwelle: 0 vorne bei uns, 1 am Horizont.
    const front = wave < 0 ? -9 : mix(first - 0.12, end + 0.12, wave);

    for (let r = 0; r <= count; r++) {
      const d = first + (r / count) * (end - first);
      const row = Math.sign(d) * L * Math.pow(Math.abs(d), 1.25);
      const pull = (0.56 + 0.34 * Math.pow(Math.max(0, 1 - d), 1.6)) / 0.9; // die Spalten laufen auf den Fluchtpunkt zu
      let seen = NaN,
        e = 0,
        z = 1,
        haze = 0,
        lift = 0,
        clear = 1;
      for (let c = 0; c <= cols; c++) {
        const base = left + (c / cols) * (right - left),
          u = base / view;
        const x = W / 2 + vanish + (base - vanish) * pull;
        const log = sin ? row - Math.log(Math.max(0.05, cos - (0.7 * sin * (x - W / 2)) / (W / 2))) : row;
        if (log !== seen) {
          // ohne Drehung ist die ganze Reihe gleich weit weg, dann rechnen wir das nur einmal
          seen = log;
          e = Math.min(1, Math.pow(Math.max(0, log) / L, 0.8));
          z = Math.exp(Math.min(L, log));
          haze = Math.pow(1 - e, 0.6) * Math.min(1, 0.55 + e * 4);
          // 1: voll zu sehen, 0: verschwunden. Je groesser der Regler, desto frueher beginnt das Ausblenden.
          const near = look.fade ? Math.min(1, (1 / z - 1 / far) / (0.9 * look.fade)) : 1;
          clear = near * near * (3 - 2 * near);
          // Ganz vorne flacher, sonst stuende eine Wand vor uns. Ganz hinten laeuft das Meer glatt aus.
          lift =
            look.height *
            (H - horizon) *
            0.6 *
            Math.pow(Math.max(1, z), -0.52) *
            mix(0.35, 1, Math.min(1, e / 0.25)) *
            Math.pow(1 - e * e * e, 1.2);
        }
        const wide = (u - vanish / view) * (2.6 + 5 * Math.max(-0.2, d)) * Math.min(1.6, W / 900);
        const run = d * 8 + d * d * 5 - flow; // "- flow": die Wellen laufen von uns weg
        const warp = noise(wide * 0.45 + 5, run * 0.3 + 60);
        const swell = 0.5 + 0.5 * Math.sin(run * 3.1 + warp * 7 + wide * 0.35); // lange, ruhige Duenung
        const big = ridge(wide * 0.5 + 31 + warp, run * 0.5, look.soft);
        const mid = ridge(wide * 0.95 + 77, run * 0.9 + 9 + warp, look.soft);
        let h = 0.34 * swell * (0.35 + big) + 0.4 * big + 0.16 * mid * (0.3 + big);
        // Abstand zum Kamm der Inferenzwelle. Er ist nicht gerade, sondern leicht zerrissen.
        const off = d - front + (noise(wide * 0.9, clock * 0.25) - 0.5) * 0.09 + u * u * 0.05;
        const crest = front < -1 ? 0 : off > 0 ? Math.exp(-off * off * 2600) : Math.exp(-off * off * 420);
        const trail = front < -1 || off > 0 ? 0 : Math.exp(off * 9);
        h += crest * 0.36 * look.power * (0.75 + 0.45 * big);
        const y = horizon + fall / z - h * lift;
        xs[c] = x;
        ys[c] = y;
        const xi = x | 0;
        if (x < 0 || x >= W || y > top[xi] + 0.5 || log > L + 1e-6) continue;
        if (crest > 0.9) crests.push(x, y, e);
        // Hinter dem Kamm glimmen einzelne Punkte nach.
        const spark =
          trail > 0.04 && table[(r * 251 + c * 17 + ((clock * 7) | 0) * 13) & 65535] > 0.86 ? trail * 0.8 : 0;
        const lila = Math.max(crest, trail * 0.5, spark);
        const s = Math.max(1, mix(2.3, 1.05, Math.sqrt(e)) * mix(0.75, 1, small) * look.dot * (1 + crest * 0.55));
        const light = Math.min(1, (0.09 + 2 * h * h * (0.3 + h)) * haze);
        // Die Inferenzwelle darf etwas laenger zu sehen sein als das Meer.
        const veil = Math.round(veils * (1 - (lila > 0.09 ? Math.sqrt(clear) : clear)));
        if (veil === veils) continue;
        const layer = veil * layerSize;
        if (lila > 0.09)
          bucket[layer + steps + Math.min(steps - 1, (Math.max(lila * mix(1, 0.6, e), light * 0.6) * steps) | 0)].push(
            x,
            y,
            s,
          );
        else bucket[layer + Math.min(steps - 1, (light * steps) | 0)].push(x, y, s);
      }
      for (let c = 0; c < cols; c++) {
        const a = Math.max(0, Math.ceil(xs[c])),
          b = Math.min(W, Math.floor(xs[c + 1]));
        const m = (ys[c + 1] - ys[c]) / (xs[c + 1] - xs[c]);
        for (let x = a; x <= b; x++) {
          const y = ys[c] + (x - xs[c]) * m;
          if (y < top[x]) top[x] = y;
        }
      }
    }
    const paint = (list, grow) => {
      ctx.beginPath();
      for (let i = 0; i < list.length; i += 3) {
        const s = list[i + 2] * grow;
        if (s < 1.7) ctx.rect(list[i] - s / 2, list[i + 1] - s / 2, s, s);
        else {
          ctx.moveTo(list[i] + s / 2, list[i + 1]);
          ctx.arc(list[i], list[i + 1], s / 2, 0, 6.3);
        }
      }
      ctx.fill();
    };
    ctx.globalCompositeOperation = "lighter";
    // Weicher Schein um die hellsten Punkte der Inferenzwelle, in drei Ringen
    for (const [grow, color] of [
      [7, "#7c42cb0b"],
      [4.4, "#7c42cb12"],
      [2.4, "#8a52d62e"],
    ]) {
      ctx.fillStyle = color;
      for (let n = 0; n < veils; n++) {
        ctx.globalAlpha = 1 - n / veils;
        for (let i = steps + 7; i < 2 * steps; i++)
          if (bucket[n * layerSize + i].length) paint(bucket[n * layerSize + i], grow);
      }
    }
    ctx.globalCompositeOperation = "source-over";
    bucket.forEach((b, i) => {
      if (!b.length) return;
      ctx.globalAlpha = 1 - Math.floor(i / layerSize) / veils;
      ctx.fillStyle = colors[i % layerSize];
      paint(b, 1);
    });
    ctx.globalAlpha = 1;

    // Gischt: am Kamm fast weiss, dann lila, dann weg. Bewusst eckig, es sind Pixel.
    const shades = [[], [], [], [], [], [], [], []];
    for (const p of spray) {
      const left = 1 - p.age / p.life;
      shades[Math.min(7, (Math.sqrt(left) * Math.min(1, p.age * 6) * 8) | 0)].push(
        p.x,
        p.y,
        p.size * (0.45 + 0.55 * left),
      );
    }
    shades.forEach((list, i) => {
      const t = (i + 1) / 8,
        w = Math.max(0, t - 0.6) / 0.4;
      ctx.fillStyle = rgba(mix(140, 236, w), mix(82, 216, w), mix(226, 255, w), t * 0.9);
      ctx.beginPath();
      for (let k = 0; k < list.length; k += 3) ctx.rect(list[k], list[k + 1], list[k + 2], list[k + 2]);
      ctx.fill();
    });
  }

  // Neue Gischt am Kamm, alte steigt auf, treibt zur Seite und vergeht.
  let due = 0;
  function drift(dt) {
    if (crests.length && look.spray > 0) {
      due += dt * 760 * look.spray * Math.min(1.5, W / 1000);
      for (; due >= 1; due--) {
        if (spray.length > 2500) continue;
        const i = 3 * (((Math.random() * crests.length) / 3) | 0),
          near = 1 - crests[i + 2];
        const kick = Math.random() ** 2; // die meisten steigen gemaechlich, wenige schiessen hoch
        spray.push({
          x: crests[i],
          y: crests[i + 1],
          age: 0,
          life: 0.9 + 2 * Math.random(),
          up: (20 + 130 * kick) * (0.35 + near) * look.rise,
          side: (Math.random() - 0.5) * 16,
          size: (1.2 + 1.9 * Math.random()) * (0.6 + 0.8 * near) * look.dot,
          seed: Math.random() * 99,
        });
      }
    }
    for (let i = spray.length - 1; i >= 0; i--) {
      const p = spray[i];
      if ((p.age += dt) > p.life) {
        spray[i] = spray[spray.length - 1];
        spray.pop();
        continue;
      }
      p.up *= 1 - 0.75 * dt;
      p.y -= p.up * dt;
      p.x += (p.side + 26 * (noise(p.x * 0.012 + p.seed * 0.02, p.y * 0.012 + clock * 0.3) - 0.5)) * dt;
    }
  }

  return {
    resize(width, height) {
      W = width;
      H = height;
    },
    // So viele Sekunden weiter. Waehrend einer Inferenzwelle laeuft "wave" von 0 bis 1.
    step(seconds) {
      clock += seconds;
      flow += seconds * 0.42 * look.speed;
      if (wave >= 0) {
        wave += seconds / look.run;
        if (wave > 1) {
          wave = -1;
          wait = look.pause;
        }
      } else if ((wait -= seconds) <= 0) wave = 0;
      drift(seconds);
    },
    draw,
  };
}
