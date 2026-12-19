// SARA Real-Time V1: Web Push + carga SIEMPRE fresca.
// Las páginas y el código propio se piden a la red saltando la caché HTTP (cache:"reload"),
// de modo que ningún navegador pueda arrancar con una copia vieja aunque el hosting
// (p. ej. GitHub Pages) fije cabeceras de caché. No se guarda nada en Cache Storage.
const BUILD_SW = "20261219-rt4";
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  const claves=await caches.keys();
  await Promise.all(claves.filter(k=>k.startsWith("sara-")).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));

const FRESCO=/\.(?:html|js|mjs|css|json|webmanifest)$/i;
const PAGINA_SIN_CONEXION=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SARA · Sin conexión</title>
<body style="font-family:system-ui,sans-serif;background:#1a1a2e;color:#fff;margin:0;display:grid;place-items:center;min-height:100vh;text-align:center">
<main style="max-width:420px;padding:24px"><h1 style="font-size:26px">Sin conexión</h1>
<p>SARA no puede confirmar el estado de las alertas. No se muestra información antigua.</p>
<p>Si hay una alerta activa, siga el procedimiento operativo.</p><p id="e" style="opacity:.7">Reintentando…</p></main>
<script>addEventListener("online",()=>location.reload());setInterval(()=>fetch(location.href,{cache:"no-store"}).then(r=>r.ok&&location.reload()).catch(()=>{}),5000)</script></body></html>`;
async function frescas(req,esNavegacion){
  try{ return await fetch(req,{cache:"reload"}); }
  catch(err){
    if(esNavegacion)return new Response(PAGINA_SIN_CONEXION,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
    return Response.error();
  }
}
self.addEventListener("fetch",e=>{
  const req=e.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin||url.pathname.includes("/libs/"))return; // librerías con versión fija: caché normal
  const nav=req.mode==="navigate";
  if(!nav&&!FRESCO.test(url.pathname))return;
  e.respondWith(frescas(req,nav));
});

const PATRON={roja:[600,150,600,150,600,150,1200,300,1200],naranja:[500,150,500,150,900],amarilla:[400,150,400]};
function coincideRuta(urlCliente,ruta){
  const p=new URL(urlCliente).pathname;
  return ruta==="strikeguard.html"?p.endsWith("/strikeguard.html"):(p.endsWith("/")||p.endsWith("/index.html"));
}
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  const ruta=e.notification.data?.ruta==="strikeguard.html"?"strikeguard.html":"index.html";
  const id=e.notification.data?.eventId;
  const destino=new URL(ruta,self.location.href);
  e.waitUntil((async()=>{
    const lista=await clients.matchAll({type:"window",includeUncontrolled:true});
    for(const c of lista){
      if(coincideRuta(c.url,ruta)&&"focus" in c){
        await c.focus();
        c.postMessage({tipo:"sara-ack",eventId:id});    // el usuario vio el aviso
        c.postMessage({tipo:"sara-revalidar"});         // y se vuelve a confirmar con el servidor
        return;
      }
    }
    if(id)destino.searchParams.set("ack",id);
    await clients.openWindow(destino.href);
  })());
});
importScripts("https://www.gstatic.com/firebasejs/12.17.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.17.0/firebase-messaging-compat.js");
const firebaseConfig = {
    apiKey: "AIzaSyDc5EUjoE5HjkVWnTGJwWSDraszijxBz1E",
    authDomain: "antitomessage.firebaseapp.com",
    projectId: "antitomessage",
    storageBucket: "antitomessage.firebasestorage.app",
    messagingSenderId: "301615802026",
    appId: "1:301615802026:web:d1a6cec0c1e21a71ad92d3",
    measurementId: "G-2NWGFM3L53"
};

firebase.initializeApp(firebaseConfig);
const messaging=firebase.messaging();
messaging.onBackgroundMessage(async payload=>{
  const d=payload.data||{};
  if(!d.eventId)return; // Solo el backend RT utiliza data messages con identificador.
  await self.registration.showNotification(d.titulo||"SARA · Antamina",{
    body:d.cuerpo||"Consulte el estado vigente en SARA",icon:"./web-app-manifest-192x192.png",
    timestamp:Number(d.fecha)||Date.now(),badge:"./favicon-96x96.png",
    tag:"sara-"+d.eventId,           // un solo aviso por evento: los recordatorios lo reemplazan
    renotify:true,                   // ...pero vuelven a sonar/vibrar
    requireInteraction:true,silent:false,vibrate:PATRON[d.nivel]||[300,100,300],
    actions:[{action:"ver",title:"Ver alerta"}],
    data:{ruta:d.ruta==="strikeguard.html"?"strikeguard.html":"index.html",eventId:d.eventId}
  });
});
