# Propuesta · TORRE TRABECULAR 01
### Rascacielos evolutivo generado por optimización topológica (FEM + BESO)

> Sustituye a la propuesta funicular descartada. Aquí no se cuelga ninguna cadena
> ni se invierte una bóveda: se construye un modelo de elementos finitos de una
> torre y se deja que el material **evolucione** hasta quedarse solo donde el
> esfuerzo lo necesita. La forma es el resultado de un cálculo, no de una
> intuición historicista.

---

## 0. Por qué se descarta el funicular

- Un funicular colgante es una técnica de 1898 (Gaudí/Isler). Es bonito, pero su
  vocabulario formal —arcos, bóvedas, catenarias— pertenece a la historia de la
  estereotomía y de la mampostería, no a la arquitectura computacional actual.
- La forma se decide en una sola condición (gravedad, compresión pura). Un
  edificio real contemporáneo trabaja con **múltiples casos de carga** (peso
  propio, sobrecarga de uso, viento o sismo), y su estructura es un problema de
  **distribución óptima de material**, no de una superficie mínima.

---

## 1. Investigación

### 1.1 Optimización topológica en arquitectura (la línea principal)

La optimización topológica (SIMP, ESO y su versión bidireccional **BESO**)
reparte material dentro de un volumen de diseño iterando análisis estructural y
eliminación/adición de elementos según su energía de deformación. En los últimos
años ha pasado del laberinto académico a proyectos de edificios reales:

- **Xiong'an Wings** (2023): aplicación real de BESO multi-material a la
  estructura de un edificio de gran voladizo; se sustituyó el diseño previo de
  ingenieros por un esqueleto más ligero y rígido.
  https://www.sciencedirect.com/science/article/pii/S0263822323009492
- **BESOLOGY** (Amir Goli, 2020): framework paramétrico que aplica BESO a las
  **celosías de arriostramiento exterior de torres**, generando sistemas
  estructurales eficientes y legibles arquitectónicamente a partir de viento +
  gravedad + análisis por elementos finitos.
  https://www.amirgoli.com/projects/project-3
- **Generalized topology optimization for architectural design** (Architectural
  Intelligence, Springer, 2022): panorama de ESO/BESO como generadores de forma
  arquitectónica inspirados en huesos, conchas y árboles.
  https://link.springer.com/article/10.1007/s44223-022-00003-y
- **Architectural Form Finding and Computational Design of Tall Building
  Applying Topology Optimization against Lateral Loads** (J. Architectural
  Engineering, ASCE, 2023): BESO sobre torres con cargas laterales, plantas,
  altura y fracción de material como entradas de proyecto.
  https://ascelibrary.org/doi/10.1061/JAEIED.AEENG-1380
- **Connecting architecture and engineering through structural topology
  optimization** (Princeton / Engineering Structures, 2014): antecedente
  metodológico de optimización como herramienta de diseño arquitectónico.
  https://paulinogroup.princeton.edu/journal_papers/2014/ES_14_ConnectingArchitectureAndEngineering.pdf

### 1.2 De dónde vienen las formas y cómo se fabrican hoy

- **Crecimiento y colonización del espacio**: algoritmos de ramificación
  (Runions et al., 2007) y su uso en columnas arbóreas y estructuras de soporte;
  los árboles y los huesos son optimizadores naturales de material.
  https://algorithmicbotany.org/papers/colonization.egwnp2007.pdf
- **ICD/ITKE Stuttgart (IntCDC)**: pabellones híbridos de madera y fibra de lino
  hilada sin molde (Hybrid Flax Pavilion 2024; ITECH Research Pavilion 2024),
  donde la geometría, el recorrido de fibras y la fabricación robótica se
  co-diseñan; el material solo existe donde la trayectoria de esfuerzos lo pide.
  https://www.itke.uni-stuttgart.de/research/built-projects/hybrid-flax-pavilion
  https://www.icd.uni-stuttgart.de/projects/itech-research-pavilion-2024
