import { obtenerFirestore, obtenerAuth } from "./firebase-app.js?v=20261216-rt1b";
import { esAdministrador } from "./auth.js?v=20261216-rt1b";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { cambiarModo, configRef, refLatido, refEstado } from "./operacion.js?v=20261216-rt1b";
import { modoActivo, latidoValido, millis, validarEstado } from "./state-core.mjs?v=20261216-rt1b";
export function iniciarContingenciaAdmin(){
 const $=id=>document.getElementById(id),root=$("cc-control");
 if(!root)return()=>{};
 const db=obtenerFirestore(), modal=$("cc-modal");
 const botones=[["cc-activar-manual","manual"],["cc-activar-auto","automatico"],["cc-activar-strike","strikeguard"]];
 let cfg=null,latido=null,backend=null,online=false,fbOk=false,pending=null,busy=false;
 // Diagnóstico de solo lectura: no interviene en el cambio de modalidad ni en las alertas.
 let stopDiagnostico=null, claveDiagnostico="", revisionDiagnostico=0, estadoDiagnostico=null;
 const errores={config:null,estado:null,latido:null,backend:null};
 const detalle=e=>String(e?.code||e?.message||"error de lectura");
 const server=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
 const hora=x=>millis(x)?new Date(millis(x)).toLocaleString("es-PE"):"sin dato";
 function pintar(){
  const m=online?modoActivo(cfg):null, fresco=fbOk&&latidoValido(latido);
  $("cc-titulo-modo").textContent=m==="keraunos_automatico"?"🟢 Automático":m==="keraunos_manual"?"🟠 Manual":m==="strikeguard_manual"?"🛡️ StrikeGuard":"⚪ No confirmado";
  for(const el of root.querySelectorAll(".cc-estado")) el.classList.toggle("activo",
    el.dataset.estado===(m==="keraunos_automatico"?"automatico":m==="keraunos_manual"?"manual":m==="strikeguard_manual"?"strikeguard":"desconocido"));
  $("cc-resumen").textContent=m?"Modalidad pública vigente: "+m.replaceAll("_"," "):"Seleccione la modalidad para inicializar el sistema RT.";
  $("cc-firestore").textContent=online?"Firestore confirmado":"Sin confirmación Firestore";
  $("cc-actualizado").textContent="Última selección: "+hora(cfg?.actualizado);
  const servicio=millis(backend?.ultimoLatido)>0&&Date.now()-millis(backend.ultimoLatido)<180000;
  $("cc-fuente").textContent="Scraper: "+(fresco?"verificado":"sin confirmación reciente")+" · Backend manual/FCM: "+(servicio?"activo":"sin confirmación");
  const diagnostico=[];
  for(const [origen,error] of Object.entries(errores))if(error)diagnostico.push(origen+": "+error);
  if(online&&!m)diagnostico.push("Modo RT1 sin inicializar · seleccione en administración");
  if(m&&!errores.estado){
    if(!estadoDiagnostico)diagnostico.push("Estado Firestore pendiente de confirmación");
    else {
      const zonas=Object.values(estadoDiagnostico.zonas);
      if(zonas.some(z=>!z.confirmado))diagnostico.push("Estado parcial · zonas pendientes de confirmar");
      if(m!=="keraunos_automatico"&&zonas.some(z=>z.confirmado&&Number.isFinite(z.venceMs)&&Date.now()>=z.venceMs))
        diagnostico.push("Transición pendiente del servidor");
    }
  }
  if(m==="keraunos_automatico"&&!fresco)diagnostico.push("Scraper sin verificación reciente");
  const elDiagnostico=$("cc-diagnostico");
  if(elDiagnostico)elDiagnostico.textContent="Diagnóstico RT1: "+(diagnostico.join(" · ")||"Sin incidencias de lectura detectadas");
  for(const [id,v] of botones){const btn=$(id);if(btn)btn.disabled=busy||!online||(v==="automatico"&&!fresco)||m===({manual:"keraunos_manual",automatico:"keraunos_automatico",strikeguard:"strikeguard_manual"}[v]);}
 }
 function observarEstado(){
  const m=online?modoActivo(cfg):null, clave=m?m+":"+cfg.epoch:"";
  if(clave===claveDiagnostico)return;
  claveDiagnostico=clave; const gen=++revisionDiagnostico;
  stopDiagnostico?.(); stopDiagnostico=null; estadoDiagnostico=null; errores.estado=null;
  if(!m)return;
  const epoch=cfg.epoch;
  stopDiagnostico=onSnapshot(refEstado(m),{includeMetadataChanges:true},s=>{
   if(gen!==revisionDiagnostico)return;
   estadoDiagnostico=server(s)&&s.exists()&&validarEstado(s.data(),m,epoch)?s.data():null;
   if(server(s))errores.estado=estadoDiagnostico?null:s.exists()?"estado-invalido":"documento-no-existe";
   pintar();
  },e=>{if(gen===revisionDiagnostico){estadoDiagnostico=null;errores.estado=detalle(e);pintar()}});
 }
 const stops=[
  onSnapshot(configRef,{includeMetadataChanges:true},s=>{
   online=server(s);
   if(online){cfg=s.data()||null;errores.config=s.exists()?null:"documento-no-existe";}
   observarEstado();pintar();
  },e=>{online=false;errores.config=detalle(e);observarEstado();pintar()}),
  onSnapshot(refLatido,{includeMetadataChanges:true},s=>{
   fbOk=server(s);if(fbOk){latido=s.data();errores.latido=s.exists()?null:"documento-no-existe";}pintar();
  },e=>{fbOk=false;errores.latido=detalle(e);pintar()}),
  onSnapshot(doc(db,"sistema","sara_backend"),{includeMetadataChanges:true},s=>{
   backend=server(s)?s.data():null;if(server(s))errores.backend=s.exists()?null:"documento-no-existe";pintar();
  },e=>{backend=null;errores.backend=detalle(e);pintar()})
 ];
 const listeners=[];
 for(const [id,v] of botones){const btn=$(id);if(!btn)continue;
  const f=()=>{
   if(!online||busy||!esAdministrador(obtenerAuth().currentUser))return;
   pending=v;$("cc-modal-titulo").textContent="Cambiar modalidad pública";
   $("cc-modal-mensaje").textContent=v==="automatico"?"Volver a Keraunos automático solo si sus 4 zonas están confirmadas y el scraper está activo.":v==="manual"?"Asumir control manual de Keraunos. Las cuatro zonas quedan pendientes de confirmar hasta que el operador emita o libere cada una. El scraper no determina la vista pública.":"Activar StrikeGuard manual. Se redirigirá a la página de tres zonas. Confirme cada zona desde su panel.";
   modal.showModal();
  };btn.addEventListener("click",f);listeners.push([btn,f]);
 }
 const confirmar=async()=>{
  if(!pending||busy)return;busy=true;pintar();$("cc-confirmar").disabled=true;
  try{await cambiarModo(pending);pending=null;modal.close();$("cc-aviso").textContent="✅ Modalidad confirmada por Firestore."}
  catch(e){$("cc-modal-mensaje").textContent="No se pudo cambiar: "+e.message}
  finally{busy=false;$("cc-confirmar").disabled=false;pintar()}
 };
 const cancelar=()=>{pending=null;modal.close()};
 $("cc-confirmar").addEventListener("click",confirmar);$("cc-cancelar").addEventListener("click",cancelar);
 const t=setInterval(pintar,5000);pintar();
 return()=>{++revisionDiagnostico;stopDiagnostico?.();stops.forEach(f=>f());clearInterval(t);for(const [b,f] of listeners)b.removeEventListener("click",f);$("cc-confirmar").removeEventListener("click",confirmar);$("cc-cancelar").removeEventListener("click",cancelar)};
}
