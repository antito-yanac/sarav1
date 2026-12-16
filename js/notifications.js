// js/notifications.js
//
// Sistema de notificaciones: popups/toasts visuales, sonido, y
// habilitación silenciosa de Firebase Cloud Messaging (para
// notificaciones nativas en segundo plano).
//
// v3: Avisa al usuario si las notificaciones están bloqueadas (denied).

import {
    getMessaging,
    getToken, onMessage, isSupported
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-messaging.js";

import { obtenerApp, obtenerFirestore } from "./firebase-app.js?v=20261216-rt1b";
import { vapidKey } from "./firebase-config.js?v=20261216-rt1b";
import { asegurarSesionAnonima } from "./auth-anonima.js?v=20261216-rt1b";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";

let messaging = null;
let currentToken = null;
let audioCtx = null;
let audioDesbloqueado = false;

// Desbloqueo de audio
function desbloquearAudioContext() {
    if (audioDesbloqueado) return;
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && !audioCtx) {
            audioCtx = new AC();
        }
        if (audioCtx && audioCtx.state === "suspended") {
            audioCtx.resume();
        }
        audioDesbloqueado = true;
    } catch (e) { }
}

["click", "keydown", "touchstart"].forEach((evento) => {
    document.addEventListener(evento, desbloquearAudioContext, { once: true, passive: true });
});

// Reproducir sonido
export function reproducirSonido() {
    try {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) audioCtx = new AC();
        }

        if (audioCtx) {
            if (audioCtx.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }

            const ahora = audioCtx.currentTime;
            const osc1 = audioCtx.createOscillator();
            const gain1 = audioCtx.createGain();
            osc1.type = "sine";
            osc1.frequency.value = 880;
            gain1.gain.setValueAtTime(0, ahora);
            gain1.gain.linearRampToValueAtTime(0.3, ahora + 0.01);
            gain1.gain.linearRampToValueAtTime(0, ahora + 0.22);
            osc1.connect(gain1);
            gain1.connect(audioCtx.destination);
            osc1.start(ahora);
            osc1.stop(ahora + 0.25);

            const osc2 = audioCtx.createOscillator();
            const gain2 = audioCtx.createGain();
            osc2.type = "sine";
            osc2.frequency.value = 1175;
            gain2.gain.setValueAtTime(0, ahora + 0.27);
            gain2.gain.linearRampToValueAtTime(0.3, ahora + 0.28);
            gain2.gain.linearRampToValueAtTime(0, ahora + 0.55);
            osc2.connect(gain2);
            gain2.connect(audioCtx.destination);
            osc2.start(ahora + 0.27);
            osc2.stop(ahora + 0.6);
        }

        try {
            const audio = new Audio("./sounds/notificacion.wav");
            audio.volume = 0.4;
            audio.play().catch(() => {});
        } catch (e) { }
    } catch (e) { }
}

let intervalSonidoAlerta = null, timeoutSonido=null;

export function reproducirSonidoAlerta(duracionSeg = 30) {
    detenerSonidoAlerta();
    reproducirSonido();
    intervalSonidoAlerta = setInterval(() => {
        reproducirSonido();
    }, 2000);
    timeoutSonido = setTimeout(() => {
        detenerSonidoAlerta();
    }, duracionSeg * 1000);
}

export function detenerSonidoAlerta() {
    clearTimeout(timeoutSonido); timeoutSonido=null;
    if (intervalSonidoAlerta) {
        clearInterval(intervalSonidoAlerta);
        intervalSonidoAlerta = null;
    }
}

