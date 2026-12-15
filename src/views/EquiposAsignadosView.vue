<script setup>
// Pantalla de equipos asignados: personas, asignaciones, devoluciones e historial.
//
// Estas colecciones no están en el store general, así que se cargan aparte y
// se guardan en variables locales. El inventario sí viene del store y se recarga
// después de cada cambio para que otras vistas lo vean al día.
import { computed, onMounted, ref, watch } from 'vue'
import AccesoriosSelect from '@/components/equipos/AccesoriosSelect.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import FirmaCanvas from '@/components/ui/FirmaCanvas.vue'
import { collection, crear, db, doc, listar, writeBatch } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { hoy } from '@/utils/fechas'
import {
  esSinAsignar,
  invEsBaja,
  invEsComun,
  invEstaAsignado,
  invUnidades,
} from '@/utils/inventario'

const auth = useAuthStore()
const datos = useDatosStore()

// ---------------------------------------------------------------
// Datos de la pantalla
// ---------------------------------------------------------------
const personas = ref([]) // Personas
const asignaciones = ref([]) // Asignaciones
const devoluciones = ref([]) // Devoluciones
const movimientos = ref([]) // Movimientos
const legado = ref([]) // Equipos antiguos
// Inventario del store, ya normalizado.
const inventario = computed(() => datos.inventario)

const cargando = ref(true)
const vistaActual = ref('resumen') // Pestaña visible
const busqueda = ref('') // Texto buscado
const filtroEstado = ref('Todos')

// ---------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------
// Normaliza texto para comparar códigos y seriales.
const clave = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
// Vue escapa el HTML, así que los nombres se muestran tal cual.
const nombreEquipo = (e) => [e.tipo, e.marca, e.modelo].filter(Boolean).join(' ') || 'Equipo'
const codigoDe = (e) => e.codigo || e.referencia || e.numInventario || e.id
const legadoActivo = (e) => !e.devFecha && !e.devRecibido && (e.respNombre || e.entRecibido)

// Abre la firma guardada en otra pestaña.
function verFirma(dataUrl) {
  if (!dataUrl) return
  const ventana = window.open()
  if (ventana) ventana.document.write(`<img src="${dataUrl}" style="max-width:100%">`)
}

// Enlaza un equipo antiguo con su registro del inventario por código, serial
// o consecutivo y tipo.
function equipoInventario(legacy) {
  const codigo = clave(legacy.numInventario || legacy.codigo)
  const serial = clave(legacy.serie)
  const exact = inventario.value.find(
    (e) => (codigo && clave(codigoDe(e)) === codigo) || (serial && clave(e.serie) === serial),
  )
  if (exact) return exact
  const consecutivo = (String(legacy.numInventario || '').match(/(\d{1,3})\s*$/) || [])[1]
  if (!consecutivo) return undefined
  const tipo = String(legacy.tipo || '').toLowerCase()
  const esperado =
    tipo.includes('port') || String(legacy.numInventario).toUpperCase().includes('PC-P')
      ? 'port'
      : tipo.includes('cel') || String(legacy.numInventario).toUpperCase().includes('CL')
        ? 'cel'
        : tipo.includes('comput') || String(legacy.numInventario).toUpperCase().includes('PC-M')
          ? 'comput'
          : ''
  return inventario.value.find(
    (e) =>
      String(e.tipo || '').toLowerCase().includes(esperado) &&
      (String(e.referencia || e.codigo || '').match(/(\d{1,3})\s*$/) || [])[1] === consecutivo,
  )
}

// Estado del equipo en el inventario. Los dados de baja se separan primero
// para que no sigan contando como disponibles ni se puedan asignar.
function estado(e) {
  if (invEsBaja(e)) return 'Dado de baja'
  if (invEsComun(e)) return 'Uso común'
  if (e.asignacionActivaId || e.estadoGestion === 'Asignado') return 'Asignado'
  if (
    asignaciones.value.some(
      (a) => a.estado === 'Activa' && (a.equipoId === e.id || clave(a.codigo) === clave(codigoDe(e))),
    )
  )
    return 'Asignado'
  const old = legado.value.find((x) => legadoActivo(x) && equipoInventario(x)?.id === e.id)
  if (!e.estadoGestion && old) return 'Asignado'
  if (!e.estadoGestion && invEstaAsignado(e)) return 'Asignado'
  return e.estadoGestion || 'Disponible'
}

// Color de la etiqueta según el estado.
function claseEstado(s) {
  if (s === 'Dado de baja' || s === 'Dañado') return 'badge-red'
  if (s === 'Asignado') return 'badge-blue'
  if (s === 'Mantenimiento') return 'badge-yellow'
  if (s === 'Uso común') return 'badge-gray'
  return 'badge-green'
}

// Devoluciones registradas, indexadas por equipo y código.
const devolucionesIndex = computed(() => {
  const ids = new Set()
  const claves = new Set()
  devoluciones.value.forEach((d) => {
    if (d.equipoId) ids.add(d.equipoId)
    if (d.codigo) claves.add(clave(d.codigo))
  })
  return { ids, claves }
})

function tieneDevolucion(e) {
  const idx = devolucionesIndex.value
  return (
    idx.ids.has(e.id) ||
    idx.claves.has(clave(codigoDe(e))) ||
    (e.serie && idx.claves.has(clave(e.serie)))
  )
}

