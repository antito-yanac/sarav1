import { obtenerFirestore } from "./firebase-app.js?v=20261219-rt4";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { modoActivo, idsZona, ZONAS, validarEstado, latidoValido, latidoMaxMs, textoEvento, millis } from "./state-core.mjs?v=20261219-rt4";
import { pintarPoligonoZona } from "./map.js?v=20261219-rt4";
import { renderEstadoRT } from "./alertas.js?v=20261219-rt4";
import { notificarCambioVisible } from "./notifications.js?v=20261219-rt4";
import { ahora, sincronizarReloj } from "./reloj-servidor.js?v=20261219-rt4";
const db=obtenerFirestore();
const server=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
let modo=null, epoch=null, datos=null, latido=null, cfgOK=false, estadoOK=false, latidoOK=false;
let stopEstado=null,stopLatido=null, revision=0, cola=Promise.resolve(), ultimoEvento=new Map(), primera=true, keyAnterior="";
let ultimaVerificacion=0, cerrado=false;
// Respaldo visual: tras una ausencia, el estado anterior NO se pinta como vigente; solo vuelve
// (marcado «sin confirmar», con su antigüedad) si el servidor no responde en ESPERA_RESPALDO_MS.
const ESPERA_RESPALDO_MS=10000, AUSENCIA_DESCARTE_MS=15000;
let respaldo=null, timerRespaldo=null, datosDesde=0, ocultoDesde=0, ultimaSenal=Date.now(), ultimaReconexion=0;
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
      if(server(s)){espera=1500;ultimaSenal=Date.now();}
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
  const tAhora=ahora();
  const apagado=["detenido","caido","error","iniciando"].includes(latido?.estado);
  const fresco=!auto||(latidoOK&&!apagado&&(latidoValido(latido,tAhora)|| (latido?.lecturaValida===true && millis(latido.ultimoIntento)>0 && tAhora-millis(latido.ultimoIntento)<=latidoMaxMs(latido) && millis(latido.ultimoIntento)<=tAhora+30000)));
  const listo=cfgOK&&estadoOK&&fresco&&validarEstado(datos,modo,epoch);
  const zonas=ids.map(id=>{
    const z=datos?.zonas?.[id];
    const t=millis(z?.inicioServidor);
    return z?{...z,...(t&&z.venceMs?{timestampInicio:t,venceMs:t+z.duracionMin*60000}:{}),confirmado:!!(listo&&z.confirmado)}
      :{distrito:ZONAS[id],nivel:"desconocido",confirmado:false};
  });
  const atrasado=!auto&&zonas.some(z=>z.confirmado&&Number.isFinite(z.venceMs)&&tAhora>=z.venceMs);
  if(atrasado)for(const z of zonas)if(Number.isFinite(z.venceMs)&&tAhora>=z.venceMs)z.confirmado=false;
  const completo=listo&&!atrasado&&zonas.every(z=>z.confirmado);
  const sinPermiso=Object.values(errores).some(e=>e?.includes("permission-denied"));
  // Etiquetas públicas: sin nombres de servicios ni detalles de configuración.
  const msg= !navigator.onLine?"Sin conexión":
    sinPermiso?"No disponible":
    !modo?(cfgOK?"Sin confirmar":"Consultando"):
    !cfgOK||!estadoOK?"Reconectando":
    !fresco?(auto?"Conectando":"Sin confirmar"):
    atrasado?"Actualizando":
    !completo?"Sin confirmar":
    "📶";
  // tiempo real online Texto visible: confirma al usuario cuán reciente es lo que ve (no cambia la lógica de msg).
  let msgMostrar=msg;
  if(completo&&auto){
    const seg=Math.max(0,Math.round((tAhora-millis(latido?.ultimaConsultaExitosa))/1000));
    // if(Number.isFinite(seg)&&seg<180)msgMostrar=`📶·${seg} s`;
    if(Number.isFinite(seg)&&seg<180)msgMostrar=`📶`;
  }else if(!completo&&auto&&msg==="Conectando"&&millis(latido?.ultimaConsultaExitosa)>0&&Math.round((tAhora-millis(latido.ultimaConsultaExitosa))/1000)>=20){
    const seg=Math.round((tAhora-millis(latido.ultimaConsultaExitosa))/1000);
    msgMostrar=`Conectando · sin lectura de la fuente hace ${seg<120?seg+" s":Math.round(seg/60)+" min"}`;
  }else if(!completo&&msg!=="Conectando"&&datos&&datosDesde){
    const min=Math.max(1,Math.round((Date.now()-datosDesde)/60000));
    msgMostrar=`${msg} · último dato de hace ${min} min`;
  }
  pintarStatus(msgMostrar,completo);
  // Se conservan los colores de alerta conocidos, pero nunca verde no confirmado.
  const conectando=msg==="Conectando";
  document.documentElement.dataset.saraConexion=conectando?"conectando":"";
  const firma=JSON.stringify([gen,completo,conectando,zonas.map(z=>[z.distrito,z.nivel,z.confirmado,z.eventId,z.venceMs])]);
  const info=document.getElementById("info-content");
  if(info)info.textContent=msgMostrar;
  // Actualizar únicamente la leyenda del splash, incluso si el estado no cambió.
  const splash=document.getElementById("sara-verificacion");
  const pie=document.getElementById("sara-verificacion-estado");
  if(splash&&pie){
    const texto=msg==="Consultando"||msg==="Actualizando"?"Actualizando información…":msg==="Conectando"?"Conectando con la fuente de alertas…":msgMostrar;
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
        notificarCambioVisible(z.eventId,{...textoEvento(z),nivel:z.nivel});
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
    if(estadoOK){datos=s.data();datosDesde=Date.now();respaldo=null;clearTimeout(timerRespaldo);}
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
  // Latido del backend (cada 60 s): sirve para detectar conexiones «zombi» en cualquier modo.
  const conectarBackend=()=>escuchar(doc(db,"sistema","sara_backend"),()=>{},()=>{});
  let stop=conectarConfig(), stopBackend=conectarBackend();
  sincronizarReloj().catch(()=>{});
  actualizar();
  function reiniciar(){
    stop();stopBackend();stop=conectarConfig();stopBackend=conectarBackend();
    if(modo)comenzarModo(modo,epoch,true);
  }
  // descartarVisual=true: el estado anterior deja de mostrarse como vigente hasta que el servidor confirme.
  function recuperar(descartarVisual=false){
    if(cerrado||document.visibilityState==="hidden"||Date.now()-ultimaVerificacion<1500)return;
    ultimaVerificacion=Date.now();
    sincronizarReloj().catch(()=>{});
    if(descartarVisual&&datos){
      respaldo={datos,latido};
      datos=null;latido=null;
      clearTimeout(timerRespaldo);
      timerRespaldo=setTimeout(()=>{
        if(cerrado||estadoOK||!respaldo)return;
        datos=respaldo.datos;latido=respaldo.latido;respaldo=null;actualizar(); // visible, pero como «sin confirmar»
      },ESPERA_RESPALDO_MS);
    }
    cfgOK=false;estadoOK=false;latidoOK=false;actualizar();
    reiniciar();
  }
  // Vigilancia: si el servidor deja de dar señal de vida (socket muerto al suspender el móvil,
  // proxy que corta el streaming…), se reconecta sin esperar a que el usuario lo note.
  const reloj=setInterval(()=>{
    actualizar();
    if(cerrado||document.visibilityState!=="visible"||!modo)return;
    const limite=modo==="keraunos_automatico"?75000:150000, t=Date.now();
    if(t-ultimaSenal>limite&&t-ultimaReconexion>30000){ultimaReconexion=t;recuperar(false);}
  },3000);
  const alVolver=()=>{
    if(document.visibilityState==="hidden"){ocultoDesde=Date.now();return;}
    const ausente=ocultoDesde?Date.now()-ocultoDesde:0;
    ocultoDesde=0;
    recuperar(ausente>AUSENCIA_DESCARTE_MS);
  };
  const push=()=>{if(!cfgOK||!estadoOK)recuperar(false)};
  const pageshow=e=>{if(e.persisted)recuperar(true)};
  const online=()=>recuperar(true);
  const offline=()=>{cfgOK=false;estadoOK=false;latidoOK=false;actualizar()};
  window.addEventListener("online",online);window.addEventListener("offline",offline);
  document.addEventListener("visibilitychange",alVolver);window.addEventListener("pageshow",pageshow);
  window.addEventListener("sara-push",push);
  window.SARA_REALTIME={diagnostico:()=>({modo,epoch,cfgOK,estadoOK,latidoOK,fresco:latidoValido(latido,ahora()),errores:{...errores},zonas:datos?.zonas,
      relojDesfaseMs:window.__saraReloj?.desfaseMs?.()}),recuperar:()=>recuperar(true)};
  return ()=>{cerrado=true;stop();stopBackend();stopEstado?.();stopLatido?.();clearInterval(reloj);clearTimeout(timerRespaldo);
    window.removeEventListener("online",online);window.removeEventListener("offline",offline);document.removeEventListener("visibilitychange",alVolver);window.removeEventListener("pageshow",pageshow);window.removeEventListener("sara-push",push);};
}
