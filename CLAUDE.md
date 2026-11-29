# PERISEI

Plataforma de análisis geográfico aeroportuario para bomberos SEI (UAEAC, Colombia). Proyecto independiente: no está ligado a ARFF Station Manager ni a otros repos.

## Stack
HTML único (`index.html`) + `sw.js`, sin build, más una Vercel Function `api/overpass.js` (proxy a Overpass) con `vercel.json`. MapLibre GL JS 5.24.1 (unpkg), DEM Terrarium (AWS), OSM vía Overpass, imagen Esri. Despliegue previsto: Vercel estático.

## Reglas de trabajo
- Español. Entregar archivos completos, cambios quirúrgicos que no rompan lo que funciona.
- Herramienta de estudio y planeación, no navegación operativa.
- Verificar en datos reales; no afirmar como probado lo que solo se probó con datos sintéticos.

## Estado (2026-11-29)
Probado por el usuario con datos reales en SKYP: terreno, anillos y ejes OK. 2026-11-29: carga OSM verificada en SKYP en producción vía overpass.osm.lat (~2 s; antes ~60 s): 601 vías, 105 tramos de agua, 33 puntos de emergencia/salud, pista desde OSM. CORS de osm.lat OK desde el navegador.

Implementado 2026-11-29 (SKYP verificado; SKMD pendiente):
- `overpass()`: 0 elementos = fallo en la consulta base → siguiente espejo; timeout 90 s por espejo; error con detalle por espejo. `getOSM` no cachea vacíos e ignora cachés vacíos viejos. Errores en aviso rojo sobre el mapa + panel de info. Bloqueo de cargas simultáneas.
- Exageración por defecto 1.5× y opacidad de pendiente 55 %.

Hallazgo 2026-11-29 (consola, origen persei-ten.vercel.app): overpass-api.de responde 406 y overpass.openstreetmap.fr 403 a peticiones del navegador (sin CORS en el error, se ve como "Failed to fetch"). Causa: Overpass endureció reglas en abril 2026 y exige User-Agent descriptivo, que el navegador no puede fijar. Medido 2026-11-29: desde Vercel overpass-api.de y private.coffee dan timeout incluso con consulta mínima; kumi no responde desde el navegador. Cambio: primer espejo = https://overpass.osm.lat/api/interpreter (AC3 Colombia, según wiki OSM: solo Colombia, 20 consultas paralelas, actualización diaria), luego proxy `api/overpass.js` (User-Agent) y espejos globales; kumi y openstreetmap.fr eliminados; sin reintento inmediato (wiki pide esperar 30 s tras 406/429). El proxy `api/overpass.js` queda como respaldo (no verificado que funcione: overpass-api.de y private.coffee daban timeout desde Vercel).

## Pendiente (en orden)
1. Probar SKMD y otro aeropuerto fuera de Colombia si aplica (osm.lat solo cubre Colombia; el resto cae a los espejos globales).
2. Evaluar ruido de pendiente (DEM 30 m) en el llano; suavizar si hace falta.
3. Calles más finas/translúcidas; umbrales de pista de SKYP desde el AIP (hoy aproximados).
4. Ideas: isócronas desde la estación, malla de dron, puntos compartidos con roles, manifest PWA, procesar los ~36 aeropuertos.
