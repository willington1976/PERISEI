# Revisión de código de PERISEI — 2026-12-01

Rama `revision-codigo`, sobre `main` (a48186d + PWA). Alcance: `index.html` completo; `auth.js`, `picker.js`, `sw.js`, `api/overpass.js` y la
primera parte de `api/correo.js` solo en lectura para entender los flujos. **No se cambió código de la aplicación**: el resultado es este
informe y las pruebas nuevas de `tests/unit/`.

Convención de la columna *Comprobado*:
- **Prueba en repo**: prueba en node en `tests/unit/` (las marcadas `todo` describen el comportamiento correcto y hoy fallan a propósito).
- **Navegador**: se comprobó en Chrome headless con datos simulados (Firestore simulado, OSM guardado). Esos scripts viven fuera del repo (no están en `tests/`).
- **Solo lectura**: se dedujo del código, sin ejecutarlo. Puede estar equivocado.

## Resumen

| Severidad | Hallazgos |
|---|---|
| Alta | 0 |
| Media | 7 (H-01 a H-07); **corregidos: H-01 a H-07 (H-04 parcial); H-11 (SRI; CSP no puesta) y H-12 corregidos** |
| Baja | 7 (H-08 a H-14) |

No se encontró inyección de HTML/JS (datos de OSM, Firestore, administración y campo del usuario hacia `innerHTML`/popups): ver «Sin hallazgo».
Las funciones de coordenadas, cuadrícula, UTM, rumbos y variación magnética dieron los resultados esperados contra referencias independientes.

## Hallazgos

### Media

**H-01 · «Elevación» del panel es la del modelo digital (DEM), no la del AIP, y difiere hasta 23 m** — `index.html:1075` (valor de `sampleDEM`, `:1095`)
**Estado: CORREGIDO** (2026-12-01, rama `ejes-desde-umbral`): el panel rotula «Elevación del terreno (DEM)» y, debajo, «Elevación del aeródromo (AIP)» con `elev_m` (o `elev_ft`×0,3048) del JSON; sin dato del AIP no se muestra la fila. «Ubicar» y el popup del mapa también dicen «del terreno (DEM)». Pruebas: `ejes-umbral.test.mjs`.
El panel muestra «Elevación 311 m» sin fuente para el ARP. La elevación del AIP está en `data/aerodromes.json` (`elev_m`) pero no se muestra. Con el DEM de 30 m
(superficie, incluye copas y construcciones) contra el AIP, en los 46 ARP: mediana 3,9 m, p90 13,3 m, **máximo 23,1 m** (SKPS −23,1; SKCC −22,7; SKRG −21,8; SKTM −17,8);
16 aeródromos difieren más de 5 m y 7 más de 10 m. El pie del panel avisa de la resolución del DEM, pero un bombero lee «Elevación» como la del aeródromo.
Comprobado: **Navegador** (46 aeródromos, `sampleDEM` real contra el AIP). Propuesta: mostrar la elevación del AIP con su fuente y la del DEM como «terreno (DEM)».

**H-02 · La elevación de un aeródromo puede quedar escrita sobre el siguiente** — `index.html:1095`
**Estado: CORREGIDO** (2026-12-01, rama `corrige-carga-red`): `loadAirport` guarda el aeródromo que pidió el DEM (`const mio = cur`) y descarta el resultado si ya se cargó otro (`cur === mio`). Pruebas: `carga.test.mjs` (4) y Chrome con demora simulada.
`sampleDEM(cur.lat, cur.lon).then(s => { if (s && cur) { cur.elev = s.elev; renderInfo(); } })` usa el `cur` *actual* al resolverse, no el del aeródromo que lo pidió. Si la
respuesta del DEM de A llega después de cargar B (el DEM no tiene tiempo límite, ver H-04, y los datos OSM en caché cargan al instante), B muestra la elevación de A.
Con `renderLoc` ya se evita (`if (loc !== mine) return`, `:1577`); aquí falta la misma guarda.
Comprobado: **Navegador**, con una demora simulada de 4 s en `sampleDEM` de SKMD: tras cargar SKBO, el panel de SKBO pasó de 222 m a **1111 m** (la de SKMD). No se reprodujo con red real.

