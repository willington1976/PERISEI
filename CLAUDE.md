# PERISEI

Plataforma de análisis geográfico aeroportuario para bomberos SEI (UAEAC, Colombia). Proyecto independiente: no está ligado a ARFF Station Manager ni a otros repos.

## Stack
HTML único (`index.html`) + `sw.js`, sin build. MapLibre GL JS 5.24.1 (unpkg), DEM Terrarium (AWS), OSM vía Overpass, imagen Esri. Despliegue previsto: Vercel estático.

## Reglas de trabajo
- Español. Entregar archivos completos, cambios quirúrgicos que no rompan lo que funciona.
- Herramienta de estudio y planeación, no navegación operativa.
- Verificar en datos reales; no afirmar como probado lo que solo se probó con datos sintéticos.

## Estado (2026-11-29)
Probado por el usuario con datos reales en SKYP: terreno, anillos y ejes OK.

## Pendiente (en orden)
1. Overpass base devuelve vacío y se cachea (`overpass()` / `getOSM`): tratar 0 elementos como fallo, probar otro espejo, no cachear, avisar en pantalla. Mostrar errores al cargar otro OACI (ej. SKMD).
2. Exageración vertical por defecto 1–1.5× y opacidad de pendiente 55 %.
3. Evaluar ruido de pendiente (DEM 30 m) en el llano; suavizar si hace falta.
4. Calles más finas/translúcidas; umbrales de pista de SKYP desde el AIP (hoy aproximados).
5. Ideas: isócronas desde la estación, malla de dron, puntos compartidos con roles, manifest PWA, procesar los ~36 aeropuertos.
