// Datos de Firestore compartidos por todas las pantallas.
// Se cargan al iniciar para que las vistas los lean sin volver a consultar la nube.
// Firestore manda: en localStorage solo se guardan borradores de formularios.
import { ref } from 'vue'
import { defineStore } from 'pinia'
import { collection, db, listarTodos, onSnapshot } from '@/services/firestore'
import { normalizarInventario } from '@/utils/inventario'

export const COLECCIONES = [
  'vehiculos',
  'mantenimientos',
  'gasolina',
  'liquidos',
  'permisos',
  'revisionGas',
  'soat',
  'kilometraje',
  'prestamos',
  'reservas',
  'equipos',
  'reservasEquipos',
  'inventario',
  // Checklist de Despacho guarda sus rutas aquí.
  'checklistDespachoRutas',
  // Rutas con paradas y seguimiento.
  'checklistRutas',
]

export const useDatosStore = defineStore('datos', () => {
  const vehiculos = ref([])
  const mantenimientos = ref([])
  const gasolina = ref([])
  const liquidos = ref([])
  const permisos = ref([])
  const revisionGas = ref([])
  const soat = ref([])
  const kilometraje = ref([])
  const prestamos = ref([])
  const reservas = ref([])
  const equipos = ref([])
  const reservasEquipos = ref([])
  const inventario = ref([])
  const checklistDespachoRutas = ref([])
  const checklistRutas = ref([])

  const cargando = ref(false)
  // Se enciende al terminar el primer intento, incluso si hubo error. Así las
  // vistas no muestran "sin datos" mientras todavía está cargando.
  const cargado = ref(false)
  const error = ref('')

  // Permite acceder a una colección por su nombre.
  const refs = {
    vehiculos,
    mantenimientos,
    gasolina,
    liquidos,
    permisos,
    revisionGas,
    soat,
    kilometraje,
    prestamos,
    reservas,
    equipos,
    reservasEquipos,
    inventario,
    checklistDespachoRutas,
    checklistRutas,
  }

  function toma(nombre) {
    return refs[nombre] || null
  }

  // Las colecciones del checklist se dejan tal como llegan; el resto se ordena
  // por fecha de creación, pero sin descartar registros antiguos sin fecha.
  const SIN_ORDENAR = ['checklistDespachoRutas', 'checklistRutas']

  function milisegundosFecha(valor) {
    if (!valor) return 0
    if (typeof valor.toMillis === 'function') return valor.toMillis()
    if (typeof valor.seconds === 'number') return valor.seconds * 1000
    const fecha = new Date(valor)
    return Number.isNaN(fecha.getTime()) ? 0 : fecha.getTime()
  }

  function ordenarColeccion(lista) {
    return [...lista].sort((a, b) => {
      const diferencia = milisegundosFecha(a.createdAt) - milisegundosFecha(b.createdAt)
      if (diferencia !== 0) return diferencia
      return String(a.id || '').localeCompare(String(b.id || ''))
    })
  }

  function prepararColeccion(nombre, lista) {
    return SIN_ORDENAR.includes(nombre) ? lista : ordenarColeccion(lista)
  }

  // Se leen todos los documentos, no solo los que tienen `createdAt`, para que
  // reservas y préstamos antiguos también aparezcan en Inicio y en las alertas.
  async function cargarColeccion(nombre) {
    return prepararColeccion(nombre, await listarTodos(nombre))
  }

  function aplicar(nombre, arr) {
    const r = toma(nombre)
    if (!r) return
    r.value = nombre === 'inventario' ? arr.map(normalizarInventario) : arr
  }

  // Recarga una sola colección después de crear, editar o borrar algo.
  async function recargar(nombre) {
    try {
      aplicar(nombre, await cargarColeccion(nombre))
    } catch (e) {
      console.warn(`No se pudo recargar ${nombre}`, e)
    }
  }

  async function recargarVarias(nombres) {
    await Promise.all(nombres.map((n) => recargar(n)))
  }

  // Escuchas en tiempo real: si otra persona crea una reserva o si cambia un
  // dato que genera alertas, Inicio y el menú se actualizan sin recargar.
  const suscripciones = new Map()

  function detenerTiempoReal() {
    suscripciones.forEach((cancelar) => cancelar())
    suscripciones.clear()
  }

  function iniciarTiempoReal() {
    if (suscripciones.size) return

    COLECCIONES.forEach((nombre) => {
      const cancelar = onSnapshot(
        collection(db, nombre),
        (snapshot) => {
          const lista = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
          aplicar(nombre, prepararColeccion(nombre, lista))
        },
        (e) => {
          console.warn(`No se pudo escuchar la coleccion "${nombre}"`, e)
        },
      )
      suscripciones.set(nombre, cancelar)
    })
  }

  async function cargarTodo() {
    detenerTiempoReal()
    cargando.value = true
    error.value = ''
    const resultados = await Promise.allSettled(COLECCIONES.map((n) => cargarColeccion(n)))
    resultados.forEach((res, i) => {
      const nombre = COLECCIONES[i]
      if (res.status === 'fulfilled') {
        aplicar(nombre, res.value)
      } else {
        console.warn(`No se pudo cargar la coleccion "${nombre}"`, res.reason)
        error.value = 'Algunos datos no se pudieron cargar. Revisa la conexión.'
      }
    })
    cargando.value = false
    cargado.value = true
    iniciarTiempoReal()
  }

  return {
    vehiculos,
    mantenimientos,
    gasolina,
    liquidos,
    permisos,
    revisionGas,
    soat,
    kilometraje,
    prestamos,
    reservas,
    equipos,
    reservasEquipos,
    inventario,
    checklistDespachoRutas,
    checklistRutas,
    cargando,
    cargado,
    error,
    toma,
    aplicar,
    recargar,
    recargarVarias,
    cargarTodo,
  }
})