// Un equipo devuelto y disponible se marca como "Devuelto" para distinguirlo
// de los que nunca se asignaron.
function estadoVisible(e) {
  const s = estado(e)
  if (s === 'Disponible' && tieneDevolucion(e)) return 'Devuelto'
  return s
}

// ---------------------------------------------------------------
// Carga de datos
// ---------------------------------------------------------------
// Si una colección falla, se sigue mostrando el resto.
async function leer(col) {
  try {
    return await listar(col)
  } catch (e) {
    console.warn('Equipos: no se pudo leer', col, e)
    return []
  }
}

// Lee las colecciones de esta pantalla.
async function cargar() {
  const [p, a, d, m, l] = await Promise.all(
    [
      'personasEquipos',
      'asignacionesEquipos',
      'devolucionesEquipos',
      'movimientosEquipos',
      'equiposOficina',
    ].map(leer),
  )
  personas.value = p
  asignaciones.value = a
  devoluciones.value = d
  movimientos.value = m
  legado.value = l
}

// Recarga la pantalla y el inventario compartido.
async function recargarTodo() {
  await Promise.all([cargar(), datos.recargar('inventario')])
}

onMounted(async () => {
  await cargar()
  cargando.value = false
})

// ---------------------------------------------------------------
// Totales y listas
// ---------------------------------------------------------------
const asignables = computed(() => inventario.value.filter((e) => !invEsComun(e)))
const activosAsignables = computed(() => asignables.value.filter((e) => !invEsBaja(e)))
const equiposComunes = computed(() =>
  inventario.value.filter((e) => invEsComun(e) && !invEsBaja(e)),
)

const stats = computed(() => {
  const lista = activosAsignables.value
  const asignados = lista.filter((e) => estadoVisible(e) === 'Asignado').length
  const disponibles = lista.filter((e) => estadoVisible(e) === 'Disponible').length
  const devueltos = lista.filter((e) => estadoVisible(e) === 'Devuelto').length
  const bajas = inventario.value
    .filter(invEsBaja)
    .reduce((total, e) => total + invUnidades(e), 0)
  return {
    equipos: lista.length,
    disponibles,
    asignados,
    devueltos,
    comunes: equiposComunes.value.length,
    bajas,
    personas: personas.value.length,
  }
})

// Cambia de pestaña.
function panel(vista) {
  vistaActual.value = vista
}

// Filas del resumen del inventario.
const filasResumen = computed(() => {
  const q = busqueda.value.toLowerCase()
  return asignables.value
    .filter((e) =>
      [codigoDe(e), nombreEquipo(e), e.serie, e.asignadoA].join(' ').toLowerCase().includes(q),
    )
    .filter((e) => filtroEstado.value === 'Todos' || estadoVisible(e) === filtroEstado.value)
})

// Filas de equipos del inventario.
const filasEquipos = computed(() => {
  const q = busqueda.value.toLowerCase()
  return asignables.value
    .filter((e) => [codigoDe(e), nombreEquipo(e), e.serie].join(' ').toLowerCase().includes(q))
    .filter((e) => filtroEstado.value === 'Todos' || estadoVisible(e) === filtroEstado.value)
})

