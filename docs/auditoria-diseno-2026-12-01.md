# Auditoría de diseño y accesibilidad · PERISEI · 2026-12-01

Rama `auditoria-diseno`, sobre `main` en `ce168e3`. **Solo análisis: no se cambió ningún archivo de la app** (`index.html`, `auth.js`, `picker.js`, `confirmar.html`, `sw.js`, `api/`). Lo único tocado fuera de `docs/` es `.vercelignore` (ahora excluye `docs/`).
Criterio rector: el bombero lee rápido, al sol, con prisa y a veces con guantes; gana la claridad, no la estética. Los ajustes son pequeños; no se proponen funciones nuevas ni rediseños.

## Resumen (10 líneas)

1. La base es sólida: contraste del texto principal alto (≥ 6,4:1 en oscuro y ≥ 4,7:1 en claro), foco visible naranja de 2 px en todo el panel, etiquetas accesibles en casi todos los controles, viewport sin bloqueo de zoom, y el resultado de «Ubicar» (NM en grande) se lee bien.
2. **18 hallazgos: 3 altos, 7 medios y 8 bajos.** Ninguno bloquea el uso; los altos afectan a quien usa guantes o el celular en horizontal.
3. **Alto:** blancos táctiles menores de 44 px en el celular (filas de capas de 20 px, casillas de 13 px, botones de 40 px, «Cambiar» de 26 px).
4. **Alto:** los nombres de lugares (DOM, 10–11 px) se superponen entre sí y tapan el rótulo del aeródromo y los pines en la vista de apertura.
5. **Alto:** con el celular en horizontal (≥ 701 px de ancho) se usa el panel de escritorio (336 × 366 px sobre 844 × 390), no se puede plegar y cubre el 40 % del mapa.
6. **Medio:** el texto secundario no llega a AA en oscuro (11 px a 4,23:1; marcador de posición a 3,59:1) y, en claro, el subtítulo del botón de Google Earth está a 3,85:1.
7. **Medio:** el encabezado del aeródromo ocupa 6 líneas para dos cifras de elevación (etiquetas de 72 px que se parten); consecuencia de un cambio de hoy (H-01).
8. **Medio:** la leyenda de pendiente queda bajo «Ajustes avanzados» y fuera de pantalla en el celular; la hoja inferior deja ver el mapa y la atribución a través.
9. **Medio:** formulario de punto y administración sin etiquetas; controles de MapLibre en inglés; progreso y resultados sin `aria-live`.
10. No evaluado: teléfono real, sol real, lector de pantalla real y Safari (ver al final). Todo lo medido se hizo en Chrome headless (Firestore simulado).

## Cómo se hizo

- 46 capturas en `docs/auditoria-capturas/` (7 MB). **Formato:** PNG para acceso y recortes del panel; **JPEG (calidad 72) para las capturas de pantalla completa con mapa satelital**, porque cada PNG pesaba ≈ 2 MB (58 MB en total). Ancho máximo 1200 px (escritorio 1200 × 900, celular 390 × 844 a 2×, apaisado 844 × 390 a 2×).
- Datos: OSM real vía osm.lat (SKYP y SKMD), Firebase y Firestore **simulados** (editor y administrador de SKYP con 5 puntos de ejemplo). Las pantallas de acceso se mostraron cambiando los atributos del contenedor (el flujo real con Firebase no se ejecutó); el mensaje de error de `03-acceso-login-error.png` es texto simulado.
- Mediciones: contraste calculado desde los colores computados (WCAG 2.1, razón de luminancia relativa); tamaños de blancos con `getBoundingClientRect`; foco con 70 pulsaciones de Tab reales (CDP); nombres accesibles recorriendo botones, campos y resúmenes; giro con emulación 390 × 844 ↔ 844 × 390.
- Falsas alarmas descartadas: en el tema claro una primera pasada marcó «Actualizar OSM», «Guardar sin conexión» y «Hacer editor» a 1,19:1 y el rótulo «10 km» a 1,66:1; son artefactos de medir dentro de `<details>` cerrados y durante una transición de opacidad. Repetidas con la hoja estable dan 14,4:1 y ≥ 10:1.
- Los puntos «Se comprobó» tienen captura o medición; «Solo lectura» se dedujo del código y no se vio en pantalla.