- **Celosías mínimas impresas en hormigón (TPMS / gyroid)**: el gyroid reparte
  tensiones en las tres direcciones y ya se imprime en hormigón a escala real;
  las envolventes con metamateriales funcionalmente graduados gradúan densidad y
  rigidez según el campo de esfuerzos.
  https://link.springer.com/article/10.1007/s41693-024-00124-y
  https://link.springer.com/article/10.1007/s44223-024-00068-x
- **Parametricismo** (Schumacher): el proyecto como red de dependencias y
  variación continua; sistemas de partículas y campos como primitivas.
  https://onlinelibrary.wiley.com/doi/10.1002/ad.912

### 1.3 Conclusión

La arquitectura computacional actual no consiste en encontrar una superficie
bonita bajo la gravedad, sino en **modelar la física de un edificio y dejar que
un algoritmo decida dónde va el material**. Eso es exactamente lo que vamos a
hacer visible y habitable en el navegador.

---

## 2. El edificio: TORRE TRABECULAR 01

**Tipología**: torre pública de oficinas/estudios, planta cuadrada o rectangular,
~18 plantas (paramétrico), zócalo abierto y plaza.

**Idea**: el edificio **es un hueso**. Un volumen de diseño prismático contiene
miles de barras candidatas; el algoritmo de optimización va eliminando las que
no trabajan y reforzando las que sí. El resultado es un **exoesqueleto
trabecular** de puntales y tirantes entrecruzados, con vacíos y patios donde no
hace falta estructura, forjados translúcidos y un núcleo de comunicaciones. No
hay dos configuraciones iguales: cambia el viento, la esbeltez o la fracción de
material y la torre muta.

**Imagen arquitectónica**
- Torre esbelta de ~60–120 m equivalentes; exoesqueleto de acero pintado hueso
  (o titanio claro) formado por tubos de espesor variable según su axil.
- Forjados como láminas translúcidas de vidrio/hormigón ligero entre plantas;
  núcleo vertical esmerilado; iluminación interior cálida que hace brillar la
  celosía desde dentro; zócalo acristalado y plaza de piedra.
- Donde el material desaparece aparecen terrazas, vacíos y un gran atrio
  intermedio: los huecos no se dibujan, **emergen del cálculo**.
- En pantalla: estudio oscuro, torre clara, mapa de axiles compresión/tracción
  opcional y barras descartadas como “fantasmas” tenues.

---

## 3. Pipeline físico-computacional

| Fase | Modelo | Física / Algoritmo | Resultado |
|------|--------|--------------------|-----------|
| **1. Dominio** | Prisma de torre: nx × nz × nz_plantas nodos; planta y esbeltez paramétricas | — | Volumen de diseño y nudos |
| **2. Ground structure** | Red densa de barras candidatas 3D (ejes, diagonales de cara y de cuerpo) | — | ~3.000–8.000 elementos candidatos |
| **3. Cargas** | Peso propio (masa por barra activa), sobrecarga de uso en plantas, viento lateral con perfil de altura y dirección | Casos de carga combinados | Vector de fuerzas nodales por caso |
| **4. FEM** | Celosía 3D de barras axiles: rigidez `k = EA/L`, ensamblaje matricial libre | Gradientes conjugados precondicionados (Jacobi); pocos ms por caso | Desplazamientos y axiles de cada barra |
| **5. Sensibilidad** | Energía de deformación de cada barra por caso, normalizada y ponderada | `αₑ = Σ wₖ · ½ · (EA/L) · (Δuₑₖ)²` | Ranking de eficiencia estructural |
| **6. BESO** | Actualización binaria: fuera las barras de menor sensibilidad; se pueden re-añadir las vecinas eficientes | Filtro espacial (tamaño mínimo de miembro), fracción de volumen objetivo, simetría opcional | Torre que evoluciona iteración a iteración |
| **7. Arquitectura** | Forjados, núcleo, zócalo, plaza, escala humana; grosor de barra ∝ axil | Render instanciado + luces + sombreado | Edificio habitable y visualmente impactante |