// Lista de devoluciones ya registradas.
const filasDevoluciones = computed(() => {
  const q = busqueda.value.toLowerCase()
  return [...devoluciones.value]
    .filter((d) =>
      [
        d.codigo,
        d.numInventario,
        d.personaNombre,
        d.personaDevuelve,
        d.respNombre,
        d.observaciones,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
    .sort((a, b) =>
      String(b.fechaDevolucion || b.devFecha || '').localeCompare(
        String(a.fechaDevolucion || a.devFecha || ''),
      ),
    )
})

// Historial completo, con lo más reciente primero.
const filasHistorial = computed(() => {
  const antiguos = legado.value.flatMap((e) => {
    const filas = [
      {
        fecha: e.entFecha || '-',
        mov: 'Asignación anterior',
        codigo: e.numInventario || e.codigo || '-',
        persona: e.respNombre || e.entRecibido || '-',
        firma: '',
        activa: false,
        asignacion: null,
      },
    ]
    if (e.devFecha) {
      filas.push({
        fecha: e.devFecha,
        mov: 'Devolución',
        codigo: e.numInventario || e.codigo || '-',
        persona: e.respNombre || e.entRecibido || '-',
        firma: '',
        activa: false,
        asignacion: null,
      })
    }
    return filas
  })
  const actuales = asignaciones.value.map((a) => ({
    fecha: (a.estado === 'Activa' ? a.fechaEntrega : a.fechaDevolucion || a.fechaEntrega) || '-',
    mov: a.estado === 'Activa' ? 'Asignación' : 'Devolución',
    codigo: a.codigo || '-',
    persona: a.personaNombre || '-',
    firma: a.firma || '',
    activa: a.estado === 'Activa',
    asignacion: a,
  }))
  return [...actuales, ...antiguos].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
})

// Columna "Asignado a" del resumen.
function nombreAsignado(e) {
  const a = asignaciones.value.find((x) => x.id === e.asignacionActivaId)
  if (a?.personaNombre) return a.personaNombre
  if (e.asignadoA && !esSinAsignar(e.asignadoA)) return e.asignadoA
  const directa = (e.asignaciones || []).find((x) => x.nombre && !esSinAsignar(x.nombre))
  return directa?.nombre || '-'
}

// Columna "Equipos" de la lista de personas.
function equiposActivosDe(p) {
  return asignaciones.value.filter((a) => a.personaId === p.id && a.estado === 'Activa').length
}

// ---------------------------------------------------------------
// Historial de un equipo
// ---------------------------------------------------------------
const modalHistorial = ref(false)
const historialEquipo = ref(null)

const historialDetalle = computed(() => {
  const e = historialEquipo.value
  if (!e) return null
  const key = clave(codigoDe(e))
  const antiguos = legado.value.filter(
    (x) =>
      clave(x.numInventario || x.codigo || x.serie) === key ||
      equipoInventario(x)?.id === e.id ||
      (e.serie && clave(x.serie) === clave(e.serie)),
  )
  const mov = movimientos.value.filter((x) => x.equipoId === e.id || clave(x.codigo) === key)
  return { e, mov, antiguos }
})

function mostrarHistorial(e) {
  if (!e) return
  historialEquipo.value = e
  modalHistorial.value = true
}

// ---------------------------------------------------------------
// Selectores de los modales
// ---------------------------------------------------------------
const opcionesPersonas = computed(() => {
  const activas = personas.value.filter((p) => p.estado !== 'Inactivo')
  const actualId = formAsignacion.value.persona
  if (actualId && !activas.some((p) => p.id === actualId)) {
    const actual = personas.value.find((p) => p.id === actualId)
    if (actual) return [actual, ...activas]
  }
  return activas
})
const opcionesEquipos = computed(() => {
  const disponibles = inventario.value.filter((e) => !invEsComun(e) && estado(e) === 'Disponible')
  const actualId = formAsignacion.value.equipo
  if (actualId && !disponibles.some((e) => e.id === actualId)) {
    const actual = inventario.value.find((e) => e.id === actualId)
    if (actual) return [actual, ...disponibles]
  }
  return disponibles
})
const opcionesDevolucion = computed(() => {
  const activas = asignaciones.value.filter((a) => a.estado === 'Activa' && a.origen !== 'equiposOficina')
  const antiguas = legado.value.filter(legadoActivo)
  return [
    ...activas.map((a) => ({ valor: a.id, texto: `${a.codigo} — ${a.personaNombre}` })),
    ...antiguas.map((e) => ({
      valor: `legacy:${e.id}`,
      texto: `${e.numInventario || e.codigo || '-'} — ${e.respNombre || e.entRecibido}`,
    })),
  ]
})

// ---------------------------------------------------------------
// Modales y formularios
// ---------------------------------------------------------------
const modalAsignacion = ref(false)
const modalDevolucion = ref(false)
const modalPersona = ref(false)

const formAsignacion = ref({
  persona: '',
  equipo: '',
  fecha: '',
  responsable: '',
  estadoFisico: 'Bueno',
  accesorios: '',
  observaciones: '',
  firma: '',
  edicionId: '',
})
const formDevolucion = ref({
  asignacion: '',
  fecha: '',
  personaDevuelve: '',
  recibe: '',
  estadoFisico: 'Bueno',
  estado: 'Disponible',
  accesorios: '',
  observaciones: '',
})
const formPersona = ref({ nombre: '', documento: '', cargo: '', area: '', correo: '', telefono: '' })

// Permite editar solo a quien tenga acceso.
function puedeEditar() {
  return auth.puedeEditarEquipos
}

// Prepara el formulario de asignación.
function abrirAsignacion() {
  if (!puedeEditar()) return alert('Acceso administrativo requerido.')
  formAsignacion.value = {
    persona: '',
    equipo: '',
    fecha: hoy(),
    responsable: '',
    estadoFisico: 'Bueno',
    accesorios: '',
    observaciones: '',
    firma: '',
    edicionId: '',
  }
  modalAsignacion.value = true
}

// Abre una asignación activa para revisar o completar la firma.
function editarAsignacion(asignacion) {
  if (!puedeEditar()) return alert('Acceso administrativo requerido.')
  if (!asignacion?.id) return
  formAsignacion.value = {
    persona: asignacion.personaId || '',
    equipo: asignacion.equipoId || '',
    fecha: asignacion.fechaEntrega || hoy(),
    responsable: asignacion.responsableEntrega || '',
    estadoFisico: asignacion.estadoFisico || 'Bueno',
    accesorios: asignacion.accesorios || '',
    observaciones: asignacion.observaciones || '',
    firma: asignacion.firma || '',
    edicionId: asignacion.id,
  }
  modalAsignacion.value = true
}

// Prepara el formulario de persona.
function abrirPersona() {
  if (!puedeEditar()) return alert('Acceso administrativo requerido.')
  formPersona.value = { nombre: '', documento: '', cargo: '', area: '', correo: '', telefono: '' }
  modalPersona.value = true
}

// Prepara el formulario de devolución.
function abrirDevolucion() {
  if (!puedeEditar()) return alert('Acceso administrativo requerido.')
  formDevolucion.value = {
    asignacion: '',
    fecha: hoy(),
    personaDevuelve: '',
    recibe: '',
    estadoFisico: 'Bueno',
    estado: 'Disponible',
    accesorios: '',
    observaciones: '',
  }
  modalDevolucion.value = true
}

// Datos del equipo elegido en el modal.
const equipoSeleccionado = computed(
  () => inventario.value.find((x) => x.id === formAsignacion.value.equipo) || null,
)

// Resumen de la asignación que se va a devolver.
const infoDevolucion = computed(() => {
  const v = formDevolucion.value.asignacion
  if (!v) return null
  if (v.startsWith('legacy:')) {
    const e = legado.value.find((x) => x.id === v.slice(7))
    if (!e) return null
    return {
      tipo: 'legacy',
      obj: e,
      texto: `${e.numInventario || '-'} asignado a ${e.respNombre || e.entRecibido || '-'} · Entrega: ${e.entFecha || 'Anterior'} · Accesorios: ${e.entAccesorios || '-'}`,
    }
  }
  const a = asignaciones.value.find((x) => x.id === v)
  if (!a) return null
  return {
    tipo: 'nueva',
    obj: a,
    texto: `${a.codigo} asignado a ${a.personaNombre} · Entrega: ${a.fechaEntrega || '-'} · Accesorios: ${a.accesorios || '-'}`,
  }
})

// Al elegir la asignación se autocompleta quién devuelve y los accesorios.
watch(infoDevolucion, (info) => {
  if (info?.tipo === 'legacy') {
    formDevolucion.value.personaDevuelve = info.obj.respNombre || info.obj.entRecibido || ''
    formDevolucion.value.accesorios = info.obj.entAccesorios || ''
  } else if (info?.tipo === 'nueva') {
    formDevolucion.value.personaDevuelve = info.obj.personaNombre || ''
    formDevolucion.value.accesorios = info.obj.accesorios || ''
  }
})

// ---------------------------------------------------------------
// Guardar
// ---------------------------------------------------------------
// Guarda una persona nueva.
async function guardarPersona() {
  if (!puedeEditar()) return
  const f = formPersona.value
  try {
    await crear('personasEquipos', {
      nombre: f.nombre.trim(),
      documento: f.documento.trim(),
      cargo: f.cargo.trim(),
      area: f.area.trim(),
      correo: f.correo.trim(),
      telefono: f.telefono.trim(),
      estado: 'Activo',
      createdBy: auth.usuario?.uid,
      createdByEmail: auth.usuario?.email,
    })
    modalPersona.value = false
    await recargarTodo()
  } catch (err) {
    alert('No se pudo guardar la persona: ' + err.message)
  }
}

// Crea la asignación o actualiza la firma de una asignación activa.
async function guardarAsignacion() {
  if (!puedeEditar()) return
  const f = formAsignacion.value

  // Edición: solo actualiza firma y observaciones de la asignación activa.
  if (f.edicionId) {
    try {
      const batch = writeBatch(db)
      batch.update(doc(db, 'asignacionesEquipos', f.edicionId), {
        firma: f.firma || '',
        observaciones: f.observaciones || '',
        updatedAt: new Date(),
        updatedByEmail: auth.usuario?.email || '',
      })
      await batch.commit()
      modalAsignacion.value = false
      await recargarTodo()
      alert('Asignación actualizada.')
    } catch (err) {
      alert('No se pudo actualizar la asignación: ' + err.message)
    }
    return
  }

  const e = inventario.value.find((x) => x.id === f.equipo)
  const p = personas.value.find((x) => x.id === f.persona)
  if (!e || !p) return alert('Seleccione persona y equipo.')
  if (invEsComun(e))
    return alert('Este equipo es de uso común y no se puede asignar individualmente.')
  const data = {
    equipoId: e.id,
    codigo: codigoDe(e),
    equipoNombre: nombreEquipo(e),
    personaId: p.id,
    personaNombre: p.nombre,
    fechaEntrega: f.fecha,
    responsableEntrega: f.responsable,
    estadoFisico: f.estadoFisico,
    accesorios: f.accesorios,
    observaciones: f.observaciones,
    firma: f.firma || '',
    estado: 'Activa',
    createdBy: auth.usuario?.uid,
    createdByEmail: auth.usuario?.email,
    createdAt: new Date(),
  }
  try {
    if (invEsBaja(e)) return alert('Este equipo está dado de baja y no se puede asignar.')
    if (estado(e) === 'Asignado') return alert('Este equipo ya está asignado.')
    const batch = writeBatch(db)
    const refAsig = doc(collection(db, 'asignacionesEquipos'))
    const refMov = doc(collection(db, 'movimientosEquipos'))
    batch.set(refAsig, data)
    batch.set(refMov, {
      equipoId: e.id,
      codigo: codigoDe(e),
      personaId: p.id,
      personaNombre: p.nombre,
      tipoMovimiento: 'Asignación',
      informacionAnterior: { estadoGestion: e.estadoGestion || 'Disponible' },
      informacionNueva: { estadoGestion: 'Asignado', asignadoA: p.nombre },
      observaciones: data.observaciones,
      usuario: auth.usuario?.email,
      fecha: data.fechaEntrega,
      createdAt: new Date(),
    })
    batch.update(doc(db, 'inventario', e.id), {
      estadoGestion: 'Asignado',
      asignadoA: p.nombre,
      asignadoAId: p.id,
      asignacionActivaId: refAsig.id,
      asignaciones: [{ nombre: p.nombre, ubicacion: 'En uso' }],
      ubicacionActual: 'En uso',
      updatedAt: new Date(),
    })
    await batch.commit()
    modalAsignacion.value = false
    await recargarTodo()
    alert('Asignación guardada.')
  } catch (err) {
    alert('No se pudo guardar la asignación: ' + err.message)
  }
}

// Marca la asignación como devuelta, registra el movimiento y libera el equipo.
async function guardarDevolucion() {
  if (!puedeEditar()) return
  const f = formDevolucion.value
  const selected = f.asignacion
  if (!selected) return alert('Seleccione una asignación.')
  const newStatus = f.estado
  try {
    const batch = writeBatch(db)
    let codeValue = ''
    let person = ''
    let equipment = null
    let old = null
    if (selected.startsWith('legacy:')) {
      old = legado.value.find((x) => x.id === selected.slice(7))
      if (!old) return alert('No se encontró la asignación.')
      codeValue = old.numInventario || old.codigo || old.serie || ''
      person = old.respNombre || old.entRecibido || ''
      equipment = equipoInventario(old)
      batch.update(doc(db, 'equiposOficina', old.id), {
        devFecha: f.fecha,
        devRecibido: f.recibe,
        devEstado: f.estadoFisico,
        devAccesorios: f.accesorios,
        devObs: f.observaciones,
        updatedAt: new Date(),
      })
      batch.set(
        doc(db, 'asignacionesEquipos', 'legacy_' + old.id),
        { estado: 'Devuelta', fechaDevolucion: f.fecha },
        { merge: true },
      )
    } else {
      const a = asignaciones.value.find((x) => x.id === selected)
      if (!a) return alert('No se encontró la asignación.')
      codeValue = a.codigo
      person = a.personaNombre
      equipment = inventario.value.find((x) => x.id === a.equipoId)
      if (!equipment) return alert('El equipo no está enlazado al inventario.')
      batch.update(doc(db, 'asignacionesEquipos', a.id), {
        estado: 'Devuelta',
        fechaDevolucion: f.fecha,
        updatedAt: new Date(),
      })
    }
    const ret = {
      asignacionId: selected,
      equipoId: equipment?.id || old?.id || null,
      codigo: codeValue,
      personaNombre: person,
      fechaDevolucion: f.fecha,
      personaDevuelve: f.personaDevuelve,
      personaRecibe: f.recibe,
      estadoFisico: f.estadoFisico,
      estadoPosterior: newStatus,
      accesoriosDevueltos: f.accesorios,
      observaciones: f.observaciones,
      asignacionOriginal: old || asignaciones.value.find((x) => x.id === selected),
      createdBy: auth.usuario?.uid,
      createdByEmail: auth.usuario?.email,
      createdAt: new Date(),
    }
    batch.set(doc(collection(db, 'devolucionesEquipos')), ret)
    batch.set(doc(collection(db, 'movimientosEquipos')), {
      equipoId: equipment?.id || old?.id || null,
      codigo: codeValue,
      personaNombre: person,
      tipoMovimiento: 'Devolución',
      informacionAnterior: { estadoGestion: 'Asignado', asignadoA: person },
      informacionNueva: {
        estadoGestion: newStatus,
        ubicacionActual: newStatus === 'Disponible' ? 'Bodega' : newStatus,
      },
      observaciones: ret.observaciones,
      usuario: auth.usuario?.email,
      fecha: ret.fechaDevolucion,
      createdAt: new Date(),
    })
    if (equipment) {
      batch.update(doc(db, 'inventario', equipment.id), {
        estadoGestion: newStatus,
        asignadoA: null,
        asignadoAId: null,
        asignacionActivaId: null,
        asignaciones: [],
        ubicacionActual: newStatus === 'Disponible' ? 'Bodega' : newStatus,
        updatedAt: new Date(),
      })
    }
    await batch.commit()
    modalDevolucion.value = false
    await recargarTodo()
    alert('Devolución registrada.')
  } catch (err) {
    console.error(err)
    alert('No se pudo guardar la devolución: ' + err.message)
  }
}
</script>

<template>
  <div class="container">
    <div class="card">
      <!-- Encabezado -->
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.8rem">
        <div>
          <h2 style="margin: 0">🖥️ Equipos Asignados</h2>
          <p style="margin: 0.2rem 0 0; color: #64748b; font-size: 0.78rem">Gestión conectada al inventario principal</p>
        </div>
        <div style="display: flex; gap: 0.4rem; flex-wrap: wrap">
          <button class="btn btn-primary btn-sm" @click="abrirAsignacion()">+ Nueva asignación</button>
          <button class="btn btn-outline btn-sm" @click="abrirPersona()">+ Persona</button>
          <button class="btn btn-outline btn-sm" @click="abrirDevolucion()">Registrar devolución</button>
        </div>
      </div>

      <!-- Totales -->
      <div class="stats">
        <div class="stat"><div class="num">{{ stats.equipos }}</div><div class="lbl">Equipos</div></div>
        <div class="stat"><div class="num">{{ stats.disponibles }}</div><div class="lbl">Disponibles</div></div>
        <div class="stat"><div class="num">{{ stats.asignados }}</div><div class="lbl">Asignados</div></div>
        <div class="stat"><div class="num">{{ stats.devueltos }}</div><div class="lbl">Devueltos</div></div>
        <div class="stat"><div class="num">{{ stats.comunes }}</div><div class="lbl">Uso común</div></div>
        <div class="stat"><div class="num">{{ stats.bajas }}</div><div class="lbl">Dados de baja</div></div>
        <div class="stat"><div class="num">{{ stats.personas }}</div><div class="lbl">Personas</div></div>
      </div>
      <p style="margin: -0.4rem 0 0.8rem; color: #64748b; font-size: 0.72rem">
        Los equipos de uso común se administran desde Inventario y no se asignan individualmente.
      </p>

      <!-- Buscador y pestañas -->
      <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.8rem">
        <input v-model="busqueda" placeholder="Buscar código, serial, equipo o persona" style="flex: 1; min-width: 220px" />
        <select
          v-if="vistaActual === 'resumen' || vistaActual === 'equipos'"
          v-model="filtroEstado"
          style="max-width: 150px"
        >
          <option>Todos</option>
          <option>Disponible</option>
          <option>Asignado</option>
          <option>Devuelto</option>
          <option>Dado de baja</option>
        </select>
        <button class="btn btn-outline btn-sm" @click="panel('resumen')">Resumen</button>
        <button class="btn btn-outline btn-sm" @click="panel('personas')">Personas</button>
        <button class="btn btn-outline btn-sm" @click="panel('equipos')">Equipos</button>
        <button class="btn btn-outline btn-sm" @click="panel('historial')">Historial</button>
        <button class="btn btn-outline btn-sm" @click="panel('devoluciones')">Devoluciones</button>
      </div>

      <!-- Contenido de la pestaña -->
      <div v-if="cargando" class="empty">Cargando equipos...</div>
      <div v-else>
        <!-- Personas y sus equipos -->
        <template v-if="vistaActual === 'personas'">
          <h3 style="color: #0f3460; font-size: 1rem">Personas y equipos asignados</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Nombre</th><th>Documento</th><th>Área</th><th>Equipos</th></tr>
              </thead>
              <tbody>
                <tr v-for="p in personas" :key="p.id">
                  <td>{{ p.nombre }}</td>
                  <td>{{ p.documento || '-' }}</td>
                  <td>{{ p.area || '-' }}</td>
                  <td>{{ equiposActivosDe(p) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- Equipos del inventario -->
        <template v-else-if="vistaActual === 'equipos'">
          <h3 style="color: #0f3460; font-size: 1rem">Equipos del inventario</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Código</th><th>Tipo</th><th>Marca / Modelo</th><th>Serial</th><th>Estado</th><th></th></tr>
              </thead>
              <tbody>
                <tr v-for="e in filasEquipos" :key="e.id">
                  <td>{{ codigoDe(e) }}</td>
                  <td>{{ e.tipo || '-' }}</td>
                  <td>{{ [e.marca, e.modelo].filter(Boolean).join(' ') || '-' }}</td>
                  <td>{{ e.serie || '-' }}</td>
                  <td>
                    <span class="badge" :class="claseEstado(estadoVisible(e))">
                      {{ estadoVisible(e) }}
                    </span>
                  </td>
                  <td><button class="btn btn-outline btn-sm" @click="mostrarHistorial(e)">Historial</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- Historial de asignaciones -->
        <template v-else-if="vistaActual === 'historial'">
          <h3 style="color: #0f3460; font-size: 1rem">Historial completo de asignaciones</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Movimiento</th>
                  <th>Código</th>
                  <th>Persona</th>
                  <th>Firma</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in filasHistorial" :key="i">
                  <td>{{ r.fecha }}</td>
                  <td>{{ r.mov }}</td>
                  <td>{{ r.codigo }}</td>
                  <td>{{ r.persona }}</td>
                  <td>
                    <img
                      v-if="r.firma"
                      :src="r.firma"
                      alt="Firma"
                      title="Ver firma"
                      style="height: 30px; cursor: pointer"
                      @click="verFirma(r.firma)"
                    />
                    <span v-else style="color: #9ca3af">—</span>
                  </td>
                  <td>
                    <button
                      v-if="r.activa && r.asignacion"
                      class="btn btn-outline btn-sm"
                      @click="editarAsignacion(r.asignacion)"
                    >
                      Editar
                    </button>
                    <span v-else style="color: #9ca3af">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- Devoluciones -->
        <template v-else-if="vistaActual === 'devoluciones'">
          <h3 style="color: #0f3460; font-size: 1rem">Equipos devueltos</h3>
          <div v-if="!filasDevoluciones.length" class="empty">
            {{
              devoluciones.length
                ? 'No hay devoluciones que coincidan con la búsqueda.'
                : 'No hay devoluciones registradas.'
            }}
          </div>
          <div v-else class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Código</th>
                  <th>Persona</th>
                  <th>Estado posterior</th>
                  <th>Accesorios</th>
                  <th>Recibió</th>
                  <th>Observaciones</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="d in filasDevoluciones" :key="d.id">
                  <td>{{ d.fechaDevolucion || d.devFecha || '-' }}</td>
                  <td>{{ d.codigo || d.numInventario || '-' }}</td>
                  <td>
                    {{
                      d.personaNombre ||
                      d.personaDevuelve ||
                      d.respNombre ||
                      d.entRecibido ||
                      '-'
                    }}
                  </td>
                  <td>
                    <span
                      v-if="d.estadoPosterior"
                      class="badge"
                      :class="claseEstado(d.estadoPosterior)"
                    >
                      {{ d.estadoPosterior }}
                    </span>
                    <span v-else>—</span>
                  </td>
                  <td>{{ d.accesoriosDevueltos || d.devAccesorios || '-' }}</td>
                  <td>{{ d.personaRecibe || d.devRecibido || '-' }}</td>
                  <td>{{ d.observaciones || d.devObs || '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- Resumen -->
        <template v-else>
          <h3 style="color: #0f3460; font-size: 1rem">Estado actual del inventario</h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Equipo</th><th>Código</th><th>Serial</th><th>Estado</th><th>Asignado a</th><th>Acción</th></tr>
              </thead>
              <tbody>
                <tr v-for="e in filasResumen" :key="e.id">
                  <td>{{ nombreEquipo(e) }}</td>
                  <td>{{ codigoDe(e) }}</td>
                  <td>{{ e.serie || '-' }}</td>
                  <td>
                    <span class="badge" :class="claseEstado(estadoVisible(e))">
                      {{ estadoVisible(e) }}
                    </span>
                  </td>
                  <td>{{ nombreAsignado(e) }}</td>
                  <td><button class="btn btn-outline btn-sm" @click="mostrarHistorial(e)">Ver historial</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </div>

    <!-- Modal de asignación -->
    <BaseModal :abierto="modalAsignacion" ancho="680px" @cerrar="modalAsignacion = false">
      <h2>{{ formAsignacion.edicionId ? 'Editar asignación' : 'Nueva asignación' }}</h2>
      <form @submit.prevent="guardarAsignacion">
        <div>
          <label>Persona</label>
          <select v-model="formAsignacion.persona" :required="!formAsignacion.edicionId" :disabled="!!formAsignacion.edicionId">
            <option value="">Seleccione...</option>
            <option v-for="p in opcionesPersonas" :key="p.id" :value="p.id">
              {{ p.nombre }} — {{ p.documento || '' }}
            </option>
          </select>
        </div>
        <div>
          <label>Equipo disponible</label>
          <select v-model="formAsignacion.equipo" :required="!formAsignacion.edicionId" :disabled="!!formAsignacion.edicionId">
            <option value="">Seleccione...</option>
            <option v-for="e in opcionesEquipos" :key="e.id" :value="e.id">
              {{ codigoDe(e) }} — {{ nombreEquipo(e) }}
            </option>
          </select>
        </div>
        <div><label>Fecha de entrega</label><input v-model="formAsignacion.fecha" type="date" :required="!formAsignacion.edicionId" :disabled="!!formAsignacion.edicionId" /></div>
        <div><label>Responsable de entrega</label><input v-model="formAsignacion.responsable" :required="!formAsignacion.edicionId" :disabled="!!formAsignacion.edicionId" /></div>
        <div>
          <label>Estado físico</label>
          <select v-model="formAsignacion.estadoFisico" :disabled="!!formAsignacion.edicionId">
            <option>Bueno</option>
            <option>Regular</option>
            <option>Con novedades</option>
          </select>
        </div>
        <div>
          <label>Accesorios</label>
          <AccesoriosSelect v-model="formAsignacion.accesorios" :disabled="!!formAsignacion.edicionId" />
        </div>
        <div class="full">
          <!-- Datos del equipo elegido -->
          <div class="notice">
            <template v-if="equipoSeleccionado">
              <strong>{{ nombreEquipo(equipoSeleccionado) }}</strong> · Código {{ codigoDe(equipoSeleccionado) }} ·
              Serial {{ equipoSeleccionado.serie || '-' }} · Estado {{ equipoSeleccionado.estado || '-' }} · Ubicación
              {{ equipoSeleccionado.ubicacion || '-' }}
            </template>
            <template v-else>Seleccione un equipo para cargar sus datos del inventario.</template>
          </div>
        </div>
        <div class="full">
          <details :open="!!formAsignacion.firma || !formAsignacion.edicionId">
            <summary style="cursor: pointer; font-weight: 600; color: #0f3460; margin-bottom: 0.5rem">
              Firma de quien recibe el equipo
              <span style="font-weight: 400; color: #6b7280">
                {{ formAsignacion.firma ? '(firma guardada)' : '(sin firma)' }}
              </span>
            </summary>
            <div style="margin-top: 0.5rem">
              <FirmaCanvas v-model="formAsignacion.firma" :alto="150" />
              <p style="font-size: 0.75rem; color: #6b7280; margin: 0.35rem 0 0">
                Dibuja la firma con el mouse o con el dedo dentro del recuadro.
              </p>
            </div>
          </details>
        </div>
        <div class="full"><label>Observaciones</label><textarea v-model="formAsignacion.observaciones" rows="2" /></div>
        <div class="full" style="display: flex; justify-content: flex-end; gap: 0.5rem">
          <button type="button" class="btn btn-outline" @click="modalAsignacion = false">Cancelar</button>
          <button class="btn btn-primary">Guardar</button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de devolución -->
    <BaseModal :abierto="modalDevolucion" ancho="680px" @cerrar="modalDevolucion = false">
      <h2>Registrar devolución</h2>
      <form @submit.prevent="guardarDevolucion">
        <div class="full">
          <label>Asignación activa</label>
          <select v-model="formDevolucion.asignacion" required>
            <option value="">Seleccione...</option>
            <option v-for="o in opcionesDevolucion" :key="o.valor" :value="o.valor">{{ o.texto }}</option>
          </select>
        </div>
        <div class="full">
          <!-- Resumen de la asignación -->
          <div class="notice">{{ infoDevolucion ? infoDevolucion.texto : 'Seleccione una asignación.' }}</div>
        </div>
        <div><label>Fecha devolución</label><input v-model="formDevolucion.fecha" type="date" required /></div>
        <div><label>Persona que devuelve</label><input v-model="formDevolucion.personaDevuelve" required /></div>
        <div><label>Persona que recibe</label><input v-model="formDevolucion.recibe" required /></div>
        <div>
          <label>Estado físico</label>
          <select v-model="formDevolucion.estadoFisico">
            <option>Bueno</option>
            <option>Regular</option>
            <option>Dañado</option>
          </select>
        </div>
        <div>
          <label>Estado posterior</label>
          <select v-model="formDevolucion.estado">
            <option>Disponible</option>
            <option>Mantenimiento</option>
            <option>Dañado</option>
          </select>
        </div>
        <div class="full">
          <label>Accesorios devueltos</label>
          <AccesoriosSelect v-model="formDevolucion.accesorios" />
        </div>
        <div class="full"><label>Observaciones</label><textarea v-model="formDevolucion.observaciones" rows="2" /></div>
        <div class="full" style="display: flex; justify-content: flex-end; gap: 0.5rem">
          <button type="button" class="btn btn-outline" @click="modalDevolucion = false">Cancelar</button>
          <button class="btn btn-primary">Guardar devolución</button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de persona -->
    <BaseModal :abierto="modalPersona" ancho="600px" @cerrar="modalPersona = false">
      <h2>Nueva persona</h2>
      <form @submit.prevent="guardarPersona">
        <div class="full"><label>Nombre completo</label><input v-model="formPersona.nombre" required /></div>
        <div><label>Documento</label><input v-model="formPersona.documento" required /></div>
        <div><label>Cargo</label><input v-model="formPersona.cargo" /></div>
        <div><label>Área</label><input v-model="formPersona.area" /></div>
        <div><label>Correo</label><input v-model="formPersona.correo" type="email" /></div>
        <div><label>Teléfono</label><input v-model="formPersona.telefono" /></div>
        <div class="full" style="display: flex; justify-content: flex-end; gap: 0.5rem">
          <button type="button" class="btn btn-outline" @click="modalPersona = false">Cancelar</button>
          <button class="btn btn-primary">Guardar persona</button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de historial -->
    <BaseModal :abierto="modalHistorial" ancho="780px" @cerrar="modalHistorial = false">
      <h2>Historial: {{ historialEquipo ? codigoDe(historialEquipo) : 'Equipo' }}</h2>
      <template v-if="historialDetalle">
        <div class="notice">
          <strong>{{ nombreEquipo(historialDetalle.e) }}</strong><br />
          Código: {{ codigoDe(historialDetalle.e) }} · Serial: {{ historialDetalle.e.serie || '-' }} · Estado:
          {{ estadoVisible(historialDetalle.e) }}
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Fecha</th><th>Movimiento</th><th>Persona</th><th>Observaciones</th></tr>
            </thead>
            <tbody>
              <!-- Movimientos propios del equipo -->
              <tr v-for="(x, i) in historialDetalle.mov" :key="'m' + i">
                <td>{{ x.fecha || '-' }}</td>
                <td>{{ x.tipoMovimiento }}</td>
                <td>{{ x.personaNombre || '-' }}</td>
                <td>{{ x.observaciones || '-' }}</td>
              </tr>
              <!-- Registros de equipos antiguos -->
              <tr v-for="(x, i) in historialDetalle.antiguos" :key="'o' + i">
                <td>{{ x.entFecha || '-' }}</td>
                <td>Registro anterior</td>
                <td>{{ x.respNombre || x.entRecibido || '-' }}</td>
                <td>{{ x.entObs || '-' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div style="display: flex; justify-content: flex-end">
        <button class="btn btn-outline" @click="modalHistorial = false">Cerrar</button>
      </div>
    </BaseModal>
  </div>
</template>

<style scoped>
/* Aviso dentro de los modales. */
.notice {
  padding: 0.7rem;
  border-radius: 8px;
  background: #eff6ff;
  color: #1e40af;
  font-size: 0.78rem;
  margin-bottom: 0.75rem;
}

/* Etiqueta roja para los equipos en estado "Dañado". */
.badge-red {
  background: #fee2e2;
  color: #991b1b;
}
</style>
