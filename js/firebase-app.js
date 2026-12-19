// js/firebase-app.js
// ============================================================
// ÚNICA fuente de inicialización de Firebase.
// App, Auth y Firestore salen de aquí y se reutilizan en todo
// el proyecto. Nadie más debe llamar a initializeApp,
// getAuth, getFirestore ni initializeFirestore.
// ============================================================

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-app.js";
import {
    initializeFirestore,
    memoryLocalCache,
    getFirestore
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";
import {
    getAuth,
    setPersistence,
    browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/12.17.0/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js?v=20261219-rt4";

let appInstance = null;
let firestoreInstance = null;
let authInstance = null;

export function obtenerApp() {
    if (appInstance) return appInstance;
    appInstance = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    return appInstance;
}

/**
 * Firestore con caché volátil; la pantalla requiere confirmación del servidor.
 * Se inicializa UNA sola vez. Después se reutiliza.
 */
export function obtenerFirestore() {
    if (firestoreInstance) return firestoreInstance;
    const app = obtenerApp();
    try {
        firestoreInstance = initializeFirestore(app, {
            localCache: memoryLocalCache(),
            // Redes con proxy/firewall bloquean el streaming: se cae a long-polling solo si hace falta.
            experimentalAutoDetectLongPolling: true
        });
    } catch (e) {
        // Si por algún motivo ya fue inicializado por otra vía, reutilizamos
        firestoreInstance = getFirestore(app);
    }
    return firestoreInstance;
}

/**
 * Auth de Firebase, con persistencia local para que la sesión
 * sobreviva al cerrar el navegador.
 */
export function obtenerAuth() {
    if (authInstance) return authInstance;
    const app = obtenerApp();
    authInstance = getAuth(app);
    setPersistence(authInstance, browserLocalPersistence).catch(() => {});
    return authInstance;
}

// Compatibilidad: exportar también como propiedades para módulos que
// hacían `import { auth, db } from "./firebase-config.js?v=20261219-rt4"`.
export const app  = obtenerApp();
export const db   = obtenerFirestore();
export const auth = obtenerAuth();