## Hallazgos

Orden: por impacto para el bombero. Esfuerzo: pequeño (≤ 1 h, CSS o un atributo) / mediano / grande.

### Alto

**D-01 · Blancos táctiles menores de 44 px en el celular**
- **Estado: CORREGIDO** (2026-12-01, rama `movil-tactil`): en ≤ 700 px y en celular apaisado (con puntero táctil) botones, cabeceras plegables, listas, campos, deslizadores, enlaces de Google Earth, «Cambiar»/«Salir» y filas de capas miden ≥ 44 px (la fila entera es el `<label>`; la casilla visual pasa de 13 a 22 px). Medido a 390 × 844 y 844 × 390: de 39 controles menores de 44 px a 0 de 44. Escritorio idéntico. Costo: el panel crece (ver `docs/movil-tactil-capturas/`).
- **Dónde:** `60-movil-oscuro-hoja-max.jpg`, `index.html:96-106` (`button{min-height:40px}`, `label.ck{margin:12px 0}`, `.ico{width:40px;height:40px}`).
- **Qué ocurre (se comprobó, 390 px):** de 59 controles del panel, 54 miden menos de 44 px en algún eje. Casillas de capas: fila de 20 px y casilla de 13 × 13 px (son los controles que más se tocan en escena); botones principales 40 px; «Cambiar» (estación) 66 × 26; «Salir» 44 × 28; encabezados plegables 31–32 px; deslizadores 16 px; enlaces «Android»/«iPhone» 15 px; controles de zoom 29 × 40. En el acceso: «Volver» 48 × 40, casilla de aceptación 16 × 16.
- **Por qué importa:** con guantes o con prisa, activar la capa equivocada (o no activar ninguna) es un error silencioso; la casilla de 13 px es casi intocable.
- **Ajuste mínimo:** en el bloque móvil, `label.ck{min-height:44px}` y casilla `width/height:22px`; `button{min-height:44px}`; `summary{min-height:44px}`; deslizadores con `height:32px` de zona táctil; «Cambiar»/«Salir» con `min-height:44px`. **Esfuerzo: pequeño.**

**D-02 · Nombres de lugares superpuestos con el rótulo del aeródromo y los pines**
- **Estado: CORREGIDO** (2026-12-01, rama `nombres-sin-colision`): `chooseNames` (función pura) elige qué nombres se ven: prioridad por etiqueta OSM (ciudad 100 > pueblo 80 > vereda 60 > barrio 50 … > desconocido 25), población y nombre para desempatar, y ningún nombre sobre otro, el rótulo del aeródromo, los anillos, los controles, el panel ni los pines (cajas estimadas desde sus coordenadas). Se recalcula en `moveend`, `idle` (al llegar el relieve), cambio de tamaño, casilla, tema y al cargar el aeródromo. Medido en Chrome (1280 y 390 px): 0 solapes entre nombres y con ARP, anillos y pines; SKMD en apertura 300 → 15 nombres (antes 3170 pares solapados) y 239 → 37 tras acercar; SKYP en apertura 11 → 1. El cálculo cuesta 2–4 ms en SKMD. Aspecto de cada nombre sin cambios (se oculta con `visibility`).
- **Dónde:** `10-escritorio-oscuro-skyp.jpg`, `61-movil-ubicar-resultado.jpg`, `70-movil-apaisado-hoja-mid.jpg`; `index.html:79` (`.lbl`, 11 px; 10 px en móvil, línea 104) y `:1078` (marcadores DOM).
- **Qué ocurre (se comprobó, SKYP y SKMD):** los nombres de poblados son marcadores DOM sin gestión de colisiones. En la apertura de SKYP «Comuna 7 Juan Nepomuceno Moreno», «Altos de Manare 1/2» y «Comuna 4 Ciudad Campiña» se montan unos sobre otros, y «Manuel Vargas» tapa parte del rótulo «SKYP». En SKMD la rotulación densa también corta «Las Pla…».
- **Por qué importa:** lo primero que busca el ojo es el aeródromo y su orientación; un rótulo tapado y texto de 10–11 px al sol cuestan segundos.
- **Ajuste mínimo:** subir `z-index` del rótulo del ARP y de los pines sobre `.lbl`; mostrar los poblados solo desde el zoom en que caben (o los más grandes primero) y 12 px en móvil. **Esfuerzo: pequeño a mediano** (lo mediano es el filtro por zoom).

