import { crearMapa, pintarZonasBaseVerde } from "./map.js?v=20261216-rt1b";
import { iniciarTiempoReal } from "./realtime.js?v=20261216-rt1b";
import { inicializarFirebase } from "./notifications.js?v=20261216-rt1b";
function iniciar(){
  try{crearMapa("map"); pintarZonasBaseVerde("desconocido").catch(e=>console.warn("Cartografía:",e));}
  catch(e){console.error("Cartografía:",e);}
  // No esperar la cartografía para abrir Firestore.
  iniciarTiempoReal();
  inicializarFirebase().catch(e=>console.warn("Push:",e.message));
}
iniciar();