**H-03 · Los ejes prolongados y sus marcas de km parten del extremo físico de la pista, no del umbral** — `index.html:1029-1033`
**Estado: CORREGIDO** (2026-12-01, rama `ejes-desde-umbral`): `rwOrigins(rw)` toma el umbral del AIP (`rw.thr`) como origen de ejes y marcas; sin `thr` (pista de OSM) o sin desplazado el resultado es idéntico. SKSA y SKUI: las marcas de la cabecera desplazada quedan 400 m más adentro (medido en Chrome). El panel dice «Marcas de km de los ejes: desde el umbral (AIP)». KML de CORREDOR y radiales de «Ubicar» sin tocar. Pruebas: `ejes-umbral.test.mjs`.
`rebuildGeometry` usa `rw.a`/`rw.b` (extremo físico si hay umbral desplazado). En SKSA (cab. 16) y SKUI (cab. 31) la diferencia con el umbral es de 400 m; «Ubicar» y las
sendas de Google Earth sí miden desde el umbral. Dos capas del mismo mapa usan orígenes distintos. Puede ser intencional (distancia desde el fin del pavimento), pero no está dicho en ningún sitio.
Comprobado: **Prueba en repo** (`datos.test.mjs`: `a` y `thr` difieren 400 m en SKSA y SKUI) + **solo lectura** del dibujo.

**H-04 · Un fallo pasajero de red al pedir una tesela de elevación queda guardado hasta recargar; y el DEM no tiene tiempo límite** — `index.html:469-481`, `:1588`
**Estado: CORREGIDO en lo del fallo guardado** (2026-12-01, rama `corrige-carga-red`): `loadTile` y `elevAt` ya no guardan un resultado vacío; el siguiente intento vuelve a pedir la tesela (los éxitos y las peticiones simultáneas siguen compartiéndose y el tope de 240 se mantiene). **Segunda mitad CORREGIDA** (2026-12-01, rama `tiempo-limite-carga`): el `fetch` de teselas lleva `AbortController` de 20 s (`fetchLeer`, que cubre también la lectura del cuerpo); al vencer es un fallo pasajero (`null`, no se guarda, el siguiente intento vuelve a pedir). Medido en Chrome con la red retenida: `main` sigue pendiente a los 27 s, la rama devuelve `null` a los 20 s y reintenta bien. Pruebas: `tiempo-limite.test.mjs`. Pruebas: `carga.test.mjs` (6).
`loadTile` guarda en `tileCache` la promesa aunque resuelva `null` (error de red o respuesta no OK). Con una caída momentánea, esa tesela queda vacía: pendiente en blanco,
«Elevación: …»/sin datos y sendas sin terreno hasta recargar la página. Lo mismo ocurre en `corrDem` (`:1588`). Además el `fetch` no tiene `AbortController`: una conexión colgada deja `sampleDEM` pendiente indefinidamente (agrava H-02).
Comprobado: **Navegador** (primera llamada con fallo → `null`; la segunda sigue en `null` con la tesela respondiendo 200).

**H-05 · La variación magnética depende del reloj del equipo sin ningún límite** — `index.html:851-856`
**Estado: CORREGIDO** (2026-12-01, rama `corrige-entradas-reloj`): `aipVar` limita el año del reloj a [año de publicación del AIP, publicación + 3] (el año sale del ciclo del JSON con `anioCiclo`; si no hay fecha, del año de AD 2.2). Fuera de rango usa el extremo y el panel añade « · fecha del equipo fuera de rango». Con el reloj correcto el resultado es idéntico (45 aeródromos comparados con la fórmula anterior). Con reloj 1970 SKYP muestra 10,2° (antes 0,8°) y con 2035, 10,7° (antes 11,7°). Pruebas: `entradas-reloj.test.mjs` y la antigua `todo` de `datos.test.mjs`, ya normal.
`aipVar` extrapola `grados + (añoActual − añoDelDato) × cambio/60`. Con el reloj mal puesto (batería agotada, fecha de fábrica) el error llega a 9,4° en SKYP con el año 1970 (0,8° contra 10,2°)
y a +2,3° con 2040 (12,5° contra 10,2°). Es la cifra con la que se calculan los radiales magnéticos de «Ubicar».
Comprobado: **Prueba en repo** (`datos.test.mjs` H-05, `todo`). Propuesta: acotar el año a [año del dato, año del dato + 5] o avisar si el reloj parece inválido.

**H-06 · Un fallo pasajero al leer `data/aerodromes.json` se guarda para siempre** — `index.html:836`
**Estado: CORREGIDO** (2026-12-01, rama `corrige-carga-red`): `loadAIP` guarda el éxito y descarta un fallo (red, HTTP no OK o JSON dañado) para que la siguiente petición reintente. `picker.js` tenía el mismo patrón: **CORREGIDO** (2026-12-01, rama `tiempo-limite-carga`: tiempo límite de 20 s y el fallo no se guarda; `data/aerodromes.json` en `loadAIP` también con 20 s). Pruebas: `tiempo-limite.test.mjs` (13; fallaban 9 antes del arreglo). Pruebas: `carga.test.mjs` (4) y la prueba H-06 de `datos.test.mjs`, que dejó de ser `todo`.
`loadAIP` cachea la promesa que resuelve `null` si `fetch` falla. Hasta recargar, todos los aeródromos salvo SKYP responden «no está en OpenStreetMap» y se pierden pista, umbrales, variación y elevación del AIP. (`picker.js:15` tiene el mismo patrón.)
Comprobado: **Prueba en repo** (`datos.test.mjs` H-06, `todo`).

