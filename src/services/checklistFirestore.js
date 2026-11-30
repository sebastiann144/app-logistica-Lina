// Guarda las hojas de checklist y sus movimientos.
// Los elementos se identifican por su referencia, no por códigos.
// Las rutas van en `checklistRutas` y los movimientos en otra colección,
// para ver el historial de un equipo sin recorrer todas las rutas.
// Si no hay red, Firestore encola los cambios y el operario puede seguir trabajando.
import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from '@/services/firestore'
import { db } from '@/firebase'

const COLECCION_RUTAS = 'checklistRutas'
const COLECCION_MOVIMIENTOS = 'movimientosEquipo'

function desdeFirestore(snap) {
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export async function listarRutas() {
  const snap = await getDocs(collection(db, COLECCION_RUTAS))
  return desdeFirestore(snap).sort((a, b) =>
    String(b.fecha || '').localeCompare(String(a.fecha || '')),
  )
}

// Guarda la ruta completa. El id se genera acá para usarlo en los movimientos
// antes de que Firestore asigne uno automático.
export async function guardarRuta(ruta) {
  const datos = { ...ruta, actualizadoEn: serverTimestamp() }
  delete datos.id
  if (!ruta.id) {
    const referencia = doc(collection(db, COLECCION_RUTAS))
    await setDoc(referencia, { ...datos, creadoEn: serverTimestamp() })
    return referencia.id
  }
  await setDoc(doc(db, COLECCION_RUTAS, ruta.id), datos, { merge: true })
  return ruta.id
}

export async function registrarMovimientos(rutaId, movimientos) {
  if (!movimientos.length) return
  const batch = writeBatch(db)
  movimientos.forEach((mov, index) => {
    const referencia = doc(collection(db, COLECCION_MOVIMIENTOS))
    batch.set(referencia, {
      ...mov,
      rutaId,
      creadoEn: serverTimestamp(),
      secuencia: index + 1,
    })
  })
  await batch.commit()
}

export async function listarMovimientos() {
  const snap = await getDocs(collection(db, COLECCION_MOVIMIENTOS))
  return desdeFirestore(snap).sort((a, b) =>
    String(a.creadoEn?.toMillis?.() || a.fechaHora || '').localeCompare(
      String(b.creadoEn?.toMillis?.() || b.fechaHora || ''),
    ),
  )
}

export function fechaHoraLocal() {
  const ahora = new Date()
  return {
    fecha: ahora.toISOString().slice(0, 10),
    hora: ahora.toTimeString().slice(0, 5),
    fechaHora: ahora.toISOString(),
  }
}
