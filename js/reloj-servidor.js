// js/reloj-servidor.js
// ============================================================
// Reloj común para todos los dispositivos.
// Las cuentas regresivas y la frescura del latido se calculaban con
// Date.now() del teléfono/PC: un reloj desfasado mostraba tiempos
// distintos. Aquí se mide el desfase contra el servidor web usando la
// cabecera HTTP Date (resolución de 1 s, compensada con medio RTT) y
// el resto del código usa ahora() en lugar de Date.now().
// ============================================================
let desfase = 0, sincronizado = false, ultimaSync = 0, enCurso = null;

export const ahora = () => Date.now() + desfase;
export const relojSincronizado = () => sincronizado;
export const desfaseMs = () => desfase;

async function muestra() {
  const t0 = Date.now();
  const r = await fetch("./version.json?_=" + t0.toString(36), { cache: "no-store" });
  const t1 = Date.now();
  const cab = r.headers.get("date");
  if (!cab) return null;
  let srv = Date.parse(cab);
  if (!Number.isFinite(srv)) return null;
  // NO se suma la cabecera Age: GitHub Pages/Fastly sirven copias en caché (X-Cache: HIT, Age hasta 600 s)
  // pero ponen en Date la hora de ENTREGA. Sumar Age adelantaba el reloj hasta 10 min y la web veía
  // el latido del scraper como viejo («Conectando…» permanente).
  const rtt = t1 - t0;
  // Date está truncada al segundo (+500 ms al centro) y se generó ~rtt/2 antes de t1.
  return { desfase: srv + 500 + rtt / 2 - t1, rtt };
}

export function sincronizarReloj() {
  if (enCurso) return enCurso;
  if (Date.now() - ultimaSync < 5000 && sincronizado) return Promise.resolve(desfase);
  enCurso = (async () => {
    const m = [];
    for (let i = 0; i < 3; i++) {
      try { const x = await muestra(); if (x) m.push(x); } catch { /* sin red */ }
      if (i < 2) await new Promise(r => setTimeout(r, 250));
    }
    if (m.length) {
      m.sort((a, b) => a.rtt - b.rtt);          // la de menor latencia es la más fiable
      const d = m[0].desfase;
      // Menos de ~1 s es ruido de medición; más de 12 h se descarta por inverosímil (respuesta de caché rota).
      desfase = Math.abs(d) < 1200 || Math.abs(d) > 43_200_000 ? 0 : Math.round(d);
      sincronizado = true; ultimaSync = Date.now();
    }
    return desfase;
  })().finally(() => { enCurso = null; });
  return enCurso;
}

sincronizarReloj().catch(() => {});
setInterval(() => sincronizarReloj().catch(() => {}), 300000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sincronizarReloj().catch(() => {}); });
window.addEventListener("online", () => sincronizarReloj().catch(() => {}));
window.__saraReloj = { ahora, desfaseMs, sincronizado: relojSincronizado, sincronizar: sincronizarReloj };
