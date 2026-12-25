# Muñeco inflable · Salón de experimentación

Un tubo vertical de tela triangulada, abierto por arriba y por abajo, anclado
a un soplador. El aire entra por la base, empuja la pared hacia fuera y sube
por dentro, haciendo que el tubo se levante y baile como un muñeco inflable de
feria.

## Cómo ejecutarlo

Los módulos ES locales necesitan servirse por HTTP:

```bash
python -m http.server 8000 -d arquitectura
```

Abre `http://localhost:8000`.

## Controles

| Control | Qué hace |
|---------|----------|
| **¡Chorrazo!** (o tecla `G`) | Subida brusca del caudal de aire durante ~1 s (el tubo se pone tenso y se sacude) |
| **Pausa / Reanudar** (o `Espacio`) | Congela o reanuda la simulación (tela y medidor de aire) |
| **Reiniciar** (o `R`) | Devuelve el tubo a su posición inicial y limpia el chorrazo |
| **Radio** (0.18 – 0.60) | Radio del cilindro (reconstruye la malla y el soplador) |
| **Altura** (1.4 – 3.6) | Altura del tubo (reconstruye la malla) |
| **Resolución** (×0.5 – ×1.6) | Segmentos alrededor y filas de la retícula (reconstruye la malla) |
| **Aire del soplador** (0 – 1.5) | Caudal de aire: con 0 el tubo se desinfla y cae; con ~1 se mantiene de pie |
| **Baile / turbulencia** (×0 – ×2) | Intensidad del bamboleo lateral del chorro de aire |
| **Aire ahora** + barra | Caudal real instantáneo (soplador + pulsación + chorrazo) |
| **Arrastrar** | Orbita la cámara · **Rueda**: zoom |

Con **Aire = 0** el tubo se desploma sobre el soplador; al volver a subir el
aire se hincha y se levanta de nuevo. El borde superior, al estar abierto,
flamea libremente.

## Modelo físico

- **Integración de Verlet** con paso fijo de 1/120 s (hasta 4 subpasos por frame).
- **Malla**: retícula cilíndrica abierta por ambos extremos. Con la resolución
  por defecto: 24 segmentos alrededor × 16 filas → 408 nodos, 768 triángulos y
  1.176 aristas. El anillo base está anclado al soplador; el resto es libre.
- **Triángulos sólidos**: cada triángulo mantiene sus tres lados como
  restricciones rígidas de distancia.
- **Articulaciones**: entre triángulos vecinos, una restricción de flexión sobre
  los vértices opuestos de la arista compartida da cuerpo de tela.
- **Presión interna**: cada triángulo recibe una fuerza normal hacia fuera
  proporcional a la presión y a su área. La presión es proporcional al caudal de
  aire; las aristas rígidas hacen de “tela inextensible” que contiene el aire.
- **Chorro ascendente**: el aire que sube empuja todos los nodos hacia arriba
  (mayor que la gravedad cuando el soplador está a punto), de modo que el tubo
  se tensa y se levanta desde el soplador.
- **Baile**: fuerzas laterales oscilantes que dependen de la altura y del
  tiempo, más intensas cerca de la boca superior, que hacen ondular y doblar el
  tubo como un muñeco inflable.
- **Suelo**: colisión simple con fricción (el tubo desinflado reposa en el
  suelo).
- **Sin memoria de forma**: no hay ninguna fuerza que devuelva la tela a su
  forma original; solo actúan inercia, gravedad, restricciones y aire.

## Archivos

| Archivo | Contenido |
|---------|-----------|
| `index.html` | Estructura, importmap de Three.js y panel de control |
| `styles.css` | Estilos del panel, medidor de aire y aviso de pausa |
| `js/tube.js` | Geometría del tubo cilíndrico abierto triangulado |
| `js/cloth.js` | Motor Verlet de la tela, restricciones, presión y baile |
| `js/main.js` | Escena Three.js, soplador, UI, pausa y bucle principal |

## Para experimentar

En la consola del navegador, `window.salon` expone:

```js
salon.cloth.gravityY = -4.5      // más pesado
salon.cloth.pressureK = 7000     // más presión interna (más hinchado)
salon.cloth.updraftK = 6         // chorro ascendente más fuerte
salon.cloth.swayK = 12           // baila más
salon.triggerGust()              // ¡chorrazo!
salon.setPaused(true)            // pausa
salon.resetTube()                // reiniciar
salon.state                      // { radius, height, resolution, air, dance }
```
