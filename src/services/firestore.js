// Funciones para leer y escribir en Firestore. Las vistas usan estas y no repiten la lógica.
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '@/firebase'

// También las exportamos para quienes necesiten escribir por lotes sin importar
// desde firebase/firestore.
export {
  addDoc,
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
}

// Trae una colección ordenada por el campo indicado.
export async function listar(nombre, campo = 'createdAt') {
  const snap = await getDocs(query(collection(db, nombre), orderBy(campo)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// Como listar(), pero sin ordenar. Así no se pierden registros antiguos que no
// tienen `createdAt`.
export async function listarTodos(nombre) {
  const snap = await getDocs(collection(db, nombre))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// Crea un registro con id automático y le pone fecha de creación.
export async function crear(nombre, datos) {
  const ref = await addDoc(collection(db, nombre), {
    ...datos,
    createdAt: serverTimestamp(),
  })
  return ref.id
}

// Guarda con el id indicado sin borrar la fecha de creación.
export async function crearConId(nombre, id, datos) {
  await setDoc(doc(db, nombre, id), datos, { merge: true })
  return id
}

// Actualiza solo los campos que llegan en `datos`.
export async function actualizar(nombre, id, datos) {
  await updateDoc(doc(db, nombre, id), datos)
}

// Borra el registro indicado.
export async function eliminar(nombre, id) {
  await deleteDoc(doc(db, nombre, id))
}

// Devuelve un registro por su id, o null si ya no existe.
export async function obtener(nombre, id) {
  const snap = await getDoc(doc(db, nombre, id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}
