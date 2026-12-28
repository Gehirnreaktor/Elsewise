// ask.cjs: holt JSON aus dem Netz und sagt im Fehlerfall, woran es lag.

// Aus "fetch failed" wird etwas Brauchbares. Der eigentliche Grund steckt in error.cause.
function reason(error) {
  if (error.name === "TimeoutError") return "no answer in time";
  const cause = error.cause;
  const code = cause?.code || cause?.errors?.[0]?.code;
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return "address not found, is this PC online? (" + code + ")";
  if (/CERT|SIGNATURE|ISSUER/.test(code))
    return "the certificate is not trusted, maybe an antivirus or proxy inspects the connection (" + code + ")";
  return code || cause?.message || error.message;
}
// Klappt die Verbindung nicht, gibt es genau einen zweiten Versuch. Eine Absage wie 403 oder 429 gilt sofort.
async function askJson(url, options = {}, seconds = 10) {
  for (let tries = 1; ; tries++) {
    let response;
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(seconds * 1000) });
      if (response.ok) return await response.json();
    } catch (error) {
      if (tries === 2) throw Error(reason(error));
      continue;
    }
    await response.body?.cancel();
    if (response.status === 403 || response.status === 429)
      throw Error("too many requests, try again later (" + response.status + ")");
    if (response.status < 500 || tries === 2) throw Error("error " + response.status);
  }
}
module.exports = { askJson, reason };
