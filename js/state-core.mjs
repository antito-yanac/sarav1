// Contrato de estado SARA RT. Sin dependencias del navegador o Firebase.
export const ZONAS = Object.freeze({
  zona1: "Zona 1 - Campamentos", zona2: "Zona 2 - Oficinas Mina",
  zona3: "Zona 3 - Tucush", zona4: "Zona 4 - Tajo"
});
export const MODOS = Object.freeze(["keraunos_automatico", "keraunos_manual", "strikeguard_manual"]);
export const NIVELES = ["vigilancia", "amarilla", "naranja", "roja"];
// Sin latido del scraper durante este tiempo = fuente caída (la web muestra «Conectando…»).
// Antes 180 s: con el scraper apagado la web seguía «en tiempo real» hasta 3 minutos.
export const HEARTBEAT_MAX_MS = 75_000;
// El scraper publica su intervalo de calma; el umbral nunca baja de 75 s ni de 2 ciclos + 15 s.
export const latidoMaxMs = h => Math.max(HEARTBEAT_MAX_MS, 2 * (Number(h?.intervaloMs) || 0) + 15_000);
export const idsZona = modo => Object.keys(ZONAS).slice(0, modo === "strikeguard_manual" ? 3 : 4);
export const idZona = nombre => Object.keys(ZONAS).find(id => ZONAS[id] === nombre);
export function modoActivo(config) {
  if (!config || typeof config.epoch !== "string" || !config.epoch) return null;
  if (config.vista === "strikeguard") return "strikeguard_manual";
  if (config.vista !== "index") return null;
  if (config.keraunosModo === "manual") return "keraunos_manual";
  if (config.keraunosModo === "automatico") return "keraunos_automatico";
  return null;
}
export const millis = x => typeof x === "number" ? x : x instanceof Date ? x.getTime() : x?.toMillis?.() ?? 0;
export function latidoValido(h, now = Date.now()) {
  const t = millis(h?.ultimaConsultaExitosa);
  const apagado = h?.estado === "detenido" || h?.estado === "caido" || h?.estado === "error" || h?.estado === "iniciando";
  return h?.ok === true && !apagado && t > 0 && t <= now + 30_000 && now - t <= latidoMaxMs(h);
}
export function estadoVacio(modo, epoch) {
  return { schema: 1, modo, epoch, zonas: Object.fromEntries(idsZona(modo).map(id => [
    id, { distrito: ZONAS[id], nivel: "desconocido", confirmado: false }
  ])) };
}
export function validarEstado(estado, modo, epoch) {
  if (!estado || estado.schema !== 1 || estado.modo !== modo ||
      (modo !== "keraunos_automatico" && estado.epoch !== epoch)) return false;
  const ids = idsZona(modo);
  return ids.every(id => {
    const z = estado.zonas?.[id];
    return z?.distrito === ZONAS[id] && typeof z.confirmado === "boolean" &&
      (NIVELES.includes(z.nivel) || z.nivel === "desconocido") &&
      (!z.confirmado || z.nivel !== "desconocido") &&
      (modo === "keraunos_automatico" || !z.confirmado || z.nivel === "vigilancia" ||
        (Number.isFinite(z.venceMs) && z.venceMs > 0 && typeof z.eventId === "string"));
  }) && Object.keys(estado.zonas || {}).length === ids.length;
}
export function crearManual({ distrito, nivel, duracionMin = 15, now, eventId, lat=null, lng=null }) {
  if (!idZona(distrito) || !NIVELES.includes(nivel) || !Number.isFinite(now) || !eventId)
    throw new Error("Alerta manual inválida");
  const duracion = nivel === "vigilancia" ? 0 : Math.max(1, Math.min(1440, Number(duracionMin) || 15));
  return { distrito, nivel, confirmado:true, origen:"manual", timestampInicio:now, duracionMin:duracion,
    venceMs:duracion ? now + duracion*60_000 : null, eventId, lat, lng };
}
// Transiciones ancladas al plazo original. Si el backend se reinicia, recupera todas
// las etapas vencidas sin reiniciar sus minutos. Solo el servidor llama a esta función.
export function degradar(zona, now) {
  let z = {...zona}; const cambios = [];
  while (z.confirmado && NIVELES.indexOf(z.nivel)>0 && Number.isFinite(z.venceMs) && now>=z.venceMs) {
    const nivel = NIVELES[NIVELES.indexOf(z.nivel)-1], instante = z.venceMs;
    z = {...z, inicioServidor:null, nivel, timestampInicio:instante, duracionMin:nivel==="vigilancia"?0:1,
      venceMs:nivel==="vigilancia"?null:instante+60_000,
      eventId: z.eventId+"-"+nivel };
    cambios.push(z);
  }
  return {zona:z,cambios};
}
export function textoEvento(z) {
  const nivel = z.nivel.toUpperCase();
  return {titulo: (z.nivel==="vigilancia"?"✅ VIGILANCIA":"⚡ ALERTA "+nivel)+" — "+z.distrito,
    cuerpo: z.distrito+": "+(z.nivel==="vigilancia"?"alerta finalizada.":"nivel "+nivel+". Consulta SARA.")};
}
