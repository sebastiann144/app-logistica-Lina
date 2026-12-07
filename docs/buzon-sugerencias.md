# Buzón de sugerencias para las políticas

## Resumen para dirección

Se dejó preparado el buzón de sugerencias para las políticas de logística:

- El visitante escribe **solo un texto**.
- No se le piden nombre, correo, tema ni ningún otro dato.
- La sugerencia queda guardada con la fecha.
- Solo el administrador puede verlas y eliminarlas.
- No se publican en el Muro Público.

El código ya está en la rama `dev`, pero **todavía no se ha desplegado** porque falta publicar las reglas de Firestore. Publicar la aplicación antes de cambiar las reglas podría dejar las sugerencias visibles para cualquier visitante.

**La decisión que se necesita:** autorizar el cambio de reglas de Firestore, que afecta inmediatamente a producción porque staging y producción comparten la misma base de datos.

---

## Por qué no se han cambiado las reglas de Firestore

Hay varios puntos delicados:

1. **Staging y producción comparten Firestore.**
   No son dos bases de datos separadas. La aplicación de pruebas y la de producción usan el mismo proyecto de Firebase y las mismas reglas. Si se publican reglas para staging, también cambian para producción en ese mismo momento.

2. **El archivo `firestore.rules` del repositorio no es el que está publicado.**
   El propio archivo advierte que fue copiado del repositorio original y que no refleja las reglas reales. Si se desplegara tal cual, se podrían abrir colecciones que hoy están protegidas.

3. **El Muro Público ya usa una sesión anónima.**
   Para que un visitante pueda ver el muro, la aplicación crea una sesión anónima de Firebase. Por eso una regla que diga solamente “usuario autenticado” no sirve para distinguir a Lina: todos los visitantes también están autenticados, aunque no tengan cuenta visible.

4. **El rol de la aplicación no protege la base de datos.**
   Que la bandeja esté oculta para quien no es administrador solo protege la pantalla. Cualquier persona con conocimientos técnicos podría abrir la consola del navegador e intentar consultar Firestore directamente. La seguridad real debe estar en las reglas.

5. **Las reglas actuales permiten leer y escribir todo a cualquier usuario autenticado.**
   La regla publicada hoy es un comodín:

   ```js
   match /{document=**} {
     allow read, write: if request.auth != null;
   }
   ```

   Como el Muro crea una sesión anónima, cualquier visitante entra en la categoría de “usuario autenticado”. Eso significa que hoy puede leer y escribir todas las colecciones.

   Por eso no basta con agregar un bloque específico para `sugerenciasPoliticas`: si el comodín sigue permitiendo todo, las reglas se suman y la sugerencia quedaría igual de abierta. Hay que excluir `sugerenciasPoliticas` de la regla general.

---

## Qué pasa si no se hace

Si se habilita el buzón sin cambiar las reglas actuales:

- Cualquier visitante podría **leer** las sugerencias.
- Cualquier visitante podría **crearlas, editarlas o borrarlas**.
- No se podría prometer que “solo Lina las ve”.
- Se perdería la privacidad de un espacio donde las personas pueden opinar sobre las políticas.

Esto no es solo un riesgo del buzón: las reglas actuales ya permiten que cualquier visitante lea y escriba **todas** las colecciones. El buzón haría más visible ese riesgo porque guardaría opiniones que deberían ser privadas.

Por eso el buzón queda **preparado pero no publicado** hasta que las reglas estén aprobadas y probadas.

---

## Qué se propone hacer

La colección se llamaría `sugerenciasPoliticas` y guardaría únicamente:

- `texto`: lo que escribe la persona.
- `createdAt`: la fecha y hora que pone Firestore automáticamente.

No se guarda nombre, correo, teléfono, tema ni identidad del visitante.

Como la regla actual es un comodín que permite todo, el cambio correcto no es solo agregar un bloque. Hay que reemplazar la regla general por una que excluya `sugerenciasPoliticas` y luego agregar el bloque específico.