Detalles:

- **Múltiples casos de carga**: peso propio + sobrecarga (vertical) y viento
  lateral en X/Z (magnitud, perfil y dirección parametrizables). La sensibilidad
  es la suma ponderada de la energía de deformación normalizada de cada caso; así
  la torre se arriostra contra el vuelco además de aguantar su peso.
- **BESO**: se parte del 100 % de las barras y se va bajando la fracción de
  volumen hasta el objetivo (p. ej. 12–20 %) en ~60–120 iteraciones; en cada una
  se eliminan las barras inactivas de menor sensibilidad filtrada y se reactivan
  vecinas de alta sensibilidad (evita óptimos locales y permite “reparar”
  huecos). El filtro de radios garantiza un tamaño mínimo de miembro fabricable.
- **Estabilidad numérica**: los nodos sin ninguna barra activa se excluyen del
  sistema (rigidez de suelo mínima); precondicionador de Jacobi; tolerancia
  relativa en gradientes conjugados.
- **Grosor visual**: en la solución final el radio de cada tubo se escala con
  `sqrt(|N|)` (sección necesaria); se puede ver el axil por colores
  (compresión azul, tracción ámbar).
- **Arquitectura**: los nodos están en niveles de planta; los forjados se
  dibujan como losas translúcidas en esos niveles; el núcleo ocupa la columna
  central; el zócalo deja libres las plantas bajas. Las barras eliminadas pueden
  mostrarse en gris tenue para leer el proceso.
- **Animación**: cada iteración BESO actualiza las barras activas (crecen o se
  desvanecen en ~0,3 s). La torre “cristaliza” ante el usuario.

---

## 4. Parámetros e interacción

**Geometría de la torre**
- Plantas / altura (10–26 niveles)
- Módulos de planta (3×3 a 7×7) / esbeltez
- Resolución de la retícula vertical (subdivisiones por planta)

**Estructura y cargas**
- **Fracción de material objetivo** (5 %–35 %): más acero = torre más maciza; menos = encaje más extremo
- **Viento** (0–2) y **dirección del viento** (0–360°)
- **Sobrecarga de uso** (0–2)
- **Filtro / tamaño mínimo de miembro** (0.5–2.5)
- **Simetría** (X, Z, ninguna)
- Herramienta opcional: **carga puntual** haciendo clic sobre la torre (un cartel, una pasarela, una grúa) → el optimizador reorganiza el esqueleto alrededor

**Control de la evolución**
- **Evolucionar / Pausa** (congela iteraciones y animaciones)
- **Paso** (una iteración manual)
- **Reiniciar** (vuelve al dominio inicial)
- Toggles: barras fantasma, colorear por axil, forjados, núcleo, siluetas humanas
- Vistas: axonometría, alzado, contrapicado, planta, interior

**Lecturas**
- Generación actual / total, fracción de volumen, cumplimiento (compliance) y su
  descenso, axil máximo, deriva en coronación, nº de barras activas, peso
  estimado.

**UI**: mismo lenguaje sobrio del salón (panel vidrio oscuro a la izquierda,
botones ¡Evolucionar!/Pausa/Reiniciar, sliders agrupados, atajos Espacio y R).
El edificio ocupa el centro de la escena; una barra de progreso de iteraciones
muestra el avance.

---

## 5. Implementación prevista

**Stack**: HTML + CSS + JS ES modules, Three.js 0.166 por importmap, sin build.
Se entrega con lanzador local para que funcione sin peleas con `file://`.

**Módulos**

