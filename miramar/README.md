# Miramar 3D — versión web (GitHub Pages)

Visor 3D del entorno del Palacio de Miramar (Donostia / San Sebastián).

Esta carpeta contiene **solo el build estático mínimo** para publicar en GitHub Pages:

- `index.html`
- `assets/` (JS, CSS y fuentes)
- `data/` (datos del visor: terreno, mar, capas, ortofoto y modelos GLB)
- `preview.png` (miniatura para la portada del repositorio)

> `cad/` (DXF, 3DM, GLB y MDT ASCII, ~57 MB) **no se publica**: está en `.gitignore` y se conserva solo en local. Las descargas se retiraron del visor.

## URL prevista

https://asierai.github.io/miramar/

Las rutas del visor son relativas, por lo que funciona tanto en la raíz de un dominio como en la subcarpeta `/miramar/`.

## Probar en local

Desde la raíz del repositorio:

```powershell
python -m http.server 8030
```

Y abrir:

```text
http://localhost:8030/miramar/
```

## Datos y créditos

- LiDAR 2017 · GeoEuskadi / b5m (Gobierno Vasco)
- © colaboradores de OpenStreetMap · ODbL 1.0
- Ortofoto 2025 · b5m (Diputación Foral de Gipuzkoa) / Gobierno Vasco
- Modelo del palacio, MDT, CAD, GLB y visor: elaboración propia · Miramar 3D

El proyecto completo (fuentes, pipeline, memoria técnica y capturas) está en el proyecto de trabajo `arquitectura/miramar`.