### Reglas completas propuestas

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function esAdminSugerencias() {
      return request.auth != null
        && request.auth.token.email == 'operacionesclasealpha@gmail.com';
    }

    // Las demás colecciones siguen funcionando igual que hoy: cualquier usuario
    // autenticado, incluido el visitante anónimo, puede leer y escribir.
    match /{coleccion}/{documento=**} {
      allow read, write: if request.auth != null
        && coleccion != 'sugerenciasPoliticas';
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

      allow read, delete: if esAdminSugerencias();
    }
  }
}
```

Esta regla permite:

- Visitante anónimo: **crear** una sugerencia, no leer, no editar, no borrar.
- Lina: leer y eliminar.
- Cualquier otra persona: no puede leer ni borrar.
- Textos vacíos, demasiado cortos o con campos adicionales: se rechazan.
- Las demás colecciones siguen funcionando igual que hoy.

El archivo completo está en `docs/reglas-firestore-propuestas.txt`. Las reglas actuales quedaron respaldadas en `docs/reglas-firestore-actuales-2026-12-07.txt`.

---

## Cómo se publicaría con seguridad

1. Abrir Firebase Console → Firestore → Reglas.
2. Guardar una copia exacta de las reglas actuales con la fecha.
3. Reemplazar el contenido por el archivo `docs/reglas-firestore-propuestas.txt`.
4. Probar en el simulador de reglas (Rules Playground), sin escribir datos reales.
5. Publicar las reglas con una cuenta con permisos de Owner o Editor autorizada.
6. Verificar que:
   - un visitante anónimo puede crear una sugerencia;
   - un visitante anónimo no puede leer ni borrar la colección;
   - Lina sí puede leer y eliminar;
   - las demás colecciones siguen funcionando igual que antes.
7. Solo después de eso, desplegar la aplicación en staging.
8. Si algo falla, restaurar la copia de `docs/reglas-firestore-actuales-2026-12-07.txt`.

### Pruebas mínimas en el simulador

| Caso | Resultado esperado |
|---|---|
| Visitante anónimo crea un texto válido | Permitido |
| Visitante anónimo intenta leer sugerencias | Denegado |
| Visitante anónimo intenta editar una sugerencia | Denegado |
| Visitante anónimo intenta borrar una sugerencia | Denegado |
| Lina lee las sugerencias | Permitido |
| Lina elimina una sugerencia | Permitido |
| Texto vacío o de menos de 10 caracteres | Denegado |
| Envío con un campo extra | Denegado |
| Visitante anónimo lee una colección existente, por ejemplo `vehiculos` | Permitido, igual que hoy |
| Visitante anónimo escribe en una colección existente | Permitido, igual que hoy |
| Usuario sin sesión intenta leer | Denegado, igual que hoy |

No se crearán sugerencias de prueba en la base compartida. Las pruebas de reglas se hacen en el simulador y luego se valida con una sugerencia real.

---

## Impacto y riesgos

- **No se migran datos** ni se tocan registros antiguos.
- **No se cambian las políticas actuales** en esta fase.
- **No se toca RFID ni las vistas de inventario.**
- El cambio de reglas **afecta producción inmediatamente** porque la base es compartida.
- Una regla mal escrita podría bloquear lecturas o escrituras de la aplicación.
- La regla actual ya es muy abierta para todas las colecciones. Este cambio no la cierra; solo evita que el buzón herede esa apertura. Cerrar el resto sería una tarea aparte.
- Por eso se necesita respaldo, prueba en simulador y autorización explícita.

---

## Opciones para decidir

### Opción A — Autorizar el cambio de reglas (recomendada)

- Se respalda lo actual.
- Se reemplaza la regla general por la versión que excluye `sugerenciasPoliticas`.
- Se agrega el bloque específico del buzón.
- Se prueba en el simulador.
- Se publica en un horario acordado.
- Se despliega staging y luego producción.

Es la opción más directa. Las demás colecciones conservan el mismo comportamiento actual, pero el buzón queda separado.

### Opción B — Esperar a tener un Firebase separado para staging

- Se crea otro proyecto de Firebase solo para pruebas.
- Se separan las bases de datos.
- Se puede probar sin afectar producción.
- Es más seguro a largo plazo, pero requiere más trabajo y configuración.

### Opción C — No habilitar el buzón por ahora

- El código queda preparado, pero la función no se publica.
- No se toca ninguna regla.
- Las políticas siguen fijas y sin buzón.

---

## Pendientes

- Publicar las reglas de Firestore del buzón con autorización.
- Desplegar el buzón en staging después de publicar las reglas.
- Validar con Lina que las sugerencias solo las vea ella.
- Más adelante: mover el texto de las políticas a Firestore para que Lina pueda editarlas sin un despliegue.
- No desplegar reglas desde el archivo actual del repositorio sin antes compararlo con las reglas reales.

---

## Datos técnicos

- Colección: `sugerenciasPoliticas`
- Campos guardados: `texto`, `createdAt`
- Lectura y eliminación: solo `operacionesclasealpha@gmail.com`
- Creación: cualquier visitante con sesión, incluida la sesión anónima del Muro
- No se publica nada en el Muro
- No se agrega la colección al store global de datos, para que los visitantes no intenten leerla
- Reglas actuales respaldadas en `docs/reglas-firestore-actuales-2026-12-07.txt`
- Reglas propuestas en `docs/reglas-firestore-propuestas.txt`
