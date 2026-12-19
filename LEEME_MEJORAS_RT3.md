# SARA RT2 — mejoras (build 20261219-rt2)

## Orden de puesta en marcha
1. **Reglas de Firestore** (nueva colección `sara_acuses`): `firebase deploy --only firestore:rules`
2. **Servidor**: reemplazar `servidor/` (ver su LEEME) y reiniciar scraper y alertas (`iniciar.sh`).
3. **Web, pruebas** (GitHub Pages): subir este contenido, abrir la página DOS veces (la 1.ª instala el
   service worker; desde la 2.ª toda carga es fresca) y recorrer la lista de comprobación.
4. **Web, producción** (antasecurity.com): subir y aplicar las cabeceras de `despliegue/CACHE_Y_CABECERAS.md`.
5. En cada cambio futuro de código: `./bump-build.sh` antes de publicar.

## Qué cambia
- **Nunca estado viejo**: al volver a la app tras >15 s, la alerta anterior deja de pintarse como vigente hasta
  que el servidor confirme; si tarda >10 s reaparece marcada «sin confirmar · dato de hace N min». Un watchdog
  reconecta si el servidor no da señal (75 s en automático, 150 s en manual). Firestore pasa a long-polling
  automático en redes con proxy/firewall.
- **Carga siempre fresca**: el service worker pide HTML/JS/CSS/JSON con `cache:"reload"`; `version-check` revisa al
  abrir, cada 60 s, al volver, al recuperar red y al recibir push. Sin red: pantalla «Sin conexión», nunca copia vieja.
- **Tiempos sincronizados**: cuentas regresivas y frescura del latido usan un reloj corregido con el servidor
  (cabecera HTTP `Date`), no el reloj del dispositivo. El estado muestra «Tiempo real · verificado hace N s».
- **Alerta insistente**: amarilla/naranja/roja → sonido prolongado (30/60/90 s), vibración repetida, título
  parpadeante, pantalla encendida e insignia en el ícono hasta que el usuario toca la pantalla. Push con
  vigencia de 15 min, vibración larga, re-aviso por evento y botón «Ver alerta». El servidor reenvía recordatorios
  (roja cada 45 s hasta 20 veces, naranja 60 s ×10, amarilla 90 s ×4) a los dispositivos que no confirmaron.

## Lista de comprobación
- [ ] `SARA_REALTIME.diagnostico()` en consola → `cfgOK`, `estadoOK`, `latidoOK` en true y `relojDesfaseMs` razonable.
- [ ] Poner el móvil en segundo plano >15 s y volver: nunca debe verse la alerta anterior como vigente.
- [ ] Provocar una alerta de prueba (`node monitor12.js --simular`): llega push con el teléfono bloqueado y, si no se
      toca, se repite; al tocar la notificación deja de repetirse (documento en `sara_acuses`).
- [ ] DevTools → Network: `index.html`, `js/*.js`, `version.json` «from network».

## Límites que ninguna web puede saltar
Modo silencio / No molestar del teléfono, y en iPhone el push solo funciona con la app instalada en pantalla de
inicio (sin vibración ni sonido personalizables). Para algo realmente imposible de ignorar, añade un canal de
respaldo (llamada/SMS) o una app nativa con alertas críticas.

---
# RT3 — «Conectando…» cuando el scraper no funciona (build 20261219-rt3)

La web ya no puede mostrar «tiempo real» ni «sin alertas» si la fuente (scraper) está caída:

| Situación | Quién avisa a Firebase | Qué ve el usuario |
|---|---|---|
| Scraper se cierra (Ctrl+C, `kill`, cierre de terminal, reinicio del servidor) | El propio scraper, antes de salir: `estado:"detenido"`, `ok:false` | «Conectando…» al instante |
| Scraper arranca | Escribe `estado:"iniciando"`, `ok:false` hasta la 1.ª lectura válida | «Conectando…» |
| Keraunos no responde / página sin tarjetas / error al publicar / ciclo colgado | El scraper: `estado:"error"`, `ok:false` | «Conectando…» |
| Scraper muere sin poder avisar (kill -9, corte de luz, bloqueo, sin red) | El **worker de alertas** (proceso independiente): tras 60 s sin latido escribe `estado:"caido"`, `ok:false` | «Conectando…» |
| Mueren scraper **y** worker | Nadie; la propia web lo detecta | «Conectando…» a los 75 s sin latido (antes 180 s) |

- Una alerta ya conocida **no se oculta**: se mantiene en el mapa marcada «sin confirmar · Conectando con la fuente».
- Mientras no haya confirmación, la pantalla nunca pasa a verde / «libre de alertas».
- Al volver el scraper (`estado:"activo"`, `ok:true`) la web se confirma sola y borra la marca de caída.
- El umbral se adapta: `max(75 s, 2 × INTERVALO + 15 s)` (el scraper publica su `intervaloMs`).
- Tras un fallo, el scraper reintenta al ritmo normal (antes esperaba el doble) y el máximo de espera es 60 s.
- `iniciar.sh` también cierra limpio si se cierra la terminal (SIGHUP).

**Despliegue**: reemplazar `servidor/` y reiniciar ambos servicios (el aviso de caída necesita el worker nuevo corriendo),
subir la web y listo. No hay reglas nuevas de Firestore en esta versión.

**Prueba rápida**: con la web abierta, detén el scraper con Ctrl+C → debe pasar a «Conectando…» en 1-2 s. Vuelve a lanzarlo →
«Tiempo real · verificado hace N s». Para la muerte sin aviso: `kill -9 <pid del scraper>` → «Conectando…» en ~60 s (worker) o 75 s (sin worker).


## Corrección rt4
El reloj sincronizado sumaba la cabecera `Age` de la caché de GitHub Pages (hasta 600 s) y adelantaba la hora corregida; la web veía el latido del scraper como viejo y se quedaba en «Conectando…». Corregido en `js/reloj-servidor.js`.
