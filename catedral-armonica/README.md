# Catedral Armónica

Shader de Shadertoy (single pass, sin buffers) escrito para alguien que es **arquitecto, músico y geómetra**.

Un templo infinito de noche sobre una lámina de agua:

- **Arquitectura**: nave de arcos de medio punto y columnas estriadas repetidos cada `Z = 8` metros, con basa, capitel y clave; el paseo de cámara recorre la nave como compases.
- **Geometría**: en cada bahía flota una **esfera armilar** (tres anillos de latón girando en ejes distintos) con un **cristal octaédrico** dentro; el eclipse del fondo es un disco negro con corona radial.
- **Música**: un pulso rítmico (`beat`) marca negra + corchea fantasma; el color y la intensidad de cada farola viajan por la nave como una onda (`lanternPulse`), y el agua emite anillos concéntricos y crestas luminosas como un visualizador de sonido.
- **Reflejo**: el suelo es agua especular con ondas analíticas; cada píxel de agua lanza un segundo rayo de marcha para reflejar arcos, farolas, estrellas y eclipse.

## Verlo

**Opción rápida (sin servidor):** abre `preview.html` con doble clic. Lleva el shader incrustado, así que funciona con `file://`.

**Opción con recarga en vivo:** sirve la carpeta y abre `preview.html`; así el preview lee `shader.glsl` en cada recarga.

```bash
cd catedral-armonica
python -m http.server 8765
# abrir http://127.0.0.1:8765/preview.html
```

Parámetros útiles del preview: `?t=2` congela el tiempo en ese segundo, `?scale=0.6` baja la resolución de render.

Controles: `espacio` pausa/continúa, `←` / `→` retroceden/avanzan 2 s, `M` enciende/apaga el sonido.

## Sonido (en `preview.html`)

El preview lleva una **música generativa Web Audio infinita** sincronizada con el shader:

- **Arranque automático (sound on)**: al abrir la página intenta sonar directamente. Si el navegador bloquea el autoplay, la primera pulsación en cualquier parte de la página (clic, toque o tecla) enciende el sonido automáticamente; el botón muestra `♪ pulsa para sonar` hasta entonces. `M` o el botón lo encienden/apagan.
- **Tempo**: 90 bpm, exactamente el `T*1.5` de `beat()`; el bombo cae en la negra y el tick en la corchea fantasma.
- **Forma infinita de 24 acordes (~128 s por ciclo, nunca se detiene)**, en 3 secciones que cambian arreglo:
  - **A (tema)**: `Dm9 Bbmaj9 Fmaj9 Cadd9 | Dm9 Gm9 Bbmaj9 Asus4` — pad cálido, arpegio suave, percusión ligera.
  - **B (desarrollo)**: `Dm9 Fmaj9 C/E Bbmaj9 | Gm9 Am7 Dm11 Asus4` — filtro más abierto, bajo con quinta de paso, arpegio más inquieto, campanas extra.
  - **C (clímax)**: `Fmaj9 Cadd9 Dm9 Bbmaj9 | Gm9 Bbmaj9 Cadd9 Asus4` — arpegio amplio en registro agudo, bombo sincopado, ticks a 16avos, doble campana y **melodía cantante** en notas blancas.
- **Arpegio de cristal**: corcheas con patrón por sección, paneo alterno, eco con puntillo y reverberación de catedral (convolución con ruido).
- **Scheduler auto-corregido**: cada corchea se programa respecto al reloj de audio actual y al tiempo visual, así que aunque la pestaña se oculte, baje el framerate o saltes con `←`/`→`, la música continúa indefinidamente sin desincronizarse.
- Pausar con `espacio` silencia y congela la música; al reanudar se re-ancla al tiempo visual. `←`/`→` re-anclan el scheduler al nuevo segundo. `?mute=1` desactiva el auto-arranque.

> En Shadertoy el shader es mudo: el audio vive en `preview.html`. Para Shadertoy hay una versión GLSL de la música en `sound.glsl` (pestaña *Sound*, `mainSound`).

## Usarlo en Shadertoy

1. Abre https://www.shadertoy.com/new
2. Borra el contenido de la pestaña **Image** y pega todo `shader.glsl`.
3. Pulsa compilar (▶). No usa `iMouse`, `iChannel` ni buffers.

## Constantes para tocar

| Constante | Qué controla |
|---|---|
| `Z` / `W` | periodo entre arcos y semiancho de la nave (proporciones del espacio) |
| `SUN_DIR` | dirección del eclipse (posición en el cielo y en el reflejo) |
| `T*1.5` en `beat` | tempo del pulso rítmico |
| `lanternColor` (`h = 0.80 + 0.26*sin(...)`) | recorrido de tonos: oro ↔ rosa/magenta ↔ violeta ↔ cian |
| `T*1.4` en `zc` | velocidad del paseo de cámara |
