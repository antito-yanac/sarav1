import { collection, doc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import { obtenerFirestore } from "./firebase-app.js?v=20261216-rt1a";
import { publicarManual, configRef } from "./operacion.js?v=20261216-rt1a";
import { modoActivo } from "./state-core.mjs?v=20261216-rt1a";
export async function enviarMensajePush(titulo,cuerpo,datosAlerta=null){
  const nombre=window.__APP_CONFIG__?.coleccion||"mensajes_push";
  if(datosAlerta && ["alerta","alerta-resuelta"].includes(datosAlerta.tipo)){
    if(datosAlerta.origen!=="manual") throw Error("La emisión pública automática pertenece al scraper");
    return publicarManual(nombre,titulo,cuerpo,datosAlerta);
  }
  const db=obtenerFirestore(), event=doc(collection(db,"sara_push"));
  return runTransaction(db,async tx=>{
    const c=(await tx.get(configRef)).data(),modo=modoActivo(c);
    const requerido=nombre==="mensajes_strikeguard"?"strikeguard_manual":nombre==="mensajes_keraunos"?"keraunos_manual":modo;
    if(!modo||modo!==requerido||modo==="keraunos_automatico")throw Error("Active el modo manual correspondiente.");
    const texto={titulo:String(titulo).slice(0,100),cuerpo:String(cuerpo).slice(0,500)};
    tx.set(doc(db,nombre,event.id),{...texto,fecha:serverTimestamp(),modo,epoch:c.epoch});
    tx.set(event,{...texto,modo,epoch:c.epoch,nivel:"mensaje",estado:"pendiente",fecha:serverTimestamp()});
  });
}