**D-03 · Celular en horizontal: panel de escritorio que no se pliega**
- **Estado: CORREGIDO** (2026-12-01, rama `movil-tactil`): con ancho ≥ 701 px y alto ≤ 500 px el panel sigue a la izquierda pero mide 280 px (antes 336; 34,6 % del ancho en vez de 41 %), tiene la misma asa (alterna solo plegado ↔ desplegado) y plegado queda en 280 × 136 px (11,6 % del área). «Cargar» y «Nuevo punto» lo pliegan solos, «Ubicar» lo abre y centra el punto fuera del panel, y los rótulos de anillo no caen bajo él.
- **Dónde:** `70-movil-apaisado-hoja-min/mid/max.jpg`, `index.html:96` (`@media(max-width:700px)`).
- **Qué ocurre (se comprobó, 844 × 390):** el ancho supera 700 px, así que se aplica el diseño de escritorio: panel de 336 × 366 px a la izquierda. `sheet('min'|'mid'|'max')` no cambia nada (panel idéntico: top 12, alto 366 en los tres estados) y no hay asa. El panel cubre el 40 % del ancho y el 94 % del alto; además deja ver los rótulos del mapa a través (95 % de opacidad). Al volver a vertical la hoja recupera la misma geometría (top 118, alto 726): lo del giro vertical → horizontal → vertical es correcto.
- **Por qué importa:** un celular girado queda con medio mapa tapado y sin forma de despejarlo.
- **Ajuste mínimo:** añadir `(max-height:500px) and (orientation:landscape)` a la consulta de la hoja, o un botón de plegado en el panel de escritorio. **Esfuerzo: pequeño** (la consulta) **a mediano** (verificar que la hoja funciona en horizontal).

### Medio

**D-04 · Contraste por debajo de AA en texto secundario**
- **Estado: CORREGIDO** (2026-12-01, rama `legibilidad`): variables nuevas solo para texto, `--dim-t` (oscuro `#8a94a1`, claro `#5f6673`) en «Casi plano»/«Más de 15°» y `--ph` (oscuro `#9aa3af`) en los marcadores de posición del panel; en claro el subtítulo del botón de Google Earth sin opacidad (4,73:1) y los enlaces Android/iPhone `#b84700` (4,8:1, solo esos enlaces: `--acc` no se tocó); `.estm` `#595959`. Medido en Chrome (1280 y 390 px, oscuro y claro): todos ≥ 4,5:1 (antes 3,59 a 4,53). Ningún otro color cambió (`--dim` sigue en el asa de la hoja).
- **Dónde:** `12-leyenda-pendiente.png`, `30-escritorio-claro-skyp.jpg`; medición en `index.html:20` (`--dim`), `:45`, y el botón `.kml small` (opacidad .85).
- **Qué ocurre (se comprobó):**