**H-07 · «lat, lon» sin validar rango deja la aplicación en un estado inválido** — `index.html:865-866`, `:1091-1092`
**Estado: CORREGIDO** (2026-12-01, rama `corrige-entradas-reloj`): `resolveAirport` rechaza «lat, lon» con |lat| > 90 o |lon| > 180 con un aviso claro (y la sugerencia de invertir si procede) antes de tocar `cur`; `loadAirport` no repinta el panel con ese error. «Ubicar» ya rechazaba esos valores y conserva la regla de lat/lon invertidas. No se tocó el aviso de código OACI mal escrito, que sigue repintando el panel con «Sin datos OSM:». Pruebas: `entradas-reloj.test.mjs` y la antigua `todo` de `datos.test.mjs`, ya normal.
`resolveAirport` acepta cualquier número. «999, 999» o «91, 10» pasan a `cur` y fallan después en `map.jumpTo` con el mensaje técnico en inglés «Invalid LngLat latitude value…»;
`cur` queda con latitud 999 (las capas del aeródromo anterior se quedan sin refrescar). «10, 200» se acepta como «Listo» (MapLibre envuelve la longitud).
Comprobado: **Navegador** (los tres casos) y **Prueba en repo** (`datos.test.mjs` H-07, `todo`).

**H-11 · Se carga MapLibre desde unpkg sin `integrity` ni política CSP** — `index.html:391`, `vercel.json`
**Estado: CORREGIDO en lo del SRI; CSP NO puesta a propósito** (2026-12-01, rama `seguridad-externa`): `maplibre-gl.js` y `maplibre-gl.css` 5.24.1 llevan `integrity="sha384-…"` (hash calculado sobre los archivos exactos de unpkg: js 1 058 059 bytes, css 70 024) y `crossorigin="anonymous"`. El SDK de Firebase (gstatic, import dinámico en `auth.js`) sigue sin SRI: un `import()` no admite el atributo. Con `crossorigin` el SW pasa a guardar MapLibre en caché (antes la respuesta opaca no se guardaba, `res.ok` es falso). CSP no añadida: la app es un solo HTML con ~900 líneas de JS y CSS en línea, así que una CSP útil exigiría quitar `'unsafe-inline'` (nonces/hashes y un paso de build, o reescribir), y una CSP a medias podría romper login, mapa o DEM sin avisar. Recomendación: publicarla primero como `Content-Security-Policy-Report-Only` con `default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: blob: https://tile.openstreetmap.org https://server.arcgisonline.com; connect-src 'self' https://overpass.osm.lat https://overpass-api.de https://overpass.private.coffee https://s3.amazonaws.com https://unpkg.com https://*.googleapis.com https://*.firebaseio.com https://studio-4995135505-1bdf2.firebaseapp.com; worker-src blob:; child-src blob:; frame-src https://studio-4995135505-1bdf2.firebaseapp.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`, revisar los informes en un uso real y solo entonces pasarla a bloqueante (la lista de hosts sale de leer el código, no de una prueba en navegador).
Un compromiso de unpkg o del paquete ejecutaría código en la sesión de un usuario @aerocivil.gov.co con acceso a Firebase. La versión está fijada (5.24.1) pero no hay `integrity=` ni cabecera `Content-Security-Policy`.
(El SDK de Firebase se carga desde gstatic con versión fija, también sin SRI.) Comprobado: **Solo lectura** (no hay `integrity` ni CSP en el repo; no se revisaron las cabeceras en producción).

