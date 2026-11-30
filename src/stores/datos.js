// Datos de Firestore compartidos por todas las pantallas.
// Se cargan al iniciar para que las vistas los lean sin volver a consultar la nube.
// Firestore manda: en localStorage solo se guardan borradores de formularios.
import { ref } from 'vue'
import { defineStore } from 'pinia'
import { listar, listarTodos } from '@/services/firestore'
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

  // Algunos registros antiguos no tienen `createdAt`; ordenar por ese campo los
  // dejaría fuera de los contadores.
  function cargarColeccion(nombre) {
    return ['checklistDespachoRutas', 'checklistRutas'].includes(nombre)
      ? listarTodos(nombre)
      : listar(nombre)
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

  async function cargarTodo() {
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