| Archivo | Responsabilidad |
|---------|-----------------|
| `js/domain.js` | Nudos, barras candidatas, simetría, plantas y niveles |
| `js/fem.js` | Rigidez de celosía 3D, cargas nodales, gradientes conjugados precondicionados |
| `js/beso.js` | Sensibilidades, filtro espacial, bucle de evolución BESO, métricas |
| `js/tower.js` | Interpretación arquitectónica: tubos por axil, forjados, núcleo, zócalo |
| `js/main.js` | Escena, materiales, luces, cámara, UI, estados, animación y bucle |
| `index.html`, `styles.css` | Interfaz |

**Rendimiento estimado**
- Ground structure de ~350–600 nudos y ~3.000–6.000 barras; 2–3 casos de carga;
  PCG (~150–300 iteraciones) → ~10–40 ms por caso; una iteración BESO cada 2–4
  frames; 60–100 iteraciones en 5–10 s.
- Render: `InstancedMesh` de cilindros de 8 caras para las barras activas;
  forjados y núcleo como mallas transparentes; sin postprocesado pesado.

**Fases**
1. **F1 — Núcleo físico**: dominio paramétrico, FEM, BESO, sliders de plantas /
   módulos / fracción / viento / filtro, barras instanciadas con animación de
   aparición, Evolucionar/Pausa/Paso/Reiniciar y métricas. Ya debe verse una
   torre-hueso impresionante.
2. **F2 — Edificio**: forjados, núcleo, zócalo/plaza, iluminación interior,
   escala humana, vistas, toggles de fantasmas y axiles, herramienta de carga
   puntual.
3. **F3 — Acabados**: mapa de esfuerzos, materiales (acero/hormigón/CLT),
   export OBJ/STL, guardado de configuración y posibles vistas interiores.

**Riesgos**
- Matriz mal condicionada o nudos aislados → rigidez de suelo mínima, exclusión
  de nudos sin barras activas, precondicionador de Jacobi, tolerancias.
- Formas pobres con viento nulo o fracción muy baja → mínimos y ayudas visuales;
  el usuario ve la evolución en vivo y corrige.
- Exceso de barras activas → tope de instancias y nivel de detalle adaptativo.

---

## 6. Referencias

1. Multi-material BESO aplicado a un edificio real (Xiong'an Wings), 2023:
   https://www.sciencedirect.com/science/article/pii/S0263822323009492
2. BESOLOGY — Parametric topology optimization de arriostramientos de torre:
   https://www.amirgoli.com/projects/project-3
3. Generalized topology optimization for architectural design, 2022:
   https://link.springer.com/article/10.1007/s44223-022-00003-y
4. Architectural form finding of tall buildings applying topology optimization
   against lateral loads, J. Arch. Eng. 2023:
   https://ascelibrary.org/doi/10.1061/JAEIED.AEENG-1380
5. Connecting architecture and engineering through structural topology
   optimization, 2014:
   https://paulinogroup.princeton.edu/journal_papers/2014/ES_14_ConnectingArchitectureAndEngineering.pdf
6. Runions et al., Modeling trees with a space colonization algorithm, 2007:
   https://algorithmicbotany.org/papers/colonization.egwnp2007.pdf
7. Hybrid Flax Pavilion (ICD/ITKE, 2024):
   https://www.itke.uni-stuttgart.de/research/built-projects/hybrid-flax-pavilion
8. ITECH Research Pavilion 2024 (ICD):
   https://www.icd.uni-stuttgart.de/projects/itech-research-pavilion-2024
9. Concrete gyroid: impresión 3D de gyroid en hormigón, 2024:
   https://link.springer.com/article/10.1007/s41693-024-00124-y
10. Algorithmic modeling of functionally graded metamaterials in 3D printed
    building envelopes, 2024:
    https://link.springer.com/article/10.1007/s44223-024-00068-x
11. Schumacher, Parametricism, AD 2009:
    https://onlinelibrary.wiley.com/doi/10.1002/ad.912
