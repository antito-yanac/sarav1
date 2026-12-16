import { obtenerFirestore, obtenerAuth } from "./firebase-app.js?v=20261216-rt1a";
import { esAdministrador } from "./auth.js?v=20261216-rt1a";
import { doc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { cambiarModo, configRef, refLatido } from "./operacion.js?v=20261216-rt1a";
import { modoActivo, latidoValido, millis } from "./state-core.mjs?v=20261216-rt1a";
export function iniciarContingenciaAdmin(){
 const $=id=>document.getElementById(id),root=$("cc-control");
 if(!root)return()=>{};
 const db=obtenerFirestore(), modal=$("cc-modal");
 const botones=[["cc-activar-manual","manual"],["cc-activar-auto","automatico"],["cc-activar-strike","strikeguard"]];
 let cfg=null,latido=null,backend=null,online=false,fbOk=false,pending=null,busy=false;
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
  for(const [id,v] of botones){const btn=$(id);if(btn)btn.disabled=busy||!online||(v==="automatico"&&!fresco)||m===({manual:"keraunos_manual",automatico:"keraunos_automatico",strikeguard:"strikeguard_manual"}[v]);}
 }
 const stops=[
  onSnapshot(configRef,{includeMetadataChanges:true},s=>{online=server(s);if(online)cfg=s.data()||null;pintar()},()=>{online=false;pintar()}),
  onSnapshot(refLatido,{includeMetadataChanges:true},s=>{fbOk=server(s);if(fbOk)latido=s.data();pintar()},()=>{fbOk=false;pintar()}),
  onSnapshot(doc(db,"sistema","sara_backend"),{includeMetadataChanges:true},s=>{backend=server(s)?s.data():null;pintar()},()=>{backend=null;pintar()})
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
 return()=>{stops.forEach(f=>f());clearInterval(t);for(const [b,f] of listeners)b.removeEventListener("click",f);$("cc-confirmar").removeEventListener("click",confirmar);$("cc-cancelar").removeEventListener("click",cancelar)};
}
