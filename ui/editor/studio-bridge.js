// studio-bridge.js: die Bruecke zwischen deinem Editor und Elsewise.
//
// WARUM EINE BRUECKE?
// Der Editor laeuft in Elsewise in einem <iframe>, also als eigene kleine Seite in der Seite. Er kann weder
// Dateien lesen noch die Engine starten, und das ist Absicht: Nur Elsewise selbst darf das. Der Editor schickt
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
    if(e.source!==window.parent||!e.data?.basaltStudio)return; // nur Elsewise darf mitreden
    if(e.data.befehl){ausfuehren(e.data.befehl,e.data.wert);return}
    const w=offen.get(e.data.nr);if(!w)return;offen.delete(e.data.nr);
    e.data.fehler?w.fehler(new Error(e.data.fehler)):w.ok(e.data.antwort);
  });

  // --- Befehle von Elsewise -------------------------------------------------------------------------------
  // Der Header des Editors ist hier ausgeblendet (studio.css). Die Knoepfe sitzen im Header von Elsewise und
  // schicken nur noch einen dieser Namen.
  // Navigation: Auch die Liste links zeichnet Elsewise, siehe Profiles in ui/config.jsx. Das hier wirkt sofort,
  // auch waehrend gerade geprueft oder gestartet wird.
  const sofort={
    // Die Parameterliste der aktiven Engine ersetzt die mitgelieferte aus catalog_*.js. Neu gezeichnet wird nur, wenn
    // sich etwas unterscheidet, sonst verliert ein Feld, in dem du gerade tippst, den Cursor.
    parameters:({version,...liste})=>{
      $("#q").placeholder="Search parameters of Basalt "+version+" …";
      if(["S","E","M"].every(k=>JSON.stringify(liste[k])===JSON.stringify(D[k])))return;
      Object.assign(D,liste);
      OV.splice(0,OV.length,...D.E.map(d=>({...d,gr:"Override · "+d.gr,ov:1}))); // wie in editor.js
      render();
    },
    nav:an=>document.body.classList.toggle("ownnav",an), // eigene Leiste zeigen, wenn die von Elsewise zu schmal ist
    select:wert=>{if(["S","E","J"].includes(wert)||cfg.models[wert]){sel=wert;q="";$("#q").value="";render()}},
    new:()=>$("[data-new]").click(),
    move:({from,to})=>{
      const aktiv=cfg.models[sel];              // das ausgewaehlte Profil soll ausgewaehlt bleiben
      cfg.models.splice(to,0,...cfg.models.splice(from,1));
      if(aktiv)sel=cfg.models.indexOf(aktiv);
      render();
    },
  };
  const befehle={
    reset:()=>$("[data-reset]").click(), // der alte Knopf ist unsichtbar, funktioniert aber noch
    import:importieren,export:exportieren,check:pruefen,save:speichern,start:starten,
  };
  let beschaeftigt=false;
  async function ausfuehren(name,wert){
    if(Object.hasOwn(sofort,name)){sofort[name](wert);return}
    if(!Object.hasOwn(befehle,name)||beschaeftigt)return;
    beschaeftigt=true;zeige([]);melden();
    try{await befehle[name](wert)}catch(err){msg(err.message,1);zeige([{path:"error",message:err.message}])}
    finally{beschaeftigt=false;melden()}
  }

  // --- Zustand an Elsewise melden --------------------------------------------------------------------------
  // editor.js schreibt Meldungen und "modified" weiter in seinen (unsichtbaren) Header. Der MutationObserver
  // ruft uns bei jeder Aenderung dort auf. So muss editor.js nichts von Elsewise wissen.
  const melden=()=>window.parent.postMessage({basaltEditor:1,zustand:{
    file:$("#fn").textContent,
    message:$("#msg").textContent,
    error:$("#msg").classList.contains("e"),
    dirty:!!$("#dirty").textContent,
    busy:beschaeftigt,
    selected:sel,
    profiles:cfg.models.map(m=>m.alias||m.model||"(empty)"),
  }},"*");
  const kopf=$(".top");
  const waechter=new MutationObserver(melden);
  waechter.observe(kopf.querySelector(".st"),{childList:true,subtree:true,characterData:true,attributes:true});
  waechter.observe($("#nav"),{childList:true}); // render() baut die Navigation jedes Mal neu auf
  // Ein Profil, das ueber den Editor gezogen wird, ist keine Datei. Sonst wuerde der Editor "Datei ablegen" anzeigen.
  for(const art of ["dragover","drop"])
    window.addEventListener(art,e=>{if(!e.dataTransfer.types.includes("Files"))e.stopImmediatePropagation()},true);
  hexGen++; // die Waben im ausgeblendeten Header muessen nicht weiter leuchten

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

  // Importiertes gilt als "modified", bis du es speicherst. Reset fuehrt zum zuletzt gespeicherten Stand zurueck.
  function uebernehmen(name,neu){
    if(neu?.version!==2)throw new Error("version must be 2");
    cfg=neu;cfg.server??={};cfg.engine??={};cfg.models??=[];
    sel=cfg.models.length?0:"S";q="";$("#q").value="";zeige([]);
    msg("Imported "+name+", not saved yet");render();
  }
  async function importieren(){
    const r=await frage("import");
    if(r)uebernehmen(r.name,r.config); // false: Dialog abgebrochen
  }
  async function exportieren(){
    if(await frage("export",cfg))msg("Exported");
  }
  // Auch eine Datei, die du auf den Editor ziehst, laeuft jetzt ueber uebernehmen().
  load=async f=>{try{uebernehmen(f.name,JSON.parse(await f.text()))}catch(err){msg("Error while loading: "+err.message,1)}};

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