| Elemento | Tema | Razón | AA |
|---|---|---|---|
| «Casi plano» / «Más de 15°» (11 px, `--dim`) | oscuro | 4,23:1 | ❌ |
| Marcador de posición de los campos del panel (#757575 sobre #1b1f25) | oscuro | 3,59:1 | ❌ |
| «Casi plano» / «Más de 15°» | claro | 4,36:1 | ❌ |
| «Descarga las dos cabeceras…» (blanco sobre #c44e00, opacidad .85) | claro | 3,85:1 | ❌ |
| Enlaces «Android» / «iPhone» (#c44e00 sobre el panel) | claro | 4,26–4,53:1 | ❌/límite |
| Texto gris de los avisos del cuadro (`.estm`, #777 sobre blanco, 11 px) | ambos | 4,48:1 | ❌ por poco |
| Texto principal (`--tx`), subtítulos (`--mut`), «Listo.», botones, rótulos de anillo | ambos | 5,2 a 14,4:1 | ✅ |
| Botón «Cargar» (#15110d sobre #ff6a00) | oscuro | 6,54:1 | ✅ |
| Acceso: marcador de posición, enlaces, campo (sobre #1b4f9c) | — | 5,91 a 7,94:1 | ✅ |

- **Por qué importa:** son las notas y la escala de la pendiente, justo lo que se mira de reojo al sol.
- **Ajuste mínimo (razones ya calculadas):** `--dim` oscuro `#8a94a1` (6,0:1); marcador de posición `#9aa3af` (6,5:1); `--dim` claro `#5f6673` (5,2:1); subtítulo del botón sin opacidad y `--acc` claro `#b84700` (blanco 5,3:1; enlace 4,8:1); `.estm` `#595959` (7,0:1). **Esfuerzo: pequeño.**

**D-05 · Las dos elevaciones ocupan 6 líneas porque la etiqueta es de 72 px**
- **Estado: CORREGIDO** (2026-12-01, rama `movil-tactil`): rótulos «Terreno (DEM)» y «Aeródromo (AIP)» (una sola línea cada uno) y columna de rótulos de 72 → 100 px (el más largo mide ≈ 89 px a 12 px); «Ubicar» y el popup de clic usan el mismo «Terreno (DEM): …». El panel baja 54 px en escritorio y 72 px en celular (vertical y apaisado). Efecto lateral: en escritorio y apaisado el valor de «Pista» (≈ 38 caracteres) pasa a 2 líneas.
- **Dónde:** `10-escritorio-oscuro-skyp.jpg`, `60-movil-oscuro-hoja-mid.jpg`, `index.html:55` (`.dl{grid-template-columns:72px 1fr}`).
- **Qué ocurre (se comprobó):** «Elevación del terreno (DEM)» y «Elevación del aeródromo (AIP)» se parten en 3 líneas cada una; en la hoja a media altura del celular esas dos cifras empujan «Radio» y «Pista» fuera de la vista. Lo introdujo el cambio de H-01 de hoy.
- **Por qué importa:** es la primera zona que se lee; además dos cifras cercanas (311 y 312 m; SKUI 60 y 56) sin jerarquía invitan a dudar cuál vale.
- **Ajuste mínimo:** columnas `auto 1fr` o etiquetas cortas («Elev. aeródromo (AIP)», «Elev. terreno (DEM)») y la del AIP primero. **Esfuerzo: pequeño.**

**D-06 · La leyenda de pendiente queda escondida bajo «Ajustes avanzados» y lejos del mapa**
- **Estado: CORREGIDO** (2026-12-01, rama `legibilidad`): la leyenda (con su nota) pasó de «Relieve» a «Capas», justo bajo «Pendiente por colores», con el mismo aspecto; «Ajustes avanzados» solo conserva exageración, opacidad y suavizado y sigue cerrado. Aviso: «Capas» queda 107 px más arriba, pero la leyenda en sí queda más abajo en la lista (de 740 a 861 px en escritorio; de 798 a 975 px en celular); el largo total del panel no cambia (celular +8 px).
- **Dónde:** `10-escritorio-oscuro-skyp.jpg`, `index.html:322-336` (la leyenda, línea 336, va después del plegable «Ajustes avanzados», línea 328).
- **Qué ocurre (se comprobó):** en escritorio aparece en el último tercio del panel; en el celular, en hoja media/máxima, hay que bajar para verla. Los colores del mapa no se pueden interpretar sin ella. Ya tiene marcas 1/3/5/10/15° (bien).
- **Por qué importa:** es la clave para leer el relieve, y al sol/con prisa nadie la busca.
- **Ajuste mínimo:** moverla arriba de «Ajustes avanzados» (solo reordenar HTML). **Esfuerzo: pequeño.**

**D-07 · La hoja del celular deja ver el mapa y la atribución a través**
- **Estado: CORREGIDO** (2026-12-01, rama `movil-tactil`): la hoja y el panel apaisado son opacos (`--panel-s`); la atribución y la escala quedan justo encima de la hoja (variable `--sh`, medida con `ResizeObserver`), y con la hoja al máximo quedan bajo ella para no chocar con los controles de zoom. «Listo.» ya no se monta sobre la atribución. Los rótulos de anillo dejan libre la franja de la atribución.
- **Dónde:** `60-movil-oscuro-hoja-mid.jpg`, `60-movil-oscuro-hoja-min.jpg`, `61-movil-ubicar-resultado.jpg`, `index.html:97` y `:107` (panel a 95 % de opacidad; el asa es opaca).
- **Qué ocurre (se comprobó):** el texto «Imagen: Esri, Maxar… | MapLibre» y el recuadro de escala se transparentan sobre las últimas líneas del resultado de «Ubicar» («Servicios más cercanos…»). En hoja mínima «Listo.» se monta sobre la atribución. El asa es un rectángulo más oscuro que el resto de la hoja.
- **Por qué importa:** ensucia justo las líneas que quedan a la altura del pulgar.
- **Ajuste mínimo:** panel móvil al 100 % de opacidad (`--panel-s`) y atribución compacta con `bottom` por encima de la hoja. **Esfuerzo: pequeño.**

**D-08 · Formulario de punto y administración sin etiquetas**
- **Estado: CORREGIDO** (2026-12-01, rama `accesibilidad`): `aria-label` en tipo («Tipo de punto»), nombre («Nombre del punto») y aviso («Restricción o aviso») del formulario, en el buscador de administración y en el campo OACI de cada fila, y «Hacer editor a <nombre>» en cada botón (empieza con el texto visible). Comprobado con el árbol de accesibilidad de Chrome. Además se nombró `select#base` («Mapa base»), que la prueba encontró sin nombre.
- **Dónde:** `22-nuevo-punto-formulario.jpg`, `24-admin-editores-busqueda.png`, `index.html:1267-1290` (formulario), `:375` y `:1338` (administración).
- **Qué ocurre (se comprobó):** `select#et` (tipo), `input#en` (nombre) y `textarea#eo` (aviso) no tienen etiqueta ni `aria-label` (solo marcador de posición, que desaparece al escribir); el campo de búsqueda `#admq` y los campos OACI de cada fila tampoco. Solo «Vence (opcional)» tiene etiqueta. Contraste OK pero texto auxiliar de 11 px.
- **Por qué importa:** quien edita y escribe rápido pierde el contexto del campo; un lector de pantalla anuncia «cuadro de edición» sin nombre.
- **Ajuste mínimo:** `aria-label` en esos campos y etiqueta visible corta sobre el tipo. **Esfuerzo: pequeño.**

**D-09 · Controles y rótulos de MapLibre en inglés**
- **Estado: CORREGIDO** (2026-12-01, rama `accesibilidad`): opción `locale` del mapa (`MAP_ES`): «Acercar», «Alejar», «Arrastre para girar el mapa; clic para volver al norte», «Mostrar u ocultar la atribución», «Cerrar», «Mapa», «Marcador en el mapa». Misma versión (5.24.1) y mismos hashes SRI.
- **Dónde:** `50-foco-teclado-ejemplo.jpg`, medición de nombres accesibles.
- **Qué ocurre (se comprobó):** «Zoom in», «Zoom out», «Drag to rotate map, click to reset», «Toggle attribution», «Close popup» y el nombre del lienzo «Map». El resto de la app está en español.
- **Por qué importa:** inconsistencia de idioma para quien usa lector de pantalla (y en la ayuda emergente de los botones).
- **Ajuste mínimo:** pasar `locale` en `new maplibregl.Map(...)` (`index.html:710`) con las cadenas en español. **Esfuerzo: pequeño.**

**D-10 · El progreso y los resultados no se anuncian**
- **Estado: CORREGIDO** (2026-12-01, rama `accesibilidad`): región `#sr` (`role="status"`, `aria-live="polite"`, `aria-atomic`, fuera de pantalla). Dice «Listo: SKMD. 8108 vías, 1295 tramos de agua, 238 servicios de emergencia.» al terminar la carga, el progreso intermedio solo tras 2,5 s sin cambios, y el resultado de «Ubicar» («Punto ubicado. 1.35 NM 2.49 km · rumbo 073° M (065° V) desde el ARP SKMD.») o su error de entrada. Los errores rojos siguen en `#alert` y NO pasan por `#sr` (sin duplicar).
- **Dónde:** `index.html:703` (`#status`), `#info`, `#locres`.
- **Qué ocurre (se comprobó en el DOM):** `#alert` sí tiene `role="alert"`; `#status` (progreso de carga, «Listo.»), `#info` y el resultado de «Ubicar» no tienen `aria-live` ni `role`. Los avisos de error del acceso sí (`role="alert"`).
- **Por qué importa:** un lector de pantalla no avisa que terminó la carga ni qué distancia dio «Ubicar».
- **Ajuste mínimo:** `role="status"` en `#status` y `aria-live="polite"` en `#locres`. **Esfuerzo: pequeño.**

### Bajo

**D-11 · Botón principal del acceso casi del color de la tarjeta**
- `02-acceso-login.png`, `04-acceso-registro.png`. «Ingresar»/«Crear cuenta» usan `#123a78` sobre la tarjeta `#1b4f9c`: 1,39:1 (el texto blanco sí pasa, 11:1; es el borde del botón el que casi no se ve; WCAG 1.4.11 pide 3:1). Parece deshabilitado. **Ajuste:** botón naranja (#ff6a00 contra la tarjeta da 2,77:1) o borde blanco. **Pequeño.**

**D-12 · El mapa y sus controles van antes que el panel en el orden de tabulación**
- `50-foco-teclado-ejemplo.jpg`. Con Tab se pasa por el lienzo (`role="region"`), zoom +/−, brújula y atribución (6 paradas) antes de llegar a «Código OACI»; no hay «saltar al panel». El foco sí es visible (outline naranja de 2 px) en todo el panel; los controles de MapLibre usan un anillo azul propio. **Ajuste:** mover `<aside id="panel">` antes de `#map` en el HTML o añadir un enlace de salto. **Pequeño a mediano.**

**D-13 · Términos: «cabecera», «umbral», «radial» y «(por revisar)»** — **RESUELTO 2026-12-03** («Desde umbral» / «En el umbral»; «(dato del AIP sin verificar en terreno)»)
- `14-ubicar-resultado-detalle.png`, `10-escritorio-oscuro-skyp.jpg`. Se dice «Desde cabecera 05» pero las distancias parten del umbral del AIP (la nota lo aclara en otro lugar); «Pista AIP A 73/26 (…) (por revisar)» no dice por qué ni quién revisa. **Ajuste:** «Desde umbral 05» y «Pista: AIP A 73/26 · sin validar en terreno». **Pequeño.** (Solo lectura del texto.)

**D-14 · Separador decimal mezclado**
- `13-ubicar-resultado-escritorio.jpg`. «1.06 NM», «1.95 km», «-72.38423» (punto) junto a «Variación 10,2° W» (coma). **Ajuste:** una sola convención (punto en coordenadas y coma en el resto, o todo con punto). **Pequeño.**

**D-15 · El marcador de posición del correo es el nombre del desarrollador** — **RESUELTO 2026-12-03** (`nombre.apellido@aerocivil.gov.co`)
- `02`, `04`, `05` de acceso: «willington.pena@aerocivil.gov.co» en los tres campos de correo; parece ya escrito y expone un nombre. **Ajuste:** «nombre.apellido@aerocivil.gov.co». **Pequeño.**

**D-16 · El marcador de posición de la estación se corta en el celular**
- `08-acceso-registro-movil.png`: «Su estación: escriba ciudad o códig…». **Ajuste:** «Ciudad o código (ej. Yopal)». **Pequeño.**

**D-17 · Escala de pendiente verde → rojo difícil para daltónicos** — **RESUELTO 2026-12-03** (paleta crema → arena → gris → azul → azul noche, luminosidad monótona y ΔE2000 ≥ 10 entre clases en las 3 simulaciones; capturas en `docs/daltonismo-capturas/`; sin probar con personas con daltonismo)
- `12-leyenda-pendiente.png`. Verde/amarillo/naranja/rojo se confunden con deuteranopía; lo mitigan las marcas numéricas 1/3/5/10/15° bajo la barra. **Ajuste:** si hay quejas, una rampa verde-azul → amarillo → rojo oscuro. **Mediano.** (Solo lectura de la paleta; no se simuló daltonismo.)

**D-18 · En una ventana angosta el panel tapa parte de la atribución del mapa** — **RESUELTO 2026-12-03** (escala y atribución a la derecha del panel; la atribución se parte en líneas; capturas en `docs/atribucion-capturas/`)
- `71-escritorio-800x600.jpg` (se comprobó en captura). A 800 × 600 el panel (336 px) deja 464 px de mapa y la línea «Imagen: Esri, Maxar… | MapLibre» queda cortada por el borde del panel (se lee «…Geographics | Elevación…»). Es la atribución que exigen Esri y OSM. **Ajuste:** `bottom` de la atribución desplazado a la derecha del panel (`margin-left:348px` por encima de 701 px) o atribución compacta. **Pequeño.**

**Total: 3 altos · 7 medios · 8 bajos = 18.**

## Lo que está bien y no conviene tocar

- **Resultado de «Ubicar»:** distancia en NM en grande, luego km, rumbo magnético y verdadero, radiales, servicios más cercanos con su advertencia («según OSM, puede estar incompleto»). Se lee de un vistazo (`14-ubicar-resultado-detalle.png`).
- **Rótulos de anillo (2,5/5/10 km):** píldora oscura con borde naranja; ≥ 10:1 sobre cualquier fondo (`15-pines-skyp-z12-8.jpg`). **No** tocar.
- **Pines:** disco con aro de color y pictograma distinto por tipo (no dependen solo del color); la leyenda coincide; a zoom bajo solo aparece salud, lo que evita saturar.
- **Foco por teclado:** outline naranja de 2 px y separación de 2 px en todo el panel (`index.html:25`, `:focus-visible`), también visible en el tema claro.
- **Texto principal e interfaz:** razones de 5,2 a 14,4:1; botón primario naranja con tinta oscura 6,5:1; tema claro alternable con un botón (útil al sol).
- **Viewport:** sin `user-scalable=no` ni `maximum-scale` (el usuario puede ampliar).
- **Campos a 16 px en móvil** (evita el zoom automático de iOS) y `autocomplete`/`inputmode` en el acceso.
- **Giro:** al pasar de vertical a horizontal y volver, la hoja recupera su posición y altura (top 118, alto 726).
- **Acceso:** contraste de texto y marcador de posición de 5,9 a 7,9:1; `role="alert"` en los mensajes; el orden de pasos (bienvenida → ingresar/crear/recuperar/verificar) es claro y una tarjeta a la vez.
- **Aviso permanente** «herramienta de estudio y planeación, no de navegación operativa» (borde naranja) y la etiqueta de que los pines vienen de OSM sin verificar.
- **Cuadrícula:** rótulos «MM/mm» legibles y coherentes con la escala elegida (`18-cuadricula-activa.jpg`).

## No evaluado

- **Teléfono real:** toda la evaluación móvil fue emulación de Chrome (390 × 844 y 844 × 390, toques simulados). No se probó el tacto real con guantes, el teclado en pantalla ni los gestos de la hoja con el dedo.
- **Sol real:** el contraste se calculó con razones WCAG y los temas se vieron en monitor; el reflejo, el brillo de pantalla y el tema claro en exteriores no se probaron.
- **Lector de pantalla real** (TalkBack, VoiceOver, NVDA): solo se revisaron nombres, roles y regiones en vivo desde el DOM.
- **Safari / iOS:** no se probó (hoja inferior, `dvh`, barra de estado, PWA instalada).
- **Flujo real de Firebase** (registro, verificación, recuperación) y el administrador con datos reales: las pantallas de acceso se mostraron cambiando atributos y el panel de editor con Firestore simulado.
- **Daltonismo y zoom del navegador al 200 %:** no se simularon.
- **Cargas lentas o con error de red** y su presentación: lo cubre el informe de código; aquí solo se vio el mensaje «Listo.» y los casos del acceso.
- **Capturas de pantalla con otros aeródromos** más allá de SKYP y SKMD.
