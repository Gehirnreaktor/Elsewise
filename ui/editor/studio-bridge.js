// studio-bridge.js: die Bruecke zwischen deinem Editor und Basalt Studio.
//
// WARUM EINE BRUECKE?
// Der Editor laeuft in Studio in einem <iframe>, also als eigene kleine Seite in der Seite. Er kann weder
// Dateien lesen noch die Engine starten, und das ist Absicht: Nur Studio selbst darf das. Der Editor schickt
// deshalb Nachrichten ("bitte speichern") und bekommt Antworten zurueck. Der Weg ist immer:
//
//   editor (hier)  --postMessage-->  ui/config.jsx  --IPC-->  desktop/main.cjs  -->  desktop/own-config.cjs
//
// Oeffnest du index.html direkt im Browser, tut diese Datei nichts, und der Editor arbeitet wie frueher.
//
// cfg, orig, sel, render(), msg() usw. stammen aus editor.js. Normale <script>-Dateien einer Seite teilen
// sich diese Namen, darum koennen wir sie hier einfach benutzen.
(()=>{
  if(window.parent===window)return; // nicht eingebettet
  document.body.classList.add("studio");

  // --- Nachrichten senden, Antwort abwarten -------------------------------------------------------------
  // Jede Anfrage bekommt eine Nummer. Kommt eine Antwort mit derselben Nummer, ist sie die passende.
  let nr=0;const offen=new Map;
  const frage=(aktion,daten)=>new Promise((ok,fehler)=>{
    offen.set(++nr,{ok,fehler});
    // "*" ist hier in Ordnung: Der Empfaenger ist immer das Fenster, in dem wir stecken.
    window.parent.postMessage({basaltEditor:1,nr,aktion,daten},"*");
  });
  window.addEventListener("message",e=>{
    if(e.source!==window.parent||!e.data?.basaltStudio)return; // nur Studio darf antworten
    const w=offen.get(e.data.nr);if(!w)return;offen.delete(e.data.nr);
    e.data.fehler?w.fehler(new Error(e.data.fehler)):w.ok(e.data.antwort);
  });

  // --- Knoepfe ------------------------------------------------------------------------------------------
  // Bewusst ohne data-save o. ae., damit der Klick-Verteiler in editor.js sie in Ruhe laesst.
  const knopf=(text,titel,fn,leise)=>{
    const b=document.createElement("button");
    b.className="btn"+(leise?" q":"");b.textContent=text;b.title=titel;
    b.onclick=async()=>{b.disabled=true;try{await fn()}catch(err){msg(err.message,1)}finally{b.disabled=false}};
    return b;
  };
  const kopf=$(".top"),down=$("[data-save]"),laden=$("[data-load]");
  laden.textContent="Import …";down.textContent="Export";down.classList.add("q");
  kopf.append(
    knopf("Check","Ask the engine whether it accepts this config",pruefen,1),
    knopf("Save","Save in Elsewise",speichern),
    knopf("Save/start","Save, check and start the engine with this config",starten));

  // --- Fehlerliste --------------------------------------------------------------------------------------
  const liste=document.createElement("div");liste.className="probs";liste.hidden=true;kopf.after(liste);
  // Aus "models[1].kv" wird: Profil 1 auswaehlen. So springt ein Klick auf den Fehler an die richtige Stelle.
  const zuAuswahl=pfad=>{
    if(/^server\b/.test(pfad))return"S";
    if(/^engine\b/.test(pfad))return"E";
    const m=/^models\[(\d+)\]/.exec(pfad||"");
    return m&&cfg.models[+m[1]]?+m[1]:null;
  };
  function zeige(fehler){
    liste.replaceChildren(...fehler.map(f=>{
      const b=document.createElement("button"),ort=document.createElement("b");
      ort.textContent=(f.path||"config")+": ";b.append(ort,f.message);
      b.onclick=()=>{const s=zuAuswahl(f.path);if(s!==null){sel=s;render()}};
      return b;
    }));
    liste.hidden=!fehler.length;
  }

  // --- Aktionen -----------------------------------------------------------------------------------------
  async function pruefen(){
    msg("Checking …");
    const r=await frage("check",cfg);zeige(r.errors);
    r.ok?msg("The engine accepts this config"):msg(r.errors.length+" problem(s) found",1);
    return r.ok;
  }
  async function speichern(){
    const stand=JSON.stringify(cfg); // merken, was wirklich gespeichert wird
    await frage("save",JSON.parse(stand));
    orig=stand;dirty();msg("Saved in Elsewise");
  }
  async function starten(){
    await speichern();
    if(await pruefen()){msg("Starting …");await frage("start");msg("Started, see Monitor")}
  }

  // --- Vorschlagsliste mit den Modellen aus der Bibliothek ------------------------------------------------
  const vorschlag=document.createElement("datalist");vorschlag.id="modelle";document.body.append(vorschlag);
  const fuelle=namen=>vorschlag.replaceChildren(...namen.map(n=>{const o=document.createElement("option");o.value=n.replace(/\\/g,"/");return o}));
  document.addEventListener("focusin",e=>{
    if(e.target.dataset?.k!=="model")return;
    e.target.setAttribute("list","modelle");
    frage("models").then(fuelle).catch(()=>{}); // Bibliothek kann sich geaendert haben
  });

  // Startwert der RAM-Schaetzung passend zu deinem PC (64 GB), solange du im Editor nichts anderes eintraegst.
  try{if(!localStorage.basaltHw)hw.ram=64}catch{}

  // --- Start: gespeicherte Config holen --------------------------------------------------------------------
  frage("load").then(r=>{
    cfg=r.config;cfg.server??={};cfg.engine??={};cfg.models??=[];
    orig=JSON.stringify(cfg);sel=cfg.models.length?0:"S";
    $("#fn").textContent="own_config.json";
    msg(r.saved?cfg.models.length+" profile(s) loaded":"New: filled with the models from your library");
    render();
  }).catch(err=>msg(err.message,1));
})();
