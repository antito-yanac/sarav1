// La revisión de versiones solo actualiza SOFTWARE, nunca datos de alerta.
(() => {
  const BUILD_INSTALLED = "20261216-rt1a";
  let ultima=0,recargando=false;
  async function comprobar(){
    if(recargando||document.visibilityState==="hidden"||Date.now()-ultima<10000)return;
    ultima=Date.now();
    try{
      const r=await fetch("./version.json?t="+Date.now(),{cache:"no-store"});
      if(!r.ok)return;
      const remoto=(await r.json()).build;
      if(!remoto||remoto===BUILD_INSTALLED)return;
      const u=new URL(location.href);
      if(u.searchParams.get("v")===String(remoto))return;
      recargando=true;u.searchParams.set("v",remoto);u.searchParams.set("_r",Date.now());
      location.replace(u.href);
    }catch{}
  }
  function sw(){
    if("serviceWorker" in navigator)navigator.serviceWorker.register("./firebase-messaging-sw.js",{scope:"./",updateViaCache:"none"}).then(r=>r.update()).catch(console.warn);
  }
  sw();setTimeout(comprobar,1500);setInterval(comprobar,180000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){comprobar();sw()}});
  window.addEventListener("online",comprobar);
  window.addEventListener("pageshow",e=>{if(e.persisted)comprobar()});
  window.__saraVersion={comprobar,build:()=>BUILD_INSTALLED};
})();
