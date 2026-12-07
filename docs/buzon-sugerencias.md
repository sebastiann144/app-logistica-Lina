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

5. **Las reglas actuales podrían permitir más de lo que parece.**
   Si se crea la colección de sugerencias sin reglas específicas, cualquier visitante con sesión anónima podría leerlas. Dependiendo de la regla de escritura vigente, también podría modificarlas o borrarlas.

---

## Qué pasa si no se hace

Si se habilita el buzón sin cambiar las reglas:

- Las sugerencias **no quedarían privadas**.
- Cualquier visitante podría intentar leerlas desde la consola del navegador.
- Si la regla actual permite escribir en cualquier colección, también podría alterarlas o eliminarlas.
- No se podría prometer que “solo Lina las ve”.
- Se perdería la confianza en el buzón como espacio para opinar sobre las políticas.

Por eso el buzón queda **preparado pero no publicado** hasta que las reglas estén aprobadas y probadas.

---

## Qué se propone hacer

Agregar un bloque nuevo a las reglas reales de Firestore, sin tocar las colecciones existentes.

La colección se llamaría `sugerenciasPoliticas` y guardaría únicamente:

- `texto`: lo que escribe la persona.
- `createdAt`: la fecha y hora que pone Firestore automáticamente.

No se guarda nombre, correo, teléfono, tema ni identidad del visitante.

### Regla propuesta

```js
function esAdmin() {
  return request.auth != null
    && request.auth.token.email == 'operacionesclasealpha@gmail.com';
}

match /sugerenciasPoliticas/{id} {
  // Cualquier visitante con sesión, incluida la anónima, puede enviar.
  allow create: if request.auth != null
    && request.resource.data.keys().hasOnly(['texto', 'createdAt'])
    && request.resource.data.texto is string
    && request.resource.data.texto.size() >= 10
    && request.resource.data.texto.size() <= 1500
    && request.resource.data.createdAt == request.time;

  // Leer y eliminar: solo Lina.
  allow read, delete: if esAdmin();
}
```

Esta regla permite:

- Visitante anónimo: **crear**, no leer, no editar, no borrar.
- Lina: leer y eliminar.
- Cualquier otra persona: no puede leer ni borrar.
- Textos vacíos, demasiado cortos o con campos adicionales: se rechazan.

---

## Cómo se publicaría con seguridad

1. Abrir Firebase Console → Firestore → Reglas.
2. Copiar las reglas reales actuales y guardar una copia de respaldo con la fecha.
3. Agregar solamente el bloque de `sugerenciasPoliticas` a esa copia.
4. Probar en el simulador de reglas (Rules Playground), sin escribir datos reales.
5. Publicar las reglas con una cuenta con permisos de Owner o Editor autorizada.
6. Verificar que:
   - un visitante anónimo puede crear una sugerencia;
   - un visitante anónimo no puede leer la colección;
   - Lina sí puede leer y eliminar.
7. Solo después de eso, desplegar la aplicación en staging.
8. Si algo falla, restaurar la copia de las reglas anteriores.

### Pruebas mínimas en el simulador

| Caso | Resultado esperado |
|---|---|
| Visitante anónimo crea un texto válido | Permitido |
| Visitante anónimo intenta leer | Denegado |
| Visitante anónimo intenta borrar | Denegado |
| Lina lee las sugerencias | Permitido |
| Lina elimina una sugerencia | Permitido |
| Texto vacío o de menos de 10 caracteres | Denegado |
| Envío con un campo extra | Denegado |

No se crearán sugerencias de prueba en la base compartida. Las pruebas de reglas se hacen en el simulador y luego se valida con una sugerencia real.

---

## Impacto y riesgos

- **No se migran datos** ni se tocan registros antiguos.
- **No se cambian las políticas actuales** en esta fase.
- **No se toca RFID ni las vistas de inventario.**
- El cambio de reglas **afecta producción inmediatamente** porque la base es compartida.
- Una regla mal escrita podría bloquear lecturas o escrituras de la aplicación.
- Por eso se necesita respaldo, prueba en simulador y autorización explícita.

---

## Opciones para decidir

### Opción A — Autorizar el cambio de reglas (recomendada)

- Se respalda lo actual.
- Se agrega solo el bloque del buzón.
- Se prueba en el simulador.
- Se publica en un horario acordado.
- Se despliega staging y luego producción.

Es la opción más directa y mantiene el resto de la aplicación igual.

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
