# Buzón de sugerencias y políticas del Muro

## Resumen para dirección

Se implementó el buzón de sugerencias para las políticas de logística:

- El visitante escribe **solo un texto**.
- No se le piden nombre, correo, tema ni ningún otro dato.
- La sugerencia queda guardada con la fecha.
- Solo el administrador puede verlas y eliminarlas.
- No se publican automáticamente: solo cuando Lina las aprueba.

**Estado actual:** las reglas de Firestore ya se publicaron y el buzón con la revisión, edición y orden de políticas ya está desplegado en staging.

- Staging: `https://clase-alpha-dev.web.app/muro-publico`
- Producción: **todavía no se ha tocado**.
- Las reglas afectan a producción de inmediato porque staging y producción comparten la misma base de datos.

**La decisión pendiente:** validar el buzón y la aprobación/creación de políticas en staging, y autorizar el paso a producción.

### Cómo funciona ahora

- En Inicio, Lina puede **revisar** o **eliminar** cada sugerencia.
- Revisar muestra el texto original y una versión editable con vista previa; al publicar, el texto corregido pasa a `politicasOperaciones` y la sugerencia se elimina en un solo paso.
- Las políticas aprobadas aparecen en el Muro junto a las políticas existentes.
- Lina también puede crear políticas nuevas desde Inicio o desde el Muro con el botón **+ Nueva política**.
- En el Muro, Lina puede **editar** el texto de una política, cambiar su orden con las flechas **↑/↓** y eliminarla con la **X**.
- Las políticas conservan un orden manual; las nuevas se agregan al final.
- Los visitantes pueden seguir enviando sugerencias, pero no pueden publicar, modificar, ordenar ni eliminar políticas.

---

## Por qué era necesario cambiar las reglas de Firestore

Hay varios puntos delicados:

1. **Staging y producción comparten Firestore.**
   No son dos bases de datos separadas. La aplicación de pruebas y la de producción usan el mismo proyecto de Firebase y las mismas reglas. Si se publican reglas para staging, también cambian para producción en ese mismo momento.

2. **El archivo `firestore.rules` del repositorio no reflejaba lo publicado.**
   El archivo anterior era una copia vieja y peligrosa. Antes de publicar se respaldaron las reglas reales y el archivo del repositorio se actualizó con las reglas que quedaron publicadas.

3. **El Muro Público ya usa una sesión anónima.**
   Para que un visitante pueda ver el muro, la aplicación crea una sesión anónima de Firebase. Por eso una regla que diga solamente “usuario autenticado” no sirve para distinguir a Lina: todos los visitantes también están autenticados, aunque no tengan cuenta visible.

4. **El rol de la aplicación no protege la base de datos.**
   Que la bandeja esté oculta para quien no es administrador solo protege la pantalla. Cualquier persona con conocimientos técnicos podría abrir la consola del navegador e intentar consultar Firestore directamente. La seguridad real debe estar en las reglas.

5. **Las reglas que estaban publicadas permitían leer y escribir todo a cualquier usuario autenticado.**
   La regla anterior era un comodín:

   ```js
   match /{document=**} {
     allow read, write: if request.auth != null;
   }
   ```

   Como el Muro crea una sesión anónima, cualquier visitante entra en la categoría de “usuario autenticado”. Eso significaba que podía leer y escribir todas las colecciones.

   Por eso no basta con agregar un bloque específico para `sugerenciasPoliticas`: si el comodín sigue permitiendo todo, las reglas se suman y la sugerencia quedaría igual de abierta. Hay que excluir `sugerenciasPoliticas` de la regla general.

---

## Qué habría pasado si se habilitaba sin cambiar las reglas

- Cualquier visitante podría **leer** las sugerencias.
- Cualquier visitante podría **crearlas, editarlas o borrarlas**.
- No se podría prometer que “solo Lina las ve”.
- Se perdería la privacidad de un espacio donde las personas pueden opinar sobre las políticas.

Esto no era solo un riesgo del buzón: las reglas anteriores permitían que cualquier visitante leyera y escribiera **todas** las colecciones. El buzón habría hecho más visible ese riesgo porque guardaría opiniones que deberían ser privadas.

