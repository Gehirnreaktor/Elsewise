// motions.mjs: die Bewegungen des Logos. Gezeichnet wird in logo.jsx, hier steht nur, was sich wie bewegt.
//
// Eine Bewegung ist eine Funktion: Zeit hinein, Bild heraus. u laeuft von 0 (Anfang der Runde) bis 1 (Ende).
// round zaehlt die Runden. Heraus kommt, was vom ruhenden Logo abweicht:
//
//   angle   um wie viel Grad das Elektron weitergelaufen ist. 0 ist sein Ruheplatz, 360 eine ganze Runde.
//   tilt    wie stark die Bahn gekippt ist. 0: Kreis von vorn, 90: nur noch ein Strich, 180: Kreis von hinten
//   axis    in welche Richtung sie kippt, in Grad
//   core    Groesse des Kerns. 1 ist normal.
//
// Die eine Regel: Jede Runde beginnt und endet als ruhendes Logo. angle und tilt sind dann 0 oder ein Vielfaches von 360,
// core ist 1. So kann jede Bewegung nach jeder anderen kommen, ohne dass etwas springt. npm test prueft das.
//
//   seconds   Dauer einer Runde
//   pause     so viele Sekunden steht das Logo danach still. Bei [5, 9] sind es jedes Mal zufaellig 5 bis 9,
//             damit es nicht wie ein Uhrwerk wirkt.

// Langsam los, in der Mitte am schnellsten, langsam aus. Je groesser power, desto staerker der Schwung.
const whip = (u, power) =>
  u < 0.5 ? (2 * u) ** power / 2 : 1 - (2 * (1 - u)) ** power / 2;
// 0 am Anfang, 1 in der Mitte, 0 am Ende
const bump = (u) => Math.sin(Math.PI * u) ** 2;
// 0 bis 1 mit weichem Anfang und Ende
export const soft = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// In Gebrauch sind pulse (Logo oben links), slingshot2, slingshot2x2 und wobble (Laden), hop und swing (leerer Chat). Die anderen sind Vorrat.
export const motions = {
  // Steht einfach da.
  still: null,

  // Holt Schwung, schleudert drei Runden um den Kern und wird wieder langsam. Jedes Mal kippt die Bahn anders.
  slingshot: {
    seconds: 2.8,
    pause: 0,
    move: (u, round) => ({
      angle: 3 * 360 * whip(u, 3),
      tilt: 68 * bump(u),
      axis: 30 + 60 * round,
    }),
  },
  // Das Elektron bleibt auf seinem Platz, dafuer klappt die ganze Bahn einmal herum, wie eine Drehtuer.
  // Die Achse geht von links oben nach rechts unten. Damit das Elektron genau ueber den Kern schwingt, muss es im
  // rechten Winkel dazu stehen, also auf 13:30 Uhr (home={45} in common.jsx). Minus heisst: Es kommt nach vorn.
  slingshot2: {
    seconds: 2.4,
    pause: 2,
    move: (u) => ({ tilt: -360 * whip(u, 3), axis: 45 }),
  },
  // Zweimal Slingshot2 am Stueck. Dazwischen wird nicht gebremst: Genau dort ist es am schnellsten, das ist der "Wusch".
  slingshot2x2: {
    seconds: 3.2,
    pause: 2,
    move: (u) => ({ tilt: -720 * whip(u, 4), axis: 45 }),
  },
  // Kreist gleichmaessig auf gekippter Bahn, wie im Bild eines Atoms.
  atom: {
    seconds: 5,
    pause: 0,
    move: (u, round) => ({
      angle: 4 * 360 * u,
      tilt: 66 * soft(u * 5) * soft((1 - u) * 5),
      axis: 60 * round,
    }),
  },
  // Geht einen Schritt zurueck, nimmt Anlauf, saust einmal herum und schiesst dabei etwas uebers Ziel hinaus.
  hop: {
    seconds: 1.8,
    pause: [5, 9],
    move: (u) => {
      const c = 2.6; // wie weit zurueck und wie weit darueber hinaus
      const lap =
        u < 0.5
          ? ((2 * u) ** 2 * ((c + 1) * 2 * u - c)) / 2
          : ((2 * u - 2) ** 2 * ((c + 1) * (2 * u - 2) + c) + 2) / 2;
      return { angle: 360 * lap };
    },
  },
  // Faellt wie ein Pendel nach unten, schwingt aus und klettert zurueck auf seinen Platz.
  swing: {
    seconds: 5,
    pause: [4, 7],
    move: (u) => {
      const down = 120; // von 14 Uhr bis ganz nach unten
      if (u > 0.75) return { angle: down * (1 - soft((u - 0.75) * 4)) };
      const t = u / 0.75;
      return { angle: down * (1 - Math.cos(2.5 * 2 * Math.PI * t) * (1 - t) ** 1.5) };
    },
  },
  // Eiert wie eine Muenze, die auf dem Tisch auslaeuft.
  wobble: {
    seconds: 2.6,
    pause: [5, 9],
    move: (u) => ({ tilt: 55 * soft(u * 6) * (1 - soft(u)), axis: 900 * u }),
  },
  // Zwei Herzschlaege des Kerns.
  pulse: {
    seconds: 1.1,
    pause: 2.9, // Mit den 1,1 Sekunden oben kommt alle 4 Sekunden ein Schlag, also 15 in der Minute.
    move: (u) => ({ core: 1 + 0.35 * bump(soft(u * 2)) + 0.2 * bump(soft(u * 2 - 1)) }),
  },
};