export function mostrarToast(titulo, mensaje, tipo = "info", conSonido = false, persistente = false) {
    if (conSonido) reproducirSonido();

    let contenedor = document.getElementById("toast-container");
    if (!contenedor) {
        contenedor = document.createElement("div");
        contenedor.id = "toast-container";
        document.body.appendChild(contenedor);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${tipo}`;

    const iconos = {
        info: "ℹ️",
        exito: "✅",
        alerta: "🔔"
    };

    toast.innerHTML = `
        <div class="toast-icono">${iconos[tipo] || "ℹ️"}</div>
        <div class="toast-cuerpo">
            <div class="toast-titulo"></div>
            <div class="toast-mensaje"></div>
        </div>
        <div class="toast-cerrar">&times;</div>
    `;

    toast.querySelector(".toast-titulo").textContent=titulo;
    toast.querySelector(".toast-mensaje").textContent=mensaje;
    contenedor.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("toast-visible"));

    toast.querySelector(".toast-cerrar").addEventListener("click", () => {
        cerrarToast(toast);
    });

    if(!persistente){const timeoutId = setTimeout(() => cerrarToast(toast), 5000);toast.dataset.timeout=timeoutId;}
}

function cerrarToast(toast) {
    if (!toast || !toast.parentNode) return;
    clearTimeout(Number(toast.dataset.timeout));
    toast.classList.remove("toast-visible");
    toast.classList.add("toast-saliendo");
    setTimeout(() => toast.remove(), 300);
}


let registro=null, pushPromise=null, onMessageStop=null;
const vistos=new Set();
export function notificarCambioVisible(id,evento){
    if(document.visibilityState!=="visible"||vistos.has(id))return;
    vistos.add(id); if(vistos.size>500) vistos.delete(vistos.values().next().value);
    mostrarToast(evento.titulo,evento.cuerpo,"alerta",false,true);
    reproducirSonidoAlerta(12);
    // Limitar acumulación de toasts: las alertas vigentes siguen en mapa y banner.
    const todos=document.querySelectorAll("#toast-container .toast"); 
    if(todos.length>8)todos[0].remove();
}
async function registrarServiceWorker(){
    if(!("serviceWorker" in navigator))throw Error("Service Worker no disponible");
    const reg=await navigator.serviceWorker.register("./firebase-messaging-sw.js",{scope:"./",updateViaCache:"none"});
    if(reg.active)return reg;
    await new Promise((resolve,reject)=>{
        const w=reg.installing||reg.waiting;
        if(!w){reject(Error("Worker sin instalación"));return;}
        const timer=setTimeout(()=>reject(Error("Activación del worker agotada")),12000);
        const revisar=()=>{if(w.state==="activated"){clearTimeout(timer);resolve()}else if(w.state==="redundant"){clearTimeout(timer);reject(Error("Worker redundante"))}};
        w.addEventListener("statechange",revisar);revisar();
    });
    return reg;
}
async function activarPush(){
    if(!await isSupported())throw Error("Push no disponible. En iOS, abra SARA desde la pantalla de inicio.");
    if(Notification.permission!=="granted")throw Error("Autorice notificaciones");
    registro=await registrarServiceWorker();
    const usuario=await asegurarSesionAnonima();
    messaging=getMessaging(obtenerApp());
    currentToken=await getToken(messaging,{vapidKey,serviceWorkerRegistration:registro});
    if(!currentToken)throw Error("No se obtuvo token");
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(currentToken)))).map(n=>n.toString(16).padStart(2,"0")).join("");
    await setDoc(doc(obtenerFirestore(),"sara_suscriptores",usuario.uid+"_"+hash),{
        uid:usuario.uid,token:currentToken,actualizado:serverTimestamp()
    });
    if(!onMessageStop)onMessageStop=onMessage(messaging,async ({data})=>{
        if(!data?.eventId)return;
        // FCM no es fuente de estado: solicita resincronización sin aplicar el payload.
        window.dispatchEvent(new Event("sara-push"));
        const actual=window.SARA_REALTIME?.diagnostico();
        if(actual?.cfgOK&&(actual.modo!==data.modo||actual.epoch!==data.epoch))return;
        if(data.nivel==="mensaje")notificarCambioVisible(data.eventId,{titulo:data.titulo,cuerpo:data.cuerpo});
        await registro.showNotification(data.titulo||"SARA",{body:data.cuerpo||"",tag:"sara-"+data.eventId,
            timestamp:Number(data.fecha)||Date.now(),requireInteraction:true,renotify:false,icon:"./web-app-manifest-192x192.png",data:{ruta:data.ruta||"index.html"}});
    });
    return currentToken;
}
function registrarPush(){
    if(!pushPromise)pushPromise=activarPush().catch(err=>{pushPromise=null;throw err});
    return pushPromise;
}
export async function inicializarFirebase(){
    // Los paneles emisores no necesitan solicitar permisos para publicar.
    if(document.documentElement.hasAttribute("data-sara-panel-emisor") || /admin/i.test(location.pathname))return null;
    let btn=document.getElementById("sara-push-button");
    // La interfaz de activación desaparece cuando el navegador concede avisos.
    // El registro de FCM y el desbloqueo de audio existente no se modifican.
    const permisoConcedido=()=> "Notification" in window && Notification.permission==="granted";
    if(!btn){
        btn=document.createElement("button");btn.id="sara-push-button";btn.type="button";
        btn.textContent="🔔";btn.title="Activar sonido";
        btn.setAttribute("aria-label","Activar sonido");
        btn.hidden=permisoConcedido();
        document.body.append(btn);
        btn.addEventListener("click",async()=>{
            desbloquearAudioContext();reproducirSonido();
            if(!("Notification" in window)){
                mostrarToast("Avisos no disponibles","Comprueba los permisos del navegador.","alerta");
                return;
            }
            try{
                // Solicitar inmediatamente en el gesto del usuario (iOS/Android).
                const permiso=Notification.permission==="default"?await Notification.requestPermission():Notification.permission;
                if(permiso!=="granted"){
                    mostrarToast("Activar avisos","Permite las notificaciones en los ajustes del navegador.","alerta");
                    return;
                }
                btn.hidden=true;
                await registrarPush();
            }catch(e){
                btn.hidden=permisoConcedido();
                console.warn("Push:",e);
                mostrarToast("Avisos no disponibles","Inténtalo nuevamente más tarde.","alerta");
            }
        });
    }
    if(permisoConcedido()){
        btn.hidden=true;
        try{await registrarPush();}
        catch(e){console.warn("Push:",e);}
    }
    return currentToken;
}
export function obtenerToken(){return currentToken;}
