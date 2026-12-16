// SARA Real-Time V1: solo Web Push; sin interceptar fetch ni servir caché antigua.
const BUILD_SW = "20261216-rt1b";
self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
  const claves=await caches.keys();
  await Promise.all(claves.filter(k=>k.startsWith("sara-")).map(k=>caches.delete(k)));
  // Los registros antiguos de ámbito especial deben migrar a la raíz al abrir la nueva web.
  await self.clients.claim();
})()));
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  const ruta=e.notification.data?.ruta==="strikeguard.html"?"strikeguard.html":"index.html";
  // La nueva página verificará el modo vigente en Firestore.
  const url=new URL(ruta,self.location.href).href;
  e.waitUntil((async()=>{
    const lista=await clients.matchAll({type:"window",includeUncontrolled:true});
    for(const c of lista)if(c.url.split("?")[0]===url&&"focus" in c){await c.focus();return;}
    await clients.openWindow(url);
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
    timestamp:Number(d.fecha)||Date.now(),badge:"./favicon-96x96.png",tag:"sara-"+d.eventId,requireInteraction:true,renotify:false,
    data:{ruta:d.ruta==="strikeguard.html"?"strikeguard.html":"index.html"}
  });
});
