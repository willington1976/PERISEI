# PERISEI

Plataforma de análisis geográfico aeroportuario para bomberos SEI (UAEAC, Colombia). Proyecto independiente: no está ligado a ARFF Station Manager ni a otros repos.

## Stack
HTML único (`index.html`) + `sw.js`, sin build, más una Vercel Function `api/overpass.js` (proxy a Overpass) con `vercel.json`, más `data/aerodromes.json` (datos del eAIP) generado por `ingestion/aip-a-json.mjs` (Node + cheerio, se corre en el PC, no en el despliegue). MapLibre GL JS 5.24.1 (unpkg), DEM Terrarium (AWS), OSM vía Overpass, imagen Esri. Despliegue previsto: Vercel estático.

## Reglas de trabajo
- Español. Entregar archivos completos, cambios quirúrgicos que no rompan lo que funciona.
- Herramienta de estudio y planeación, no navegación operativa.
- Verificar en datos reales; no afirmar como probado lo que solo se probó con datos sintéticos.

## Estado (2026-11-29)
Probado por el usuario con datos reales en SKYP: terreno, anillos y ejes OK. 2026-11-29: carga OSM verificada en SKYP en producción vía overpass.osm.lat (~2 s; antes ~60 s): 601 vías, 105 tramos de agua, 33 puntos de emergencia/salud, pista desde OSM. CORS de osm.lat OK desde el navegador.

Implementado 2026-11-29 (SKYP y SKMD verificados):
- `overpass()`: 0 elementos = fallo en la consulta base → siguiente espejo; timeout 90 s por espejo; error con detalle por espejo. `getOSM` no cachea vacíos e ignora cachés vacíos viejos. Errores en aviso rojo sobre el mapa + panel de info. Bloqueo de cargas simultáneas.
- Exageración por defecto 1.5× y opacidad de pendiente 55 %.

Hallazgo 2026-11-29 (consola, origen persei-ten.vercel.app): overpass-api.de responde 406 y overpass.openstreetmap.fr 403 a peticiones del navegador (sin CORS en el error, se ve como "Failed to fetch"). Causa: Overpass endureció reglas en abril 2026 y exige User-Agent descriptivo, que el navegador no puede fijar. Medido 2026-11-29: desde Vercel overpass-api.de y private.coffee dan timeout incluso con consulta mínima; kumi no responde desde el navegador. Cambio: primer espejo = https://overpass.osm.lat/api/interpreter (AC3 Colombia, según wiki OSM: solo Colombia, 20 consultas paralelas, actualización diaria), luego proxy `api/overpass.js` (User-Agent) y espejos globales; kumi y openstreetmap.fr eliminados; sin reintento inmediato (wiki pide esperar 30 s tras 406/429). El proxy `api/overpass.js` queda como respaldo (no verificado que funcione: overpass-api.de y private.coffee daban timeout desde Vercel).

Implementado 2026-11-29: datos del AIP. `ingestion/aip-a-json.mjs` lee del eAIP (A 73/26, 2026-10-01) las páginas HTML por aeródromo (46 en el menú; una página trae todo AD 2.x) y extrae AD 2.2 (ARP, elevación) y AD 2.12 (umbrales, rumbos, dimensiones) → `data/aerodromes.json`, todo `por_revisar`. PERISEI usa el AIP con prioridad sobre OSM (panel: "Pista: AIP A 73/26 … (por revisar)"). Probado el extractor con las páginas reales de SKYP y SKMD (0 avisos; distancia entre umbrales 2249 m vs 2245 declarados en SKYP). Los 46 aeródromos están en el JSON. ARP de SKYP corregido a la coordenada del AIP (antes difería ~20 m).

Implementado 2026-11-29: umbrales desplazados. Corrida de los 46 aeródromos: 4 avisos (SKIB 14/32, SKPV 17/35, SKSA 16/34, SKUI 13/31: distancia entre umbrales < largo declarado). SKSA (THR 16 desplazado 400 m, LDA 800) y SKUI (THR 31 desplazado 400 m, LDA 1400) se explican con LDA de AD 2.13; SKIB (233 m) y SKPV (138 m) NO (LDA = largo): dato dudoso del AIP, se dibuja entre umbrales y queda el aviso. El extractor solo extiende el eje si faltante ≈ suma de (largo−LDA); en SKMD el LDA es menor pero las coordenadas ya son extremos (no se toca). Añade `rw.fisica` y `rw.desplazado`; PERISEI dibuja la física y lo indica en el panel. Verificado 2026-11-29 con datos reales: extractor re-corrido en el PC sobre los 46 aeródromos (2 avisos: SKIB y SKPV; ℹ en SKSA y SKUI); panel de SKSA, SKUI y SKYP en producción muestra la fuente AIP y el desplazamiento; SKSA en cenital sobre satélite: el eje cubre el pavimento y una marca coincide con el umbral 16 a 400 m del extremo (comprobación visual, no medida). Pendiente: mirar SKUI de cerca; decidir con imagen satelital si SKIB (1567 m vs 1800) y SKPV (1152 m vs 1290) tienen coordenadas o largo erróneos en el AIP.
Implementado 2026-11-29: pines de emergencia (hospital, clínica con nombre, bomberos, policía, Cruz Roja, Defensa Civil, ejército) en vez de puntos de colores; `poiKind()` filtra por etiquetas y nombre, descarta consultorios sin nombre y deduplica a 80 m; consulta Overpass ampliada (healthcare, military, nombre); clave de caché `osm2:`. SIN probar con datos reales: lo que aparezca depende de que esté mapeado en OSM.
Dato: el eAIP no permite acceso automatizado desde las herramientas de Claude (robots.txt); el script se corre en el PC del usuario con 1 petición/s.

## Pendiente (en orden)
1. Probar SKMD y otro aeropuerto fuera de Colombia si aplica (osm.lat solo cubre Colombia; el resto cae a los espejos globales).
2. Evaluar ruido de pendiente (DEM 30 m) en el llano; suavizar si hace falta.
3. Verificar calles finas (suavizado de pendiente por defecto elegido: 110 m, 2026-11-29, comparado 0/70/110/150 en el llano de SKYP; las franjas tipo terraza persisten incluso a 150 m: relieve real o límite del DEM de 30 m/DSM).
4. Ideas: isócronas desde la estación, malla de dron, puntos compartidos con roles, manifest PWA, procesar los ~36 aeropuertos.
