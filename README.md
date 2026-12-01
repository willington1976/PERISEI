# PERISEI

**Perímetro de Operaciones del Servicio de Extinción de Incendios** · plataforma de análisis geográfico aeroportuario.

Concepto: delimitación, visualización y análisis del entorno geográfico y los radios de operación de los servicios SEI aeroportuarios. Proyecto independiente de los demás desarrollos del autor.

Prototipo para estudiar el entorno geográfico (radio de 10 km por defecto) alrededor de un aeródromo. Aeródromo de prueba: **SKYP (Yopal)**. Es un solo HTML sin build: `index.html` + `sw.js`.

**Herramienta de estudio y planeación. No es navegación operativa.** Verifique en campo.

## Qué muestra

- Terreno en 3D con exageración vertical ajustable (útil en el llano, donde el relieve es suave).
- Pendiente por colores (6 clases) y sombreado.
- Cuadrícula geográfica de minutos y segundos (1′, 30″, 15″; celdas "19/23", "19/23-SE"), fija sobre paralelos y meridianos y por tanto igual para todos, y coordenadas UTM en popups y en "Ubicar".
- Sendas de las cabeceras: franja en el mapa y un botón que descarga un KML para Google Earth con las dos cabeceras (senda de referencia de 3° en 3D, alturas por km y recorrido animado de llegada). Referencia de estudio sobre DEM de 30 m; no es análisis de obstáculos ni trayectoria real.
- Puntos de la estación: obras, puentes, cierres u obstáculos que publican uno o dos bomberos de cada estación (correos en `estaciones/{OACI}.editores`, Firestore); los ve todo usuario verificado, con fecha de última verificación (gris si pasan 30 días) y vencimiento opcional. Requiere subir `firestore.rules`.
- Estación base: al registrarse el bombero busca su estación (ciudad, departamento o código, sin lista larga) y PERISEI abre ese aeródromo al entrar; puede cambiarla desde el panel si lo trasladan.
- Anillos de distancia, ejes de pista prolongados con marcas cada 1 km.
- Vías y caminos, calles urbanas (opcional), ríos, quebradas y cuerpos de agua, hospitales, clínicas, bomberos, policía, nombres de poblados (OpenStreetMap).
- Clic en cualquier punto: coordenadas, distancia y rumbo desde el ARP, elevación y pendiente local.
- **Mis puntos**: accesos reales, portones, puntos de agua, puntos de reunión, riesgos. Se guardan en el navegador por aeródromo y se exportan/importan como GeoJSON.

## Cómo abrirlo

```bash
cd PERISEI
python3 -m http.server 8080
```

Abre http://localhost:8080. También se puede subir tal cual a Vercel (sitio estático, sin build). Abrirlo con doble clic (`file://`) funciona para el mapa, pero no activa el service worker.

## Cómo agregar otro aeródromo

1. Escribe el código OACI (4 letras) en el cuadro y pulsa **Cargar**. Lo busca en OpenStreetMap por la etiqueta `icao`.
2. Si no aparece, escribe `lat, lon` en el mismo cuadro.
3. Para dejarlo fijo, agrégalo a `AIRPORTS` en `index.html` con su ARP y, si los tienes, los umbrales de pista (`runways`). Las pistas que existan en OSM tienen prioridad.

## Datos y atribución

| Capa | Fuente |
|---|---|
| Elevación | AWS Terrain Tiles (formato Terrarium; SRTM y otras fuentes), ~30 m de resolución |
| Vías, agua, salud, poblados, pistas | OpenStreetMap vía Overpass API (ODbL) |
| Imagen satélite | Esri World Imagery (términos más estrictos para uso comercial) |
| Mapa base alterno | Servidor de teselas de OpenStreetMap (política de uso ligero; para producción usar un proveedor propio) |

ARP de SKYP: AIP Colombia, AD 2.2 (05°19'08.75"N 072°23'02.55"W). Los umbrales de pista de SKYP incluidos como respaldo son **aproximados** (SkyVector/PilotNav) y deben verificarse con el AIP.

## Qué se probó y qué no

Probado en Chrome headless con datos sintéticos: matemática de geometría, elevación y pendiente (plano de 10° → 10.0°), render 3D, capas, popup, guardado de puntos, códigos inválidos y coordenadas manuales.

**No probado:** acceso real a Overpass, AWS y Esri (el entorno de desarrollo no tenía salida a internet); funcionamiento sin conexión con el service worker; datos reales de Yopal.

## Limitaciones

- La elevación abierta tiene ~30 m por píxel y en zonas planas y con vegetación el mapa de pendiente puede salir ruidoso. No sirve para evaluar un punto de impacto en detalle.
- OSM es incompleto en zona rural: que no aparezca una vía no significa que no exista. Los ríos y lagos mapeados como relaciones (multipolígonos) no se dibujan.
- Sin conexión no hay imagen satélite ni mapa base (no se almacenan por los términos de Esri y de OSM); sí quedan el relieve, la pendiente y los vectores guardados.

## Siguientes pasos

1. Tiempos de llegada desde la estación (isócronas) con un motor de rutas.
2. Reemplazar el modelo abierto por la malla del dron en las zonas críticas.
3. Guardar "Mis puntos" en una base de datos compartida por aeródromo, con roles.
4. `manifest.json` para instalarlo como PWA.
5. Procesar en lote los ~36 aeródromos y guardar un paquete por cada uno.