**H-12 · `api/overpass.js` es un proxy abierto** — `api/overpass.js:13-16`
**Estado: CORREGIDO** (2026-12-01, rama `seguridad-externa`): el proxy exige `Authorization: Bearer <ID token>` de Firebase, verificado con `firebase-admin` (misma variable `FIREBASE_SERVICE_ACCOUNT` que `api/correo.js`), con `email_verified` y correo `@aerocivil.gov.co` exacto; solo acepta `[out:json]` con `timeout` ≤ 180 y ≤ 8 000 caracteres (la app manda ≤ 520); el destino es la lista fija de tres espejos (el cuerpo no puede elegir otro). Códigos: 401 sin token o token inválido, 403 cuenta no autorizada, 413 consulta grande, 400 consulta no válida, 405, 500 si falta la variable (no queda abierto). Cliente: `index.html` añade el token solo al llamar al proxy; `auth.js` expone `PERISEI_FS.token()` (una línea). Sin sesión (Firebase sin configurar) el proxy responde 401 y la app sigue con los demás espejos. Límite que sigue: no hay límite de frecuencia por usuario (una cuenta verificada puede insistir). Pruebas: `proxy-overpass.test.mjs` (20).
Cualquier POST anónimo con hasta 20 000 caracteres se reenvía a Overpass con el User-Agent de PERISEI: sin sesión, sin comprobar `Origin`, sin límite de frecuencia. Puede usarse para abusar de los espejos públicos a nombre del proyecto (y agotar la cuota de funciones).
Comprobado: **Solo lectura** (fuera del alcance pedido; se leyó para entender el flujo del respaldo).

### Baja

**H-08 · Las distancias de la app usan una esfera; el error llega al 0,56 % en Colombia** — `index.html:422-438` (`ER = 6371008.8`)
Frente a WGS-84, la distancia mostrada difiere hasta 0,56 % (≈ 28 m en 5 km, ≈ 140 m en 25 km), sobre todo en trayectos norte-sur cerca del ecuador. Los rumbos difieren hasta 0,24° (medido antes con el extractor).
Comprobado: **Prueba en repo** (`datos.test.mjs`, fija la cota entre 0,4 % y 0,6 %).

**H-09 · El service worker guarda en caché el enlace de confirmación con su código** — `sw.js:47-50`
Cualquier respuesta OK del mismo origen se guarda con su URL completa, incluida `confirmar.html?t=…&k=…oobCode=…` (enlace de un solo uso, de vida corta). Queda en Cache Storage del navegador hasta que se borre.
Comprobado: **Navegador** (la URL con `oobCode` aparece en las cachés). Propuesta: no cachear las peticiones con query `k=` o solo cachear los archivos conocidos.

**H-10 · Cachés sin límite** — `index.html:1588` (`corrDem`), `:888`/`:902` (`idb.set`), `sw.js:41,49`
`corrDem` crece sin tope (6 teselas tras 6 consultas; cada una ≈ 280 KB en memoria). Los registros de OSM en IndexedDB (SKMD ≈ 8 000 vías) y las teselas del DEM en la caché del service worker nunca se expulsan.
Con uso prolongado puede agotarse la cuota y el navegador borra todo, también lo guardado «sin conexión». Comprobado: **Navegador** (`corrDem`) y **Solo lectura** (IndexedDB y caché).

**H-13 · Cambiar «Mi estación» mientras se carga otro aeródromo no hace nada** — `index.html:1083`, `:1342`
`loadAirport` sale sin avisar si `loading`; al elegir la estación base durante una carga, el cuadro de código cambia pero el mapa sigue en el aeródromo anterior. Comprobado: **Solo lectura**.

**H-14 · Mensajes poco claros del parser en casos raros** — `index.html:1367-1372`
«1,2,3» responde «No entiendo «.»»; «5319.1N 07223.0W» se lee como 53°19,1′ (la latitud compacta de 4 dígitos exige el cero inicial: «0519.1»); sin hemisferio ni signo, «72.38 5.31» se lee como latitud 72,38°N sin avisar de la inversión (la nota «a más de 200 km» sí aparece si el aeródromo está cargado).
Comprobado: **Prueba en repo** (se documenta el comportamiento actual; no son errores de cálculo).

## Sin hallazgo (comprobado)

- **Inyección hacia el DOM — sin hallazgos.** Se probó en Chrome con más de una docena de cargas hostiles (`<img onerror>`, `"><svg onload>`, `<script>`): nombre y operador de OSM en pines, cartel al pasar el cursor, «Servicios más cercanos» y rótulos de poblados; `ref` de pista de OSM
  en «Ubicar»; nombre, nota y tipo de un punto de la estación (popup y formulario «Editar»); nombre, correo y estación de usuarios y editores en el panel de administración; texto escrito en «Ubicar». Todo se mostró como texto; no se ejecutó nada ni apareció ningún elemento nuevo.
  Los 11 puntos con `innerHTML`/`insertAdjacentHTML`/`setHTML` revisados escapan con `esc()` o usan datos constantes; el cartel usa `setText`.
