// waves.mjs: das Punktmeer im Setup. Wellen aus Punkten laufen zum Horizont, ab und zu geht eine lila Inferenzwelle durch.
//
// Hier steht nur das Rechnen und Zeichnen. Die Verbindung zur Oberflaeche ist waves.jsx.

// Das Aussehen. Diese Werte darfst du frei aendern.
export const sea = {
  height: 0.3, // Wellenhoehe
  eye: 0.9, // Augenhoehe. Kleiner heisst flacherer Blick
  yaw: -33, // Blickwinkel in Grad: minus dreht die Kamera nach links, plus nach rechts (hoechstens 40)
  fade: 0.15, // Ausblenden zum Horizont. 0: gar nicht, 1: beginnt schon weit vorne
  soft: 0, // Weichheit der Kaemme. 0 ist spitz, 1 ist rund
  speed: 1.25, // Tempo der Wellen
  dense: 0.6, // Punktdichte
  dot: 0.6, // Punktgroesse. 0: keine Punkte
  pause: 10, // Sekunden zwischen zwei Inferenzwellen
  run: 8, // so viele Sekunden laeuft eine
  power: 0.9, // Hoehe der Inferenzwelle
  spray: 5, // Gischt: Menge
  rise: 1.75, // Gischt: Auftrieb
  band: 0.65, // Breite des lila Bands
  wire: 0.75, // Drahtgitter: 0 aus, 1 volle Staerke
  tris: false, // true: Dreiecke, false: Vierecke
  mesh: 1, // Maschenweite: groesser heisst groebere Dreiecke
  line: 0.4, // Linienstaerke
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

// 16 Helligkeiten. Punkte einer Stufe malen wir zusammen, das ist schnell.
const steps = 16;
// Von grau nach lila geht es in 8 Schritten, damit das lila Band weich auslaeuft: erst alle Helligkeiten in grau, dann
// dieselben mit immer mehr Lila.
const blends = 8;
const colors = [];
for (let k = 0; k <= blends; k++)
  for (let i = 1; i <= steps; i++) {
    const t = i / steps,
      w = Math.max(0, t - 0.72) / 0.28; // die hellsten Stufen werden fast weiss
    const gray = [mix(120, 236, t), mix(122, 230, t), mix(130, 238, t), 0.1 + 0.85 * t];
    const lila = [mix(mix(96, 150, t), 236, w), mix(mix(48, 84, t), 214, w), mix(mix(170, 240, t), 255, w), 0.25 + 0.75 * t];
    colors.push(rgba(...gray.map((g, n) => mix(g, lila[n], k / blends))));
  }
// Dieselben Farben noch einmal in 16 Stufen durchsichtiger, damit das Meer zum Horizont hin weich verschwindet.
const veils = 16;
const layerSize = (blends + 1) * steps;

// Der Schein um einen Punkt: drei Ringe, die nach aussen schwaecher werden. In den Tests gibt es keine Bilder, dort fehlt er.
function glow() {
  if (typeof OffscreenCanvas === "undefined") return null;
  const size = 64,
    image = new OffscreenCanvas(size, size),
    paint = image.getContext("2d");
  paint.globalCompositeOperation = "lighter";
  for (const [part, color] of [
    [1, "#7c42cb0b"],
    [4.4 / 7, "#7c42cb12"],
    [2.4 / 7, "#8a52d62e"],
  ]) {
    paint.fillStyle = color;
    paint.beginPath();
    paint.arc(size / 2, size / 2, (part * size) / 2, 0, 6.3);
    paint.fill();
  }
  return image;
}

// Ein Meer, das auf "ctx" (die Zeichenflaeche eines Canvas) malt.
export function createWaves(ctx, look = sea) {
  let W = 0,
    H = 0; // Groesse in Pixeln
  const bucket = Array.from({ length: layerSize * (veils + 1) }, () => []);
  const wires = bucket.map(() => []); // Linien, nach denselben Farben sortiert wie die Punkte: x, y, x, y
  const spray = []; // Gischt: jeder Eintrag ist ein Pixel, das aufsteigt und vergeht
  let crests = []; // Stellen auf dem Kamm, an denen gerade Gischt entstehen kann
  let stamp; // der fertige Schein, siehe glow()
  let share = 0; // wie viel vom Kamm zu sehen ist: 0 nichts, 1 ungefaehr die ganze Breite
  let flow = 40,
    clock = 0,
    wave = -1,
    wait = look.pause;

  function draw() {
    if (W < 2 || H < 2) return; // Groesse steht noch nicht fest oder das Bild ist gerade ausgeblendet
    // Die Werte lesen wir bei jedem Bild neu, damit die Regler (tune.jsx) sofort wirken.
    // Breite des lila Bands. Fehlt der Wert in "sea", gilt 1. Ganz ohne Breite gaebe es nichts zu rechnen, daher mindestens 0.1.
    const band = Math.max(0.1, look.band ?? 1);
    const spread = Math.max(1, band);
    // Das Drahtgitter. Fehlen die Werte in "sea", ist es aus.
    const wire = Math.min(1, look.wire ?? 0), // Staerke
      mesh = Math.max(1, Math.round(look.mesh ?? 4)), // nur jede vierte Reihe und Spalte bekommt eine Linie
      thick = look.line ?? 1, // Linienstaerke
      tris = look.tris ?? true; // true: Dreiecke, false: Vierecke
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
    for (const w of wires) w.length = 0;
    crests = [];
    const ys = new Float32Array(cols + 1),
      xs = new Float32Array(cols + 1);
    // Fuer das Gitter merken wir uns je Spalte die Farbe des Punkts, und fuer jede Linie in die Tiefe, wo sie zuletzt war.
    // Statt einer Farbe steht dort "hidden", wenn eine Welle davor ist, und "none", wenn es nichts zu zeichnen gibt.
    const hidden = -1,
      none = -2;
    const tones = new Int32Array(cols + 1).fill(none);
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
    const front = wave < 0 ? -9 : mix(first - 0.12 * spread, end + 0.12 * spread, wave);
    const ending = Math.min(1, (1 - wave) * 10); // zum Schluss blendet das Nachleuchten aus, sonst ginge es ploetzlich aus

    // Was nur von der Entfernung abhaengt, rechnen wir einmal je Bild fuer 1024 Entfernungen aus statt fuer jeden Punkt neu.
    const cells = 1024;
    const [es, hazes, clears, lifts] = Array.from({ length: 4 }, () => new Float32Array(cells + 2));
    for (let i = 0; i <= cells + 1; i++) {
      const log = Math.min(1, i / cells) * L,
        z = Math.exp(log),
        e = Math.pow(log / L, 0.8);
      es[i] = e;
      hazes[i] = Math.pow(1 - e, 0.6) * Math.min(1, 0.55 + e * 4);
      // 1: voll zu sehen, 0: verschwunden. Je groesser der Regler, desto frueher beginnt das Ausblenden.
      const near = look.fade ? Math.max(0, Math.min(1, (1 / z - 1 / far) / (0.9 * look.fade))) : 1;
      clears[i] = near * near * (3 - 2 * near);
      // Ganz vorne flacher, sonst stuende eine Wand vor uns. Ganz hinten laeuft das Meer glatt aus.
      lifts[i] =
        look.height *
        (H - horizon) *
        0.6 *
        Math.pow(z, -0.52) *
        mix(0.35, 1, Math.min(1, e / 0.25)) *
        Math.pow(1 - e * e * e, 1.2);
    }
    const gap = (right - left) / cols; // so weit liegen zwei Spalten hoechstens auseinander
    const flat = horizon + fall / far; // Hoehe des Meeres ganz hinten, dort gibt es keine Wellen mehr

    // In welchen Topf gehoert ein Punkt? Erst die Durchsichtigkeit, dann wie lila er ist, dann die Helligkeit.
    const tone = (lila, light, clear, e) => {
      // Wie lila? Unter 0.025 gar nicht, ab 0.3 ganz. Mit dem Logarithmus wird der Uebergang gleichmaessig, denn das
      // Nachleuchten faellt nach hinten immer langsamer ab.
      const part = lila > 0.025 ? Math.min(1, Math.log(lila / 0.025) / Math.log(12)) : 0;
      // Die Inferenzwelle darf etwas laenger zu sehen sein als das Meer.
      const veil = Math.round(veils * (1 - mix(clear, Math.sqrt(clear), part)));
      if (veil === veils) return none;
      const bright = mix(light, Math.max(lila * mix(1, 0.6, e), light * 0.6), part);
      return veil * layerSize + Math.round(part * blends) * steps + Math.min(steps - 1, (bright * steps) | 0);
    };
    // Linien in die Tiefe: zuerst alle Spalten, dahinter alle Schraegen. Eine Schraege rueckt mit jeder Reihe eine Spalte
    // zur Seite und teilt so jedes Viereck in zwei Dreiecke. Sie laeuft gegen die Neigung der Spalten, sonst wuerden sie spitz.
    const lanes = 2 * cols + count + 3,
      side = look.yaw > 0 ? -1 : 1,
      slant = (c, r) => cols + 1 + c + side * r + (side < 0 ? count : 0);
    const lastTone = new Int32Array(lanes).fill(none),
      lastX = new Float32Array(lanes),
      lastY = new Float32Array(lanes);
    // Linie vom linken Nachbarn zu Punkt c. Verschwindet ein Ende hinter einer Welle, hoert sie genau an deren Kante auf.
    const along = (c, top) => {
      const a = tones[c - 1],
        b = tones[c];
      if (a === none || b === none || (a === hidden && b === hidden)) return;
      const over = (i) => ys[i] - top[Math.min(W - 1, Math.max(0, xs[i])) | 0]; // ueber 0: verdeckt
      let from = 0,
        to = 1;
      if (a === hidden) from = over(c - 1) / (over(c - 1) - Math.min(0, over(c)));
      if (b === hidden) to = 1 - over(c) / (over(c) - Math.min(0, over(c - 1)));
      const dx = xs[c] - xs[c - 1],
        dy = ys[c] - ys[c - 1];
      wires[Math.max(a, b)].push(xs[c - 1] + dx * from, ys[c - 1] + dy * from, xs[c - 1] + dx * to, ys[c - 1] + dy * to);
    };
    // Linie "lane" von ihrem letzten Punkt (naeher bei uns) zu Punkt c. "edge" ist die Kante dessen, was ihn verdeckt.
    const across = (lane, c, edge) => {
      const a = lastTone[lane],
        b = tones[c],
        dx = lastX[lane] - xs[c],
        dy = lastY[lane] - ys[c];
      if (b >= 0 && a !== none) {
        if (a >= 0 && Math.abs(dx) + Math.abs(dy) < 1.5) return; // zu kurz, wir warten auf den naechsten Punkt
        const t = a === hidden && dy > 0 ? Math.min(1, Math.max(0, edge - ys[c]) / dy) : 1;
        wires[b].push(xs[c], ys[c], xs[c] + dx * t, ys[c] + dy * t);
      }
      lastTone[lane] = b;
      lastX[lane] = xs[c];
      lastY[lane] = ys[c];
    };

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
        xs[c] = x;
        tones[c] = none;
        // Weit neben dem Bild muessen wir nichts rechnen. Eine Spalte Rand brauchen wir, weil sie bis ins Bild verdecken kann.
        if (x < -gap || x > W + gap) {
          lastTone[c] = lastTone[slant(c, r)] = none; // hier reisst die Linie ab
          ys[c] = H + 60;
          continue;
        }
        const log = sin ? row - Math.log(Math.max(0.05, cos - (0.7 * sin * (x - W / 2)) / (W / 2))) : row;
        if (log > L + 1e-6) {
          ys[c] = flat; // hinter dem Horizont
          continue;
        }
        if (log !== seen) {
          // ohne Drehung ist die ganze Reihe gleich weit weg, dann rechnen wir das nur einmal
          seen = log;
          z = Math.exp(Math.min(L, log));
          // Den Rest lesen wir aus der Tabelle, zwischen zwei Eintraegen gemittelt.
          const at = Math.min(1, Math.max(0, log) / L) * cells,
            i = at | 0,
            t = at - i;
          e = mix(es[i], es[i + 1], t);
          haze = mix(hazes[i], hazes[i + 1], t);
          clear = mix(clears[i], clears[i + 1], t);
          lift = mix(lifts[i], lifts[i + 1], t);
        }
        const wide = (u - vanish / view) * (2.6 + 5 * Math.max(-0.2, d)) * Math.min(1.6, W / 900);
        const run = d * 8 + d * d * 5 - flow; // "- flow": die Wellen laufen von uns weg
        const warp = noise(wide * 0.45 + 5, run * 0.3 + 60);
        const swell = 0.5 + 0.5 * Math.sin(run * 3.1 + warp * 7 + wide * 0.35); // lange, ruhige Duenung
        const big = ridge(wide * 0.5 + 31 + warp, run * 0.5, look.soft);
        const mid = ridge(wide * 0.95 + 77, run * 0.9 + 9 + warp, look.soft);
        let h = 0.34 * swell * (0.35 + big) + 0.4 * big + 0.16 * mid * (0.3 + big);
        // Abstand zum Kamm der Inferenzwelle. Er ist nicht gerade, sondern leicht zerrissen.
        // Weit vor ihr und ohne sie ist hier nichts zu tun.
        const calm = wave < 0 || d - front > 0.3 * spread;
        // Durch "band" geteilt: Bei 2 zaehlt jeder Abstand nur halb, das Band wird also doppelt so breit.
        const off = calm ? 1 : (d - front + (noise(wide * 0.9, clock * 0.25) - 0.5) * 0.09 + u * u * 0.05) / band;
        const crest = calm ? 0 : off > 0 ? Math.exp(-off * off * 2600) : Math.exp(-off * off * 420);
        const trail = off > 0 ? 0 : Math.exp(off * 9) * ending;
        h += crest * 0.36 * look.power * (0.75 + 0.45 * big);
        const y = horizon + fall / z - h * lift;
        ys[c] = y;
        const xi = Math.min(W - 1, Math.max(0, x)) | 0;
        const light = Math.min(1, (0.09 + 2 * h * h * (0.3 + h)) * haze);
        if (wire > 0) {
          const lila = Math.max(crest, trail * 0.5);
          tones[c] = y > top[xi] + 0.5 ? hidden : tone(lila, light, clear, e);
          if (r % mesh === 0 && c) along(c, top);
          if (c % mesh === 0) across(c, c, top[xi]);
          if (tris && (c + side * r) % mesh === 0) across(slant(c, r), c, top[xi]);
        }
        if (x < 0 || x >= W || y > H + 2 || y > top[xi] + 0.5) continue;
        if (crest > 0.9) crests.push(x, y, e);
        // Hinter dem Kamm glimmen einzelne Punkte nach.
        const spark =
          trail > 0.04 && table[(r * 251 + c * 17 + ((clock * 7) | 0) * 13) & 65535] > 0.86 ? trail * 0.8 : 0;
        const lila = Math.max(crest, trail * 0.5, spark);
        const s = Math.max(1, mix(2.3, 1.05, Math.sqrt(e)) * mix(0.75, 1, small) * look.dot * (1 + crest * 0.55));
        const color = tone(lila, light, clear, e);
        if (color !== none && look.dot > 0) bucket[color].push(x, y, s);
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
    share = Math.min(1, crests.length / 3 / cols / band);
    const paint = (list) => {
      // Kleine Punkte sind Quadrate. Einzeln gemalt sind sie viel schneller als zusammen in einer Form, denn die reicht
      // ueber das ganze Bild, und der Browser muss sie jedes Mal ausrechnen. Nur grosse Punkte werden rund.
      ctx.beginPath();
      for (let i = 0; i < list.length; i += 3) {
        const s = list[i + 2];
        if (s < 1.7) ctx.fillRect(list[i] - s / 2, list[i + 1] - s / 2, s, s);
        else {
          ctx.moveTo(list[i] + s / 2, list[i + 1]);
          ctx.arc(list[i], list[i + 1], s / 2, 0, 6.3);
        }
      }
      ctx.fill();
    };
    // Das Drahtgitter liegt unter den Punkten.
    const trace = (list) => {
      ctx.beginPath();
      for (let i = 0; i < list.length; i += 4) {
        ctx.moveTo(list[i], list[i + 1]);
        ctx.lineTo(list[i + 2], list[i + 3]);
      }
      ctx.stroke();
    };
    wires.forEach((w, i) => {
      if (!w.length) return;
      const alpha = wire * (1 - Math.floor(i / layerSize) / veils),
        part = Math.floor((i % layerSize) / steps) / blends, // wie lila
        glowing = part * Math.min(1, ((i % steps) / steps - 0.15) * 2);
      if (glowing > 0) {
        // Schein um die Linien der Inferenzwelle, je heller die Linie, desto staerker
        ctx.globalAlpha = alpha * glowing;
        ctx.strokeStyle = "#7c42cb38";
        ctx.lineWidth = thick * 5;
        trace(w);
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = colors[i % layerSize];
      ctx.lineWidth = thick;
      trace(w);
    });
    ctx.globalCompositeOperation = "lighter";
    // Weicher Schein um die hellsten Punkte der Inferenzwelle. Er ist einmal fertig gemalt und wird hier nur gestempelt.
    stamp ??= glow();
    if (stamp)
      bucket.forEach((list, i) => {
        const part = Math.floor((i % layerSize) / steps) / blends;
        if (!list.length || part < 0.2 || i % steps < 7) return;
        ctx.globalAlpha = part * (1 - Math.floor(i / layerSize) / veils);
        for (let k = 0; k < list.length; k += 3) {
          const s = list[k + 2] * 7;
          ctx.drawImage(stamp, list[k] - s / 2, list[k + 1] - s / 2, s, s);
        }
      });
    ctx.globalCompositeOperation = "source-over";
    bucket.forEach((b, i) => {
      if (!b.length) return;
      ctx.globalAlpha = 1 - Math.floor(i / layerSize) / veils;
      ctx.fillStyle = colors[i % layerSize];
      paint(b);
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
      for (let k = 0; k < list.length; k += 3) ctx.fillRect(list[k], list[k + 1], list[k + 2], list[k + 2]);
    });
  }

  // Neue Gischt am Kamm, alte steigt auf, treibt zur Seite und vergeht.
  // Ein Teilchen lebt im Schnitt 1,9 Sekunden (siehe life). Mehr als "most / 1.9" neue je Sekunde duerfen es also nicht werden,
  // dann bleiben es von selbst hoechstens etwa "most". Wuerden wir stattdessen beim Erreichen von "most" anhalten, kaeme
  // erst ein Schwall und danach fast nichts mehr.
  const most = 12000;
  let due = 0,
    flowing = 0; // folgt "share" etwas verzoegert, damit die Gischt weich ein- und aussetzt
  function drift(dt) {
    flowing += (share - flowing) * Math.min(1, dt * 5);
    if (crests.length && look.spray > 0) {
      due += dt * flowing * Math.min(most / 1.9, 760 * look.spray * Math.min(1.5, W / 1000));
      for (; due >= 1; due--) {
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
          size: (1.2 + 1.9 * Math.random()) * (0.6 + 0.8 * near) * (look.dot || 0.75), // auch ohne Punkte gibt es Gischt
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
      } else if ((wait = Math.min(wait, look.pause) - seconds) <= 0) wave = 0;
      drift(seconds);
    },
    // Schickt sofort eine Inferenzwelle los.
    launch() {
      wave = 0;
    },
    draw,
  };
}