Por eso primero se publicaron las reglas y solo después se desplegó staging.

---

## Qué se hizo

La colección se llamaría `sugerenciasPoliticas` y guardaría únicamente:

- `texto`: lo que escribe la persona.
- `createdAt`: la fecha y hora que pone Firestore automáticamente.

No se guarda nombre, correo, teléfono, tema ni identidad del visitante.

Como la regla general es un comodín que permite todo, el cambio correcto no es solo agregar bloques. Hay que reemplazarla por una que excluya `sugerenciasPoliticas` y `politicasOperaciones`, y luego agregar los bloques específicos.

### Reglas publicadas

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function esAdminOperaciones() {
      return request.auth != null
        && request.auth.token.email == 'operacionesclasealpha@gmail.com';
    }

    // Las demás colecciones siguen funcionando igual que hoy: cualquier usuario
    // autenticado, incluido el visitante anónimo, puede leer y escribir.
    match /{coleccion}/{documento=**} {
      allow read, write: if request.auth != null
        && coleccion != 'sugerenciasPoliticas'
        && coleccion != 'politicasOperaciones';
    }

    // Buzón de sugerencias: solo texto y fecha. El visitante puede crear;
    // Lina puede leer y eliminar. Nadie puede editar.
    match /sugerenciasPoliticas/{sugerencia} {
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['texto', 'createdAt'])
        && request.resource.data.texto is string
        && request.resource.data.texto.size() >= 10
        && request.resource.data.texto.size() <= 1500
        && request.resource.data.createdAt == request.time;

      allow read, delete: if esAdminOperaciones();
    }

    // Políticas publicadas en el Muro. Todos pueden leerlas; solo Lina
    // puede crearlas, editarlas o eliminarlas.
    match /politicasOperaciones/{politica} {
      allow read: if true;

      allow create: if esAdminOperaciones()
        && request.resource.data.keys().hasOnly(['texto', 'createdAt', 'orden'])
        && request.resource.data.texto is string
        && request.resource.data.texto.size() >= 10
        && request.resource.data.texto.size() <= 1500
        && request.resource.data.createdAt == request.time
        && (
          !request.resource.data.keys().hasAny(['orden'])
          || (request.resource.data.orden is int && request.resource.data.orden > 0)
        );

      allow update: if esAdminOperaciones()
        && request.resource.data.texto is string
        && request.resource.data.texto.size() >= 10
        && request.resource.data.texto.size() <= 1500
        && (
          !request.resource.data.keys().hasAny(['orden'])
          || (request.resource.data.orden is int && request.resource.data.orden > 0)
        );

      allow delete: if esAdminOperaciones();
    }
  }
}
```

Estas reglas permiten:

- Visitante anónimo: **crear** una sugerencia, no leer, no editar, no borrar.
- Visitante anónimo: **leer** las políticas publicadas.
- Lina: leer y eliminar sugerencias; crear, editar y eliminar políticas.
- Cualquier otra persona: no puede leer sugerencias ni modificar políticas.
- Textos vacíos, demasiado cortos o con campos adicionales: se rechazan.
- Las demás colecciones siguen funcionando igual que hoy.

El archivo completo quedó en `docs/reglas-firestore-propuestas.txt` y también en `firestore.rules`. Las reglas que estaban publicadas antes del cambio quedaron respaldadas en `docs/reglas-firestore-actuales-2026-12-07.txt`.

---

## Qué se publicó y cómo se verificó

1. Se guardó una copia exacta de las reglas que estaban publicadas.
2. Se reemplazó `firestore.rules` por la versión que excluye `sugerenciasPoliticas` y `politicasOperaciones`.
3. Firebase compiló las reglas correctamente y las publicó en el proyecto compartido.
4. Se desplegó staging con `--only hosting:dev`.
5. Se probó con una sesión anónima real, sin escribir datos:
   - sin sesión, leer `vehiculos`: **denegado** (igual que antes);
   - con sesión anónima, leer `vehiculos`: **permitido** (igual que antes);
   - con sesión anónima, leer `sugerenciasPoliticas`: **denegado**;
   - sin sesión, leer `sugerenciasPoliticas`: **denegado**;
   - sin sesión, leer `politicasOperaciones`: **permitido** (contenido público).

### Pruebas pendientes

| Caso | Resultado esperado |
|---|---|
| Visitante anónimo crea un texto válido | Permitido |
| Visitante anónimo intenta editar una sugerencia | Denegado |
| Visitante anónimo intenta borrar una sugerencia | Denegado |
| Lina lee las sugerencias | Permitido |
| Lina revisa, corrige y publica una sugerencia | Crea la política con el texto editado y borra la sugerencia |
| Lina elimina una sugerencia | Permitido |
| Lina crea una política desde Inicio o el Muro | Permitido |
| Lina edita una política publicada | Permitido |
| Lina sube o baja una política | Permitido |
| Lina elimina una política desde el Muro | Permitido |
| Visitante anónimo intenta crear una política | Denegado |
| Visitante anónimo intenta eliminar una política | Denegado |
| Texto vacío o de menos de 10 caracteres | Denegado |
| Envío con un campo extra | Denegado |

No se crearon sugerencias ni políticas de prueba en la base compartida. Las 8 políticas base se migraron como datos reales para poder eliminarlas desde el Muro y se les asignó un orden inicial. Falta validar con la cuenta real de Lina que puede revisar, editar, ordenar, eliminar y crear.

---

## Impacto y riesgos

- **No se migran datos** ni se tocan registros antiguos.
- **No se cambian las políticas actuales** en esta fase.
- **No se toca RFID ni las vistas de inventario.**
- El cambio de reglas **afecta producción inmediatamente** porque la base es compartida.
- Una regla mal escrita podría bloquear lecturas o escrituras de la aplicación.
- La regla anterior era muy abierta para todas las colecciones. Este cambio no la cierra; solo evita que el buzón herede esa apertura. Cerrar el resto sería una tarea aparte.
- El cambio se hizo con respaldo, compilación validada por Firebase y pruebas reales de lectura con sesión anónima.

---

## Decisión tomada

Se eligió la opción de cambiar las reglas y desplegar primero en staging:

- Se respaldaron las reglas anteriores.
- Se reemplazó la regla general por la versión que excluye `sugerenciasPoliticas`.
- Se agregó el bloque específico del buzón.
- Firebase validó y publicó las reglas.
- Se desplegó staging.
- Producción queda pendiente de aprobación.

A futuro sigue siendo recomendable separar staging y producción en proyectos de Firebase distintos. Eso permitiría probar reglas sin afectar la base real.

---

## Pendientes

- Validar en staging con la cuenta real de Lina que puede aprobar/eliminar sugerencias y crear/eliminar políticas.
- Probar un envío real desde el Muro.
- Autorizar y ejecutar el paso a producción.
- Mantener `firestore.rules` sincronizado con lo publicado.
- Evaluar un proyecto de Firebase separado para staging.

---

## Datos técnicos

- Colección del buzón: `sugerenciasPoliticas`
- Campos del buzón: `texto`, `createdAt`
- Lectura y eliminación del buzón: solo `operacionesclasealpha@gmail.com`
- Creación del buzón: cualquier visitante con sesión, incluida la sesión anónima del Muro
- Al revisar y publicar, el texto corregido pasa a `politicasOperaciones` y la sugerencia se elimina en un lote.
- Colección de políticas publicadas: `politicasOperaciones`
- Campos de políticas: `texto`, `createdAt`, `orden` y `updatedAt` cuando se edita.
- Lectura de políticas: pública, para que se vean en el Muro.
- Creación, edición, orden y eliminación de políticas: solo `operacionesclasealpha@gmail.com`
- Si algún día cambia `VITE_ADMIN_EMAIL`, hay que actualizar el correo en `firestore.rules`.
- Las 8 políticas base se migraron a `politicasOperaciones` para que Lina también pueda eliminarlas.
- El código conserva una copia de las 8 políticas base solo como respaldo si Firestore no responde.
- Las sugerencias no se publican automáticamente: solo cuando Lina las aprueba.
- Reglas publicadas en Firestore y en `firestore.rules`
- Reglas anteriores respaldadas en `docs/reglas-firestore-actuales-2026-12-07.txt`
- Archivo de referencia de las reglas publicadas en `docs/reglas-firestore-propuestas.txt`
