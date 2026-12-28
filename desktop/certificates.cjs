// certificates.cjs: Elsewise vertraut denselben Zertifikaten wie Windows.
//
// Node bringt eine eigene Liste mit und kennt die von Windows nicht. Virenscanner wie Kaspersky pruefen aber
// verschluesselte Verbindungen und tragen ihr Zertifikat nur bei Windows ein. Ohne das hier scheitert dann jede Abfrage.
// Die Pruefung selbst bleibt an: Was auch Windows nicht kennt, wird weiter abgelehnt.
const tls = require("node:tls");

function trustSystem(store = tls) {
  try {
    const known = store.getCACertificates("default");
    const system = store.getCACertificates("system");
    store.setDefaultCACertificates([...new Set([...known, ...system])]);
    return true;
  } catch (error) {
    // Dann bleibt es bei der Liste von Node. Elsewise laeuft trotzdem.
    console.error("System certificates unavailable:", error.message);
    return false;
  }
}
module.exports = { trustSystem };
