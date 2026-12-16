import { obtenerFirestore } from "./firebase-app.js?v=20261216-rt1b";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { modoActivo, idsZona, ZONAS, validarEstado, latidoValido, textoEvento, millis } from "./state-core.mjs?v=20261216-rt1b";
import { pintarPoligonoZona } from "./map.js?v=20261216-rt1b";
import { renderEstadoRT } from "./alertas.js?v=20261216-rt1c";
import { notificarCambioVisible } from "./notifications.js?v=20261216-rt1b";
const db=obtenerFirestore();
const server=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
let modo=null, epoch=null, datos=null, latido=null, cfgOK=false, estadoOK=false, latidoOK=false;
let stopEstado=null,stopLatido=null, revision=0, cola=Promise.resolve(), ultimoEvento=new Map(), primera=true, keyAnterior="";
let ultimaVerificacion=0, cerrado=false;
const errores={config:null,estado:null,latido:null};
const errorRT=e=>String(e?.code||e?.message||"error de lectura");
const status=document.createElement("div");
status.id="sara-rt-status"; status.setAttribute("role","status"); status.setAttribute("aria-live","polite");
document.body.append(status);
function pintarStatus(txt,ok=false){ status.textContent=txt; status.dataset.ok=String(ok); }
function escuchar(ref,callback,error){
  let unsub, timer, activo=true, espera=1500;
  function conectar(){
    if(!activo)return;
    unsub=onSnapshot(ref,{includeMetadataChanges:true},s=>{
      if(!activo)return;
      if(server(s))espera=1500;
      callback(s);
    },e=>{
      if(!activo)return; error(e);
      timer=setTimeout(conectar,espera); espera=Math.min(espera*2,60000);
    });
  }
  conectar();
  return ()=>{activo=false;clearTimeout(timer);unsub?.()};
}
function actualizar(){
  const gen=revision;
  const auto=modo==="keraunos_automatico";
  const ids=modo?idsZona(modo):Object.keys(ZONAS).slice(0,location.pathname.endsWith("strikeguard.html")?3:4);
  const fresco=!auto||(latidoOK&&(latidoValido(latido)|| (latido?.lecturaValida===true && millis(latido.ultimoIntento)>0 && Date.now()-millis(latido.ultimoIntento)<=180000 && millis(latido.ultimoIntento)<=Date.now()+30000)));
  const listo=cfgOK&&estadoOK&&fresco&&validarEstado(datos,modo,epoch);
  const zonas=ids.map(id=>{
    const z=datos?.zonas?.[id];
    const t=millis(z?.inicioServidor);
    return z?{...z,...(t&&z.venceMs?{timestampInicio:t,venceMs:t+z.duracionMin*60000}:{}),confirmado:!!(listo&&z.confirmado)}
      :{distrito:ZONAS[id],nivel:"desconocido",confirmado:false};
  });
  const atrasado=!auto&&zonas.some(z=>z.confirmado&&Number.isFinite(z.venceMs)&&Date.now()>=z.venceMs);
  if(atrasado)for(const z of zonas)if(Number.isFinite(z.venceMs)&&Date.now()>=z.venceMs)z.confirmado=false;
  const completo=listo&&!atrasado&&zonas.every(z=>z.confirmado);
  const sinPermiso=Object.values(errores).some(e=>e?.includes("permission-denied"));
  // Etiquetas públicas: sin nombres de servicios ni detalles de configuración.
  const msg= !navigator.onLine?"Sin conexión":
    sinPermiso?"No disponible":
    !modo?(cfgOK?"Sin confirmar":"Consultando"):
    !cfgOK||!estadoOK?"Reconectando":
    !fresco?"Sin confirmar":
    atrasado?"Actualizando":
    !completo?"Sin confirmar":
    "Tiempo real";
  pintarStatus(msg,completo);
  // Se conservan los colores de alerta conocidos, pero nunca verde no confirmado.
  const firma=JSON.stringify([gen,completo,zonas.map(z=>[z.distrito,z.nivel,z.confirmado,z.eventId,z.venceMs])]);
  const info=document.getElementById("info-content");
  if(info)info.textContent=msg;
  // Actualizar únicamente la leyenda del splash, incluso si el estado no cambió.
  const splash=document.getElementById("sara-verificacion");
  const pie=document.getElementById("sara-verificacion-estado");
  if(splash&&pie){
    const texto=msg==="Consultando"||msg==="Actualizando"?"Actualizando información…":msg;
    if(pie.textContent!==texto)pie.textContent=texto;
    splash.dataset.error=String(msg==="Sin conexión"||msg==="No disponible");
  }
  if(firma===keyAnterior)return; keyAnterior=firma;
  renderEstadoRT(zonas,completo);
  for(const z of zonas){
    if(z.confirmado&&z.eventId){
      const prev=ultimoEvento.get(z.distrito);
      if(prev!==z.eventId&&z.nivel!=="desconocido"&&(!primera||["roja","naranja","amarilla"].includes(z.nivel))){
        // El estado ordena mapa/sonido. FCM gestiona notificación del sistema.
        notificarCambioVisible(z.eventId,textoEvento(z));
      }
      ultimoEvento.set(z.distrito,z.eventId);
    }
  }
  if(listo&&zonas.some(z=>z.confirmado))primera=false;
  cola=cola.catch(console.warn).then(async()=>{
    if(gen!==revision)return;
    for(const z of zonas){
      if(gen!==revision)return;
      const nivel=z.confirmado||["amarilla","naranja","roja"].includes(z.nivel)?z.nivel:"desconocido";
      const pintado=await pintarPoligonoZona(z.distrito,undefined,nivel);
      if(!pintado&&gen===revision)keyAnterior="";
    }
  });
}
function comenzarModo(m,e,conservar=false){
  revision++; stopEstado?.();stopLatido?.();
  modo=m;epoch=e;estadoOK=false;latidoOK=false;keyAnterior="";
  errores.estado=null;errores.latido=null;
  if(!conservar){datos=null;latido=null;primera=true;ultimoEvento.clear();}
  actualizar();
  if(!m)return;
  const gen=revision;
  stopEstado=escuchar(doc(db,"estados_actuales",m),s=>{
    if(gen!==revision)return;
    estadoOK=server(s)&&s.exists()&&validarEstado(s.data(),m,e);
    if(server(s))errores.estado=estadoOK?null:s.exists()?"estado-invalido":"documento-no-existe";
    if(estadoOK)datos=s.data();
    actualizar();
  },e=>{if(gen===revision){errores.estado=errorRT(e);estadoOK=false;actualizar()}});
  if(m==="keraunos_automatico")stopLatido=escuchar(doc(db,"sistema","keraunos_heartbeat"),s=>{
    if(gen!==revision)return;
    latidoOK=server(s)&&s.exists(); if(server(s))errores.latido=latidoOK?null:"documento-no-existe";
    if(latidoOK)latido=s.data(); actualizar();
  },e=>{if(gen===revision){errores.latido=errorRT(e);latidoOK=false;actualizar()}});
}
const refConfig=doc(db,"sistema","config_pagina");
function recibirConfig(s){
  cfgOK=server(s)&&s.exists();
  if(server(s))errores.config=s.exists()?null:"documento-no-existe";
  if(!cfgOK){actualizar();return;}
  const cfg=s.data(), m=modoActivo(cfg);
  if(m){
    const strike=location.pathname.endsWith("strikeguard.html");
    if((m==="strikeguard_manual")!==strike){pintarStatus("Actualizando");location.replace(m==="strikeguard_manual"?"./strikeguard.html":"./index.html");return;}
  }
  if(m!==modo||cfg.epoch!==epoch)comenzarModo(m,cfg.epoch);
  else actualizar();
}
export function iniciarTiempoReal(){
  const conectarConfig=()=>escuchar(refConfig,recibirConfig,e=>{errores.config=errorRT(e);cfgOK=false;actualizar()});
  let stop=conectarConfig();
  actualizar();const reloj=setInterval(actualizar,3000);
  // Al volver de suspensión o recuperar red, se exige una nueva confirmación,
  // sin borrar el último peligro ni repetir notificaciones ya vistas.
  function recuperar(){
    if(cerrado||document.visibilityState==="hidden"||Date.now()-ultimaVerificacion<1500)return;
    ultimaVerificacion=Date.now();
    cfgOK=false;estadoOK=false;latidoOK=false;actualizar();
    stop();stop=conectarConfig();
    if(modo)comenzarModo(modo,epoch,true);
  }
  const push=()=>{if(!cfgOK||!estadoOK)recuperar()};
  const pageshow=e=>{if(e.persisted)recuperar()};
  const offline=()=>{cfgOK=false;estadoOK=false;latidoOK=false;actualizar()};
  window.addEventListener("online",recuperar);window.addEventListener("offline",offline);
  document.addEventListener("visibilitychange",recuperar);window.addEventListener("pageshow",pageshow);
  window.addEventListener("sara-push",push);
  window.SARA_REALTIME={diagnostico:()=>({modo,epoch,cfgOK,estadoOK,latidoOK,fresco:latidoValido(latido),errores:{...errores},zonas:datos?.zonas}),recuperar};
  return ()=>{cerrado=true;stop();stopEstado?.();stopLatido?.();clearInterval(reloj);
    window.removeEventListener("online",recuperar);window.removeEventListener("offline",offline);document.removeEventListener("visibilitychange",recuperar);window.removeEventListener("pageshow",pageshow);window.removeEventListener("sara-push",push);};
}