// Mischungen: Hier kommt per Zufall immer eine der Zeilen dran. Je groesser chance, desto oefter. pause sind die
// Sekunden danach, in denen nichts passiert.
const loading = [
  { name: "slingshot2", pause: 1, chance: 4 },
  { name: "slingshot2x2", pause: 1, chance: 4 }, // zweimal am Stueck, mit "Wusch"
  { name: "wobble", pause: 0, chance: 2 },
];
// Im leeren Chat, wenn das Modell bereit ist: ab und zu eine kleine Bewegung.
const idle = [
  { name: "hop", pause: 60, chance: 1 },
  { name: "swing", pause: 60, chance: 1 },
];
const mixes = { loading, idle };
// Sucht die naechste Runde aus. last ist der Name der vorigen, random eine Zufallszahl von 0 bis 1.
export function choose(wanted, last, random = Math.random()) {
  const mix = mixes[wanted];
  if (!mix) return motions[wanted] && { name: wanted, ...motions[wanted] };
  // Los geht es nie mit der Muenze (last ist dann leer), und zwei Muenzen kommen nie hintereinander.
  const open = mix.filter((x) => x.name !== "wobble" || (last && last !== "wobble"));
  let rest = random * open.reduce((sum, x) => sum + x.chance, 0);
  const pick = open.find((x) => (rest -= x.chance) < 0) ?? open[0];
  return { ...motions[pick.name], ...pick };
}

const rad = Math.PI / 180;
export const rest = { angle: 0, tilt: 0, axis: 0, core: 1, home: 60 };
// Wo ist das Elektron? Mitte ist (0, 0), der Ring hat den Radius 1. depth: 1 ganz vorn, -1 ganz hinten.
// home ist sein Ruheplatz: 60 Grad sind 14 Uhr wie im Logo, 45 Grad sind 13:30 Uhr.
export function electron({ angle, tilt, axis, home }) {
  const a = (home + angle) * rad;
  const [x, y] = [Math.sin(a), -Math.cos(a)];
  // Gekippt wird um die Achse. Was auf ihr liegt, bleibt, der Abstand zu ihr wird kuerzer.
  const [ax, ay] = [Math.cos(axis * rad), Math.sin(axis * rad)];
  const along = x * ax + y * ay,
    away = y * ax - x * ay;
  const seen = away * Math.cos(tilt * rad);
  return {
    x: along * ax - seen * ay,
    y: along * ay + seen * ax,
    depth: away * Math.sin(tilt * rad),
  };
}
