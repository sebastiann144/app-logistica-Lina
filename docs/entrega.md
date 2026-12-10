# Entrega del proyecto · Clase Alpha

## Estado actual

- Rama de trabajo: `dev`.
- Último cambio relevante: actualización en tiempo real de Inicio y notificaciones, reservas antiguas visibles y préstamos de carros agrupados por mes; staging desplegado.
- `main` queda intacta hasta validación.
- Staging desplegado en: `https://clase-alpha-dev.web.app`
- Producción (sin tocar): `https://prestamo-revision--carro-alpha.web.app`
- Reglas de Firestore del buzón y de las políticas publicadas; staging con el buzón, la revisión de sugerencias, la edición y el orden de políticas desplegado.
- `npm run lint` y `npm run build` pasan.
- No se migraron datos de Firestore; los registros viejos se conservan.

## Cambios recientes

- Checklist rehecho como hoja física por canasta/operario: sin códigos, sin Conductor, sin vehículo/dirección/responsable del conjunto.
- Sonido identificado por color; Grabación por número 1-8; una firma por parada.
- Elementos fijos (“números rojos”) marcados por servicio.
- Vencimiento a 4 días; hoja vencida se abre en blanco.
- Trazabilidad por referencia, exportar CSV e imprimir.
- Muro público: selector de vehículos visible para visitantes.
- Buzón de sugerencias: Lina puede revisar el texto original, corregirlo con vista previa antes de publicarlo, o eliminar la sugerencia desde Inicio.
- Políticas del Muro: las 8 base, las aprobadas y las nuevas se guardan en `politicasOperaciones`; solo Lina puede crearlas, editarlas, ordenarlas con flechas o eliminarlas desde el Muro.
- Préstamos: al registrar hora de entrada queda `Devuelto` automáticamente (Prestamo Carros y Muro).
- Inicio, el menú y el buzón se actualizan en tiempo real: una reserva o sugerencia nueva aparece sin recargar la página.
- Las reservas y préstamos antiguos sin `createdAt` ya no quedan fuera de las listas ni de las alertas.
- Préstamo de carros mantiene el ancho habitual y agrupa reservas y préstamos por mes en tarjetas que se abren y cierran.

## Validar en local

```powershell
cd C:\Users\sebas\app-logistica-Lina
git switch dev
git pull origin dev
npm install
npm run lint
npm run build
npm run dev
```

Abrir `http://localhost:5173/`.

## Despliegue (solo hosting)

La CLI no está instalada globalmente; usar `npx`:

```powershell
npx firebase-tools@latest login
npx firebase-tools@latest use prestamo-revision--carro-alpha
```

### Staging (por defecto)

```powershell
npm run build
npx firebase-tools@latest deploy --only hosting:dev -m "Mensaje"
```

URLs:
- `https://clase-alpha-dev.web.app`
- `https://clase-alpha-dev.firebaseapp.com`

### Producción (solo con autorización explícita)

```powershell
npm run build
npx firebase-tools@latest deploy --only hosting:prod -m "Mensaje"
```

URLs:
- `https://prestamo-revision--carro-alpha.web.app`
- `https://prestamo-revision--carro-alpha.firebaseapp.com`

> **Importante:** no ejecutar `firebase deploy --only hosting` sin `:dev` o `:prod`, porque desplegaría en ambos targets.
> Las reglas de Firestore del buzón ya están publicadas. Antes de volver a desplegarlas, comparar `firestore.rules` con las reglas reales y guardar respaldo.

## Verificación rápida en staging

- [ ] Muro público en incógnito: `+ Reservar` y `+ Registrar` muestran vehículo.
- [ ] Préstamo de carro: al poner hora de entrada queda `Devuelto` automáticamente.
- [ ] Login Admin.
- [ ] Checklist: Sonido pide color, Grabación pide 1-8.
- [ ] Checklist: una firma por parada, elementos fijos en rojo.
- [ ] Historial/Trazabilidad sin códigos.
- [ ] Hoja vencida se abre en blanco.
- [ ] Buzón: revisar una sugerencia, editar el texto y ver la vista previa antes de publicar.
- [ ] Muro: editar una política, subirla/bajarla con las flechas y eliminar con la X.
- [ ] Inicio: crear una reserva desde otra pestaña y verla aparecer sin recargar.
- [ ] Préstamo de carros: abrir y cerrar los meses de reservas y préstamos.
- [ ] Consola del navegador sin errores rojos.

## Rollback

Firebase Hosting conserva versiones anteriores:
Firebase Console → Hosting → Historial de versiones → **Rollback**.

El despliegue no toca Firestore.

## Pendientes

- Validación final de Lina en staging.
- Producción y merge a `main` solo tras aprobación.
- Notificaciones, reservas múltiples de invitados, fotos: diferidos.
- Guardar en Firestore las alertas ocultas de Inicio para que se compartan entre dispositivos. Por ahora se guardan solo en el navegador.
- Validar en staging con la cuenta real de Lina que puede revisar/editar/publicar sugerencias y crear/editar/ordenar/eliminar políticas.
- Probar un envío real desde el Muro.
- Autorizar y ejecutar el paso a producción.
- Las 8 políticas base ya se migraron a `politicasOperaciones`; el código solo conserva una copia de respaldo si Firestore falla.
- RFID: lo maneja otro equipo.
- No migrar los 10 registros viejos. Las reglas del buzón ya se publicaron; ver `docs/buzon-sugerencias.md` y el respaldo en `docs/reglas-firestore-actuales-2026-12-07.txt`.
