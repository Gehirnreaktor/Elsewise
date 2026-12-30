// tune.mjs: die Regler fuer das Punktmeer. Das Formular dazu ist tune.jsx, die Werte selbst stehen in waves.mjs.
//
// Kommt in "sea" ein Wert dazu, braucht er hier eine Zeile. Sonst hat er keinen Regler, und npm run test:all sagt Bescheid.

// Name, kleinster und groesster Wert, Schritt, Hinweis beim Zeigen mit der Maus, Kommentar fuer den kopierten Code
export const knobs = [
  ["height", 0, 2, 0.05, "Height of the waves", "Wellenhoehe"],
  ["eye", 0.1, 2, 0.05, "Eye level. Lower looks flatter across the sea", "Augenhoehe. Kleiner heisst flacherer Blick"],
  ["yaw", -40, 40, 1, "Turns the camera left or right, in degrees", "Blickwinkel in Grad: minus dreht die Kamera nach links, plus nach rechts (hoechstens 40)"],
  ["fade", 0, 1, 0.05, "Fades out toward the horizon", "Ausblenden zum Horizont. 0: gar nicht, 1: beginnt schon weit vorne"],
  ["soft", 0, 1, 0.05, "Crests: 0 is sharp, 1 is round", "Weichheit der Kaemme. 0 ist spitz, 1 ist rund"],
  ["speed", 0, 4, 0.05, "Speed of the waves", "Tempo der Wellen"],
  ["dense", 0.2, 1.5, 0.05, "Density of the dots. High values need more power", "Punktdichte"],
  ["dot", 0, 3, 0.05, "Size of the dots. 0 hides them", "Punktgroesse. 0: keine Punkte"],
  ["pause", 0, 30, 1, "Seconds between two purple waves", "Sekunden zwischen zwei Inferenzwellen"],
  ["run", 1, 20, 0.5, "Seconds a purple wave takes", "so viele Sekunden laeuft eine"],
  ["power", 0, 3, 0.05, "Height of the purple wave", "Hoehe der Inferenzwelle"],
  ["spray", 0, 10, 0.1, "Amount of spray", "Gischt: Menge"],
  ["rise", 0, 4, 0.05, "How high the spray rises", "Gischt: Auftrieb"],
  ["band", 0.1, 5, 0.05, "Width of the purple band", "Breite des lila Bands"],
  ["wire", 0, 1, 0.05, "Strength of the wireframe. 0 hides it", "Drahtgitter: 0 aus, 1 volle Staerke"],
  ["tris", false, true, 1, "Wireframe of triangles instead of squares", "true: Dreiecke, false: Vierecke"],
  ["mesh", 1, 16, 1, "Size of the wireframe cells", "Maschenweite: groesser heisst groebere Dreiecke"],
  ["line", 0.1, 3, 0.05, "Thickness of the wireframe lines", "Linienstaerke"],
].map(([name, min, max, step, hint, note]) => ({ name, min, max, step, hint, note }));

// Der fertige Block fuer waves.mjs, mit Kommentaren. Dort ersetzt er das alte "export const sea = { ... };".
export function seaCode(look) {
  const lines = Object.entries(look).map(([name, value]) => {
    const note = knobs.find((knob) => knob.name === name)?.note;
    return `  ${name}: ${value},` + (note ? " // " + note : "");
  });
  return ["export const sea = {", ...lines, "};", ""].join("\n");
}
