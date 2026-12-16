import { obtenerFirestore } from "./firebase-app.js?v=20261216-rt1b";
import { doc, runTransaction, serverTimestamp, collection } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { modoActivo, validarEstado, estadoVacio, latidoValido, idZona, idsZona, crearManual, textoEvento, millis } from "./state-core.mjs?v=20261216-rt1b";
const db = obtenerFirestore();
export const configRef = doc(db,"sistema","config_pagina");
export const refEstado = modo => doc(db,"estados_actuales",modo);
export const refLatido = doc(db,"sistema","keraunos_heartbeat");

export async function cambiarModo(nuevo) {
  if (!["automatico","manual","strikeguard","index"].includes(nuevo)) throw Error("Modo inválido");
  return runTransaction(db, async tx => {
    const cfgSnap=await tx.get(configRef);
    const cfg=cfgSnap.data()||{};
    const keraunosModo=nuevo==="manual"?"manual":nuevo==="automatico"?"automatico":cfg.keraunosModo;
    const vista=nuevo==="strikeguard"?"strikeguard":"index";
    if(vista==="index" && !["manual","automatico"].includes(keraunosModo)) throw Error("Seleccione primero Keraunos automático o manual desde la central");
    const modo= vista==="strikeguard"?"strikeguard_manual": "keraunos_"+keraunosModo;
    if(modoActivo(cfg)===modo) return;
    if(modo==="keraunos_automatico"){
      const [estado,h]=await Promise.all([tx.get(refEstado(modo)),tx.get(refLatido)]);
      if(!validarEstado(estado.data(),modo) || !Object.values(estado.data().zonas).every(z=>z.confirmado) || !latidoValido(h.data()))
        throw Error("No hay una lectura completa y reciente del scraper. Mantenga el control manual.");
    }
    const epoch=crypto.randomUUID();
    if(modo!=="keraunos_automatico") tx.set(refEstado(modo),{...estadoVacio(modo,epoch),actualizado:serverTimestamp()});
    const nuevoCfg={vista,epoch,actualizado:serverTimestamp()};
    if(keraunosModo) nuevoCfg.keraunosModo=keraunosModo;
    tx.set(configRef,nuevoCfg,{merge:true});
    if(vista==="index") tx.set(doc(db,"sistema","keraunos_control"),{modo:keraunosModo,actualizado:serverTimestamp()},{merge:true});
  });
}

// La emisión manual y su historial/notificación son atómicos. Nunca escribe en
// el estado automático. El documento de control evita escrituras de paneles antiguos.
export async function publicarManual(coleccionNombre,titulo,cuerpo,dato) {
  const modo=coleccionNombre==="mensajes_strikeguard"?"strikeguard_manual":"keraunos_manual";
  const id=idZona(dato.distrito);
  if(!id || !idsZona(modo).includes(id)) throw Error("Zona ajena a este modo");
  const nivel=dato.tipo==="alerta-resuelta"?"vigilancia":String(dato.nivel).toLowerCase();
  const eventRef=doc(collection(db,"sara_push"));
  const hist=doc(db,coleccionNombre,eventRef.id);
  return runTransaction(db, async tx=>{
    const [cfg,s]=await Promise.all([tx.get(configRef),tx.get(refEstado(modo))]);
    const conf=cfg.data();
    if(modoActivo(conf)!==modo) throw Error("El modo manual seleccionado no está activo. Actívelo en administrador.html.");
    const actual=s.data();
    if(!validarEstado(actual,modo,conf.epoch)) throw Error("Estado manual no inicializado");
    if(dato.tipo==="alerta-resuelta" && dato.timestampInicio && (millis(actual.zonas[id]?.inicioServidor)||actual.zonas[id]?.timestampInicio)!==dato.timestampInicio)
      throw Error("La alerta cambió. Confirme el estado vigente antes de liberar.");
    // Reloj local solo para estimación provisional; inicioServidor fija el plazo real.
    const now=Date.now();
    const z=crearManual({distrito:dato.distrito,nivel,duracionMin:dato.duracionMin,now,eventId:eventRef.id,
      lat:typeof dato.lat==="number"?dato.lat:null,lng:typeof dato.lng==="number"?dato.lng:null});
    z.inicioServidor=serverTimestamp();
    const texto=textoEvento(z);
    tx.set(refEstado(modo),{...actual,zonas:{...actual.zonas,[id]:z},actualizado:serverTimestamp()});
    tx.set(hist,{...z,titulo: String(titulo||texto.titulo).slice(0,100),cuerpo:String(cuerpo||texto.cuerpo).slice(0,500),
      tipo:nivel==="vigilancia"?"alerta-resuelta":"alerta",fecha:serverTimestamp(),modo,epoch:conf.epoch});
    tx.set(eventRef,{...texto,modo,epoch:conf.epoch,zona:id,nivel,fecha:serverTimestamp(),estado:"pendiente"});
  });
}
