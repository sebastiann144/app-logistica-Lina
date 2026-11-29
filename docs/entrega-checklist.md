# Entrega Checklist · Clase Alpha

Guía breve para revisar el módulo de checklist en la rama `dev`.

## Acceso rápido

- Repo: `https://github.com/sebastiann144/app-logistica-Lina`
- Rama: `dev`
- Staging: `https://clase-alpha-dev.web.app`

## Correr en local

```powershell
git clone https://github.com/sebastiann144/app-logistica-Lina.git
cd app-logistica-Lina
git switch dev
npm install
npm run dev
```

Abrir `http://localhost:5173/`.

## Archivos principales del checklist

- `src/views/ChecklistDespachoView.vue` — pantalla principal: hoja, paradas, firmas, historial, trazabilidad.
- `src/utils/checklistPlantillas.js` — plantillas por servicio, elementos fijos, consumibles y vencimiento.
- `src/components/checklist/ItemsChecklist.vue` — tabla Enviado/Recibido/Devuelto.
- `src/services/checklistFirestore.js` — guardado de rutas y movimientos en Firestore.

Archivos relacionados:

- `src/router/index.js` — ruta `/checklist-despacho`.
- `src/nav.js` — ítem del menú.
- `src/stores/auth.js` — permisos.
- `src/views/HomeView.vue` — resumen/alertas.

## Reglas de negocio

- Hoja física por canasta; guía al operario.
- Un operario responsable por parada; una sola firma (nombre, hora, dibujo).
- Sin códigos de equipos y sin rol Conductor.
- Sonido se identifica por color; Grabación por número 1-8.
- Elementos fijos (“números rojos”) marcados en rojo.
- Consumibles permiten diferencia con observación.
- Diferencias no consumibles requieren observación.
- Vencimiento a 4 días desde la fecha; al abrir una hoja vencida se limpia y sale en blanco.
- Trazabilidad por referencia del elemento.

## Commits clave

- `3c2b272` — checklist como hoja física por operario, sin códigos ni Conductor.
- `280d0e3` — targets de Hosting `prod` / `dev`.
- `1b01825` — fix selector de vehículos para visitantes en muro.
- `cc2be85` — estado de préstamo manual (luego corregido).
- `9624626` — devolución automática al registrar hora de entrada.

## Ver diff del checklist

```powershell
git diff a9e808f..9624626 -- src/views/ChecklistDespachoView.vue src/utils/checklistPlantillas.js src/components/checklist/ItemsChecklist.vue src/services/checklistFirestore.js
```

## Despliegue

Solo staging, salvo instrucción explícita de producción:

```powershell
npm run build
npx firebase-tools@latest deploy --only hosting:dev -m "Mensaje"
```

No usar `--only hosting` sin target. No desplegar reglas de Firestore.