- **Permisos.** La interfaz de editor/administrador (`estCanEdit`, panel de administración) es solo del cliente, pero la autoridad está en `firestore.rules`, que ya se probó con el emulador (209 comprobaciones, 2026-12-01). Lo único que se aplica solo en el cliente, y está documentado: ocultar los puntos vencidos a los lectores y la puerta de dominio de `auth.js`.
- **Fugas al cambiar de aeródromo.** Tras cargar SKYP→SKMD→SKBO→SKYP→SKMD→SKBO→SKYP el número de marcadores (62-64), anillos (3), rótulos de poblados (12) y nodos del DOM (439-442) no crece; `tileCache` tiene tope (145 < 240). Los oyentes globales se registran una sola vez (`bindUI`, `bindEarthNav`, `bindGesto`, `bindHover`, `bindMapClick`) y `estLoad` cancela su `onSnapshot`.
- **Red de Overpass.** Tiempo límite por espejo, reintento y detección de resultados vacíos revisados y probados en la corrida de los 46 aeródromos (276 consultas, 0 errores); las cargas parciales avisan y no se guardan en caché.
- **Cálculos.** 142 coordenadas del AIP se leen igual que en el extractor; `fmtAIP` devuelve el mismo texto del AIP en los 142; `gridCellName` coincide con un oráculo exacto en 12 000 puntos de los 4 hemisferios y las 3 escalas; `toUTM` coincide con Redfearn a menos de 1 mm en Colombia y con la integral del arco de meridiano; unidades de las elevaciones de umbral (ft → m) correctas en los 46.

## Pruebas nuevas (`tests/unit/`, se corren con `npm test` o `npm run test:unit`)

| Archivo | Pruebas | Qué cubre |
|---|--:|---|
| `coordenadas.test.mjs` | 63 | Parser (decimal, GMS, GM, compacto AIP, hemisferios, O = oeste, signo, coma decimal, lat/lon invertidas, hemisferio asumido, inválidas), 142 coordenadas del AIP de los 46 aeródromos, formatos de salida e ida y vuelta |
| `cuadricula.test.mjs` | 12 | `gridCellName`: 3 escalas, 4 hemisferios, bordes, oráculo exacto (BigInt) con 12 000 puntos |
| `utm.test.mjs` | 10 | `toUTM` contra Redfearn, integral del arco de meridiano, simetría N/S, husos y bordes, los 46 ARP |
| `datos.test.mjs` | 19 (las 3 `todo` ya son normales: H-05, H-06 y H-07) | `distance`/`bearing`/`dest`, `esc`, `aipRunways` (umbral desplazado, unidades), `aipVar`/`aipMagVar`, `resolveAirport` y 3 pruebas `todo` (H-05, H-06, H-07) |
| `entradas-reloj.test.mjs` | 20 | H-05 y H-07 (fallaban 13 de 39 con las de `datos.test.mjs` antes del arreglo) |
| `tiempo-limite.test.mjs` | 13 | H-04 (tiempo límite de teselas) y H-06 (tiempo límite de `aerodromes.json` y `picker.js`); fallaban 9 de 13 antes del arreglo |
| `carga.test.mjs` (+ `aislar-carga.mjs`) | 14 | H-02, H-04 y H-06 (añadidas al corregirlos; fallaban 9 de 14 antes del arreglo) |
| `pendiente.test.mjs` | 6 | `decodeTerrarium`, `pixelSizeM`, `slopeAt` (Horn) con planos conocidos, clases de pendiente |

Las funciones se extraen del texto de `index.html` (marcas `/*PURE-START*/…/*PURE-END*/` y rangos de líneas por texto) sin modificarlo; todas se pudieron aislar.
Si alguien mueve o renombra esos bloques, la prueba falla con un mensaje que dice qué marca no encontró.

## No revisado

- La estructura HTML/CSS del acceso (`#gate`) y la lógica completa de `auth.js` (solo se leyó el cierre del flujo de recuperación y verificación); `api/correo.js` más allá de sus primeras 60 líneas.
- `ingestion/aip-a-json.mjs` (revisado en tareas anteriores, no en esta).
- Accesibilidad, rendimiento, consumo de batería y comportamiento en teléfonos, Safari y Firefox; la instalación como PWA.
- Contenido de los KML en Google Earth, y el cálculo de la senda de 3° (solo se leyó).
- Los suavizados (`smoothElev`, `demGrid`) y el protocolo `slope://`: solo lectura; sí se probó la aritmética de pendiente.
- Comportamiento con red real lenta o intermitente (H-02 y H-04 se comprobaron con fallos simulados).
- Las cabeceras de seguridad reales de Vercel en producción.
- Las reglas de Firestore (probadas aparte el mismo día; no se repitieron más allá de ejecutar la suite).
