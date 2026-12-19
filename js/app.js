import { crearMapa, pintarZonasBaseVerde } from "./map.js?v=20261219-rt4";
import { iniciarTiempoReal } from "./realtime.js?v=20261219-rt4";
import { inicializarFirebase } from "./notifications.js?v=20261219-rt4";
function iniciar(){
  try{crearMapa("map"); pintarZonasBaseVerde("desconocido").catch(e=>console.warn("Cartografía:",e));}
  catch(e){console.error("Cartografía:",e);}
  // No esperar la cartografía para abrir Firestore.
  iniciarTiempoReal();
  inicializarFirebase().catch(e=>console.warn("Push:",e.message));
}
iniciar();
