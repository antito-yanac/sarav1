// La revisión de versiones solo actualiza SOFTWARE, nunca datos de alerta.
// RT2: se comprueba al instante al abrir (sin esperas), cada 60 s, al volver a la pestaña,
// al recuperar red y cuando llega un aviso push. Si hay build nuevo se recarga con URL nueva.
(() => {
  const BUILD_INSTALLED = "20261219-rt4";
  let ultima=0,recargando=false;
  function intentos(remoto){
    try{
      const k="sara_recarga_"+remoto, n=Number(sessionStorage.getItem(k)||0);
      sessionStorage.setItem(k,String(n+1));
      return n;
    }catch{return 0}
  }
  async function comprobar(forzar){
    if(recargando||document.visibilityState==="hidden"||(forzar!==true&&Date.now()-ultima<10000))return;
    ultima=Date.now();
    try{
      const r=await fetch("./version.json?t="+Date.now(),{cache:"no-store"});
      if(!r.ok)return;
      const remoto=(await r.json()).build;
      if(!remoto||remoto===BUILD_INSTALLED)return;
      if(intentos(remoto)>=3)return; // evita bucles si algo intermedio sigue sirviendo código viejo
      const u=new URL(location.href);
      recargando=true;u.searchParams.set("v",remoto);u.searchParams.set("_r",Date.now());
      location.replace(u.href);
    }catch{}
  }
  function sw(){
    if("serviceWorker" in navigator)navigator.serviceWorker.register("./firebase-messaging-sw.js",{scope:"./",updateViaCache:"none"}).then(r=>r.update()).catch(console.warn);
  }
  sw();comprobar(true);setInterval(comprobar,60000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){comprobar();sw()}});
  window.addEventListener("online",()=>comprobar(true));
  window.addEventListener("sara-push",()=>comprobar(true));
  window.addEventListener("pageshow",e=>{if(e.persisted)comprobar(true)});
  window.__saraVersion={comprobar,build:()=>BUILD_INSTALLED};
})();
