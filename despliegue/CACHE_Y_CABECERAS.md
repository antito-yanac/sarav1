# Que ningún navegador cargue una versión vieja

## Capas de protección (de más a menos fuerte)
1. **Service worker** (`firebase-messaging-sw.js`): pide páginas, JS, CSS y JSON propios a la red con
   `cache: "reload"`. Funciona en GitHub Pages (donde NO se pueden cambiar cabeceras) y en antasecurity.com.
   Si no hay red muestra «Sin conexión»; nunca una copia vieja.
2. **`version-check.js`**: compara `version.json` (siempre `no-store`) con el build instalado al abrir,
   cada 60 s, al volver a la pestaña, al recuperar red y al recibir un push. Si difiere, recarga con URL nueva.
3. **Cabeceras HTTP del hosting** (abajo): cubren la primera visita, antes de que exista el service worker.
4. **Firestore** usa `memoryLocalCache` y la pantalla solo se da por confirmada con datos del servidor.

> Después de CADA cambio de código ejecuta `./bump-build.sh` (cambia el build en HTML, JS, SW y version.json).
> Sin eso, las capas 1-3 no saben que hay algo nuevo.

## Cabeceras recomendadas para antasecurity.com (elige tu servidor)
Regla: todo lo propio (html, js, css, json, webmanifest, sw) con `no-cache, no-store`; solo `/libs/` y
las imágenes pueden cachearse (las librerías llevan la versión en la URL).

### Apache (.htaccess)
```apache
<IfModule mod_headers.c>
  <FilesMatch "\.(html|js|mjs|css|json|webmanifest)$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
    Header set Pragma "no-cache"
    Header set Expires "0"
  </FilesMatch>
  <If "%{REQUEST_URI} == '/' || %{REQUEST_URI} =~ m#/$#">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
  </If>
  <LocationMatch "/libs/">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </LocationMatch>
</IfModule>
```

### Nginx
```nginx
location ~* \.(html|js|mjs|css|json|webmanifest)$ {
  add_header Cache-Control "no-cache, no-store, must-revalidate" always;
  add_header Pragma "no-cache" always;
  expires -1;
}
location = / { add_header Cache-Control "no-cache, no-store, must-revalidate" always; }
location /libs/ { add_header Cache-Control "public, max-age=31536000, immutable" always; }
```

### Netlify / Cloudflare Pages (`_headers`)
```
/*
  Cache-Control: no-cache, no-store, must-revalidate
/libs/*
  Cache-Control: public, max-age=31536000, immutable
```

### Firebase Hosting (`firebase.json`)
```json
{ "hosting": { "public": ".", "headers": [
  { "source": "**/*.@(html|js|mjs|css|json|webmanifest)", "headers": [{ "key": "Cache-Control", "value": "no-cache, no-store, must-revalidate" }] },
  { "source": "/libs/**", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] }
] } }
```

### Si hay Cloudflare (u otro CDN) delante
Desactiva «Cache Everything» para html/js/json, o crea una regla *Bypass cache* para esas rutas.
Un CDN que cachee `version.json` o el HTML anula la detección de versión.

## Cómo comprobarlo
- DevTools → Network → recarga normal: `index.html`, `js/*.js` y `version.json` deben salir con
  «from network» (no «from disk cache»), y la respuesta con `Cache-Control: no-cache...`.
- Consola: `window.__saraReloj.desfaseMs()` (desfase del reloj del dispositivo frente al servidor) y
  `SARA_REALTIME.diagnostico()` (estado de la conexión en tiempo real).
- GitHub Pages (pruebas): sus cabeceras son fijas (`max-age=600`); la protección real allí es el service worker.
  Abre la página dos veces: la primera instala el worker, desde la segunda toda carga es fresca.
