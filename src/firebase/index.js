// Punto único de conexión con Firebase. Todas las pantallas comparten la misma
// sesión y base de datos.
import { initializeApp } from 'firebase/app'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth'
import { firebaseConfig } from './config'

export const app = initializeApp(firebaseConfig)

// Guardamos una copia local para seguir diligenciando el checklist sin red; los
// cambios se envían al volver la conexión.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
export const auth = getAuth(app)

// Mantiene la sesión abierta al recargar o cerrar el navegador.
setPersistence(auth, browserLocalPersistence).catch(() => {})

export * from './config'
