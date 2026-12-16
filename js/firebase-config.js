// js/firebase-config.js
// ============================================================
// SOLO configuración. NO inicializa Firebase.
// ============================================================

export const firebaseConfig = {
    apiKey: "AIzaSyDc5EUjoE5HjkVWnTGJwWSDraszijxBz1E",
    authDomain: "antitomessage.firebaseapp.com",
    projectId: "antitomessage",
    storageBucket: "antitomessage.firebasestorage.app",
    messagingSenderId: "301615802026",
    appId: "1:301615802026:web:d1a6cec0c1e21a71ad92d3",
    measurementId: "G-2NWGFM3L53"
};

export const vapidKey = "BKVA6-Y4MxdANMJqII2QcWJCfTdDBwatRP49G7gpiFW1MvccWah-Vrp-dKa6rcz18E84Kjo8F71kNviq48Hkn70";

export const ADMIN_EMAIL = "coderjava.01@gmail.com";


// Nombres compartidos por el Centro de Control y las reglas Firestore.
export const COLECCIONES = Object.freeze({
    USUARIOS: "usuarios",
    PANIC_ALERTS: "panic_alerts"
});
