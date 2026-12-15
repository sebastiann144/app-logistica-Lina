<script setup>
// Muro público: reservas y préstamos de carros y equipos a la vista de todos.
import { computed, onMounted, ref } from 'vue'
import AvisoToast from '@/components/ui/AvisoToast.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import FirmaCanvas from '@/components/ui/FirmaCanvas.vue'
import ReservasEquiposPanel from '@/components/equipos/ReservasEquiposPanel.vue'
import {
  actualizar,
  crear,
  db,
  doc,
  eliminar,
  listarTodos,
  serverTimestamp,
  writeBatch,
} from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { useAviso } from '@/composables/useAviso'
import { useBorrador } from '@/composables/useBorrador'
import { AREAS, etiquetaArea } from '@/utils/areas'
import { ahora, hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()
const { aviso, mostrar } = useAviso()

// Políticas que ya estaban en el Muro. Las nuevas se guardan en Firestore.
const POLITICAS_BASE = [
  'Prepara y registra todo antes del servicio.',
  'No saques ni preste elementos sin autorización.',
  'Al recibir, revisa cantidad, estado y funcionamiento.',
  'Reporta daños, pérdidas o retrasos de inmediato.',
  'Cada persona responde por lo que recibe hasta su devolución.',
  'Registra la hora de entrada: el préstamo queda marcado como Devuelto automáticamente.',
  'Confirma con quien recibe el nombre del elemento y la cantidad antes de entregarlo.',
  'Si el elemento cambia de responsable, deja registrado el nuevo nombre.',
]

const politicasExtra = ref([])
const politicasCargadas = ref(false)
const cargandoPoliticas = ref(false)
const errorPoliticas = ref('')
const borrandoPolitica = ref('')
const moviendoPolitica = ref(false)

function fechaPolitica(p) {
  const valor = p?.createdAt
  if (!valor) return 0
  if (typeof valor.toMillis === 'function') return valor.toMillis()
  if (typeof valor.seconds === 'number') return valor.seconds * 1000
  const fecha = new Date(valor)
  return Number.isNaN(fecha.getTime()) ? 0 : fecha.getTime()
}

function ordenPolitica(p) {
  const orden = Number(p?.orden)
  return Number.isFinite(orden) ? orden : null
}

// Si Firestore no responde, se muestran las políticas base como respaldo.
const politicas = computed(() => {
  if (!politicasCargadas.value) {
    return POLITICAS_BASE.map((texto, indice) => ({
      id: `base-${indice}`,
      texto,
      fija: true,
      orden: null,
    }))
  }

  return politicasExtra.value
    .map((p) => ({
      id: p.id,
      texto: String(p.texto || '').trim(),
      fija: false,
      orden: ordenPolitica(p),
      createdAt: p.createdAt,
    }))
    .filter((p) => p.texto)
    .sort((a, b) => {
      if (a.orden !== null && b.orden !== null) return a.orden - b.orden
      if (a.orden === null && b.orden !== null) return 1
      if (a.orden !== null && b.orden === null) return -1
      return fechaPolitica(a) - fechaPolitica(b)
    })
})

function siguienteOrdenPolitica() {
  const valores = politicasExtra.value
    .map((p) => Number(p.orden))
    .filter((n) => Number.isFinite(n))
  return valores.length ? Math.max(...valores) + 1 : 1
}

// Las políticas se leen de Firestore; si falla, quedan las base.
async function cargarPoliticas() {
  cargandoPoliticas.value = true
  errorPoliticas.value = ''
  try {
    politicasExtra.value = await listarTodos('politicasOperaciones')
    politicasCargadas.value = true
  } catch (e) {
    console.error('No se pudieron cargar las políticas', e)
    errorPoliticas.value = 'No se pudieron cargar las políticas nuevas. Se muestran las base.'
  } finally {
    cargandoPoliticas.value = false
  }
}

onMounted(cargarPoliticas)

// Lo último registrado se muestra primero.
const prestamos = computed(() => [...datos.prestamos].reverse())
const equipos = computed(() => [...datos.equipos].reverse())
// Una reserva confirmada pasa a estado "Solicitado" y sale de la lista.
const reservas = computed(() => datos.reservas.filter((r) => r.estado !== 'Solicitado'))

// Números pequeños que se ven en los encabezados de cada tarjeta.
const carrosEnUso = computed(() => prestamos.value.filter((p) => p.estado !== 'Devuelto').length)
const equiposPendientes = computed(() => equipos.value.filter((e) => !e.fechaEntrada).length)
// El visitante debe poder elegir placa. Si el catálogo no cargó del todo,
// también se toman las placas de reservas y préstamos para que el selector
// nunca quede vacío.
const opcionesVehiculos = computed(() => {
  const porPlaca = new Map()
  const agregar = (placa, texto) => {
    const value = String(placa || '').trim()
    if (!value || porPlaca.has(value)) return
    porPlaca.set(value, { placa: value, texto })
  }

  datos.vehiculos.forEach((v) => {
    agregar(v.placa, `${v.placa} - ${v.marca || ''} ${v.modelo || ''}`.trim())
  })
  datos.reservas.forEach((r) => agregar(r.vehiculo, `${r.vehiculo} (reserva anterior)`))
  datos.prestamos.forEach((p) => agregar(p.vehiculo, `${p.vehiculo} (préstamo anterior)`))

  return [...porPlaca.values()].sort((a, b) => a.placa.localeCompare(b.placa))
})

const cargandoVehiculos = computed(() => datos.cargando)
const sinVehiculos = computed(() => !cargandoVehiculos.value && !opcionesVehiculos.value.length)
// Al registrar la hora de entrada, el préstamo queda devuelto automáticamente.
const estadoFormPrestamo = computed(() => (formPrestamo.value.horaEntrada ? 'Devuelto' : 'En uso'))

// Modales
const modalPrestamo = ref(false)
const modalReserva = ref(false)
const modalEquipo = ref(false)
const modalSugerencia = ref(false)
const guardando = ref(false)

const formPrestamo = ref({})
const formReserva = ref({})
const formEquipo = ref({})

// Buzón de sugerencias para las políticas. Solo se pide el texto.
const textoSugerencia = ref('')
const enviandoSugerencia = ref(false)
const errorSugerencia = ref('')

// Nueva política o edición de una existente. Solo lo maneja el administrador.
const modalPolitica = ref(false)
const politicaEditando = ref(null)
const textoPolitica = ref('')
const guardandoPolitica = ref(false)
const errorPolitica = ref('')

// Si Lina recarga a mitad de un formulario, no pierde lo escrito.
const borradorPrestamo = useBorrador({
  clave: 'muro:prestamo-carro',
  fuente: formPrestamo,
  activo: () => modalPrestamo.value && !formPrestamo.value.id,
  alRestaurar: () => {
    modalPrestamo.value = true
  },
})
const restauradoPrestamo = borradorPrestamo.restaurado

const borradorReserva = useBorrador({
  clave: 'muro:reserva-carro',
  fuente: formReserva,
  activo: () => modalReserva.value && !formReserva.value.id,
  alRestaurar: () => {
    modalReserva.value = true
  },
})
const restauradoReserva = borradorReserva.restaurado

const borradorEquipo = useBorrador({
  clave: 'muro:prestamo-equipo',
  fuente: formEquipo,
  activo: () => modalEquipo.value && !formEquipo.value.id,
  alRestaurar: () => {
    modalEquipo.value = true
  },
})
const restauradoEquipo = borradorEquipo.restaurado

// Si las placas no cargaron, se vuelven a pedir al abrir el selector.
async function asegurarVehiculos() {
  if (opcionesVehiculos.value.length) return
  await Promise.all([
    datos.recargar('vehiculos'),
    datos.recargar('reservas'),
    datos.recargar('prestamos'),
  ])
}

async function recargarVehiculos() {
  await Promise.all([
    datos.recargar('vehiculos'),
    datos.recargar('reservas'),
    datos.recargar('prestamos'),
  ])
}

async function abrirModalPrestamo(item) {
  await asegurarVehiculos()
  formPrestamo.value = item
    ? {
        id: item.id,
        vehiculo: item.vehiculo || '',
        solicitante: item.solicitante || '',
        fechaSalida: item.fechaSalida || '',
        horaSalida: item.horaSalida || '',
        fechaEntrada: item.fechaEntrada || '',
        horaEntrada: item.horaEntrada || '',
        obs: item.obs || '',
      }
    : {
        id: null,
        vehiculo: '',
        solicitante: '',
        fechaSalida: hoy(),
        horaSalida: ahora(),
        fechaEntrada: '',
        horaEntrada: '',
        obs: '',
      }
  modalPrestamo.value = true
  if (!item) borradorPrestamo.reiniciar()
}

async function abrirModalReserva(item) {
  await asegurarVehiculos()
  formReserva.value = item
    ? {
        id: item.id,
        solicitante: item.solicitante || '',
        vehiculo: item.vehiculo || '',
        fecha: item.fecha || hoy(),
        hora: item.hora || ahora(),
      }
    : {
        id: null,
        solicitante: '',
        vehiculo: '',
        fecha: hoy(),
        hora: ahora(),
      }
  modalReserva.value = true
  if (!item) borradorReserva.reiniciar()
}

function abrirModalEquipo(item) {
  formEquipo.value = item
    ? {
        id: item.id,
        fechaSalida: item.fechaSalida || '',
        entrega: item.entrega || '',
        depto: item.depto || '',
        equipo: item.equipo || '',
        ref: item.ref || '',
        cantidad: item.cantidad || 1,
        solicitante: item.solicitante || '',
        fechaEntrada: item.fechaEntrada || '',
        firma: item.firma || '',
      }
    : {
        id: null,
        fechaSalida: hoy(),
        entrega: '',
        depto: '',
        equipo: '',
        ref: '',
        cantidad: 1,
        solicitante: '',
        fechaEntrada: '',
        firma: '',
      }
  modalEquipo.value = true
  if (!item) borradorEquipo.reiniciar()
}

function abrirModalSugerencia() {
  textoSugerencia.value = ''
  errorSugerencia.value = ''
  modalSugerencia.value = true
}

function abrirModalPolitica() {
  if (!auth.esAdmin) return
  politicaEditando.value = null
  textoPolitica.value = ''
  errorPolitica.value = ''
  modalPolitica.value = true
}

function abrirEditarPolitica(politica) {
  if (!auth.esAdmin || !politica?.id || politica.fija) return
  politicaEditando.value = politica
  textoPolitica.value = politica.texto
  errorPolitica.value = ''
  modalPolitica.value = true
}

function cerrarModalPolitica() {
  modalPolitica.value = false
  politicaEditando.value = null
  textoPolitica.value = ''
  errorPolitica.value = ''
}

// Publica una política nueva o guarda los cambios de una existente.
async function guardarPolitica() {
  if (!auth.esAdmin) return
  const texto = textoPolitica.value.trim()
  errorPolitica.value = ''

  if (texto.length < 10) {
    errorPolitica.value = 'Escribe al menos 10 caracteres.'
    return
  }
  if (texto.length > 1500) {
    errorPolitica.value = 'La política no puede pasar de 1500 caracteres.'
    return
  }

  const editando = politicaEditando.value
  guardandoPolitica.value = true
  try {
    if (editando) {
      await actualizar('politicasOperaciones', editando.id, {
        texto,
        updatedAt: serverTimestamp(),
      })
    } else {
      await crear('politicasOperaciones', { texto, orden: siguienteOrdenPolitica() })
    }
    await cargarPoliticas()
    cerrarModalPolitica()
    mostrar(editando ? 'Política actualizada.' : 'Política publicada en el Muro.')
  } catch (e) {
    console.error('No se pudo guardar la política', e)
    errorPolitica.value = 'No se pudo guardar. Revisa las reglas de Firestore.'
  } finally {
    guardandoPolitica.value = false
  }
}

// Deja un orden consecutivo cuando faltan valores o hay empates.
async function normalizarOrdenPoliticas() {
  const lista = politicas.value.filter((p) => !p.fija)
  if (!lista.length) return

  const lote = writeBatch(db)
  lista.forEach((politica, indice) => {
    lote.update(doc(db, 'politicasOperaciones', politica.id), { orden: indice + 1 })
  })
  await lote.commit()
  await cargarPoliticas()
}

// Sube o baja una política intercambiando su orden con la vecina.
async function moverPolitica(politica, direccion) {
  if (!auth.esAdmin || !politica?.id || politica.fija || moviendoPolitica.value) return

  const lista = politicas.value
  const indice = lista.findIndex((p) => p.id === politica.id)
  const destino = indice + direccion
  if (indice < 0 || destino < 0 || destino >= lista.length) return

  const vecina = lista[destino]
  moviendoPolitica.value = true
  errorPoliticas.value = ''
  try {
    if (!Number.isFinite(politica.orden) || !Number.isFinite(vecina.orden)) {
      await normalizarOrdenPoliticas()
      mostrar('Orden actualizado. Intenta mover de nuevo.')
      return
    }

    const lote = writeBatch(db)
    lote.update(doc(db, 'politicasOperaciones', politica.id), { orden: vecina.orden })
    lote.update(doc(db, 'politicasOperaciones', vecina.id), { orden: politica.orden })
    await lote.commit()

    const ordenActual = politica.orden
    const ordenVecina = vecina.orden
    politicasExtra.value = politicasExtra.value.map((p) => {
      if (p.id === politica.id) return { ...p, orden: ordenVecina }
      if (p.id === vecina.id) return { ...p, orden: ordenActual }
      return p
    })
    mostrar('Orden actualizado.')
  } catch (e) {
    console.error('No se pudo cambiar el orden', e)
    errorPoliticas.value = 'No se pudo cambiar el orden. Revisa las reglas de Firestore.'
  } finally {
    moviendoPolitica.value = false
  }
}

// Eliminar una política publicada. La regla de Firestore también exige ser Lina.
async function borrarPolitica(politica) {
  if (!auth.esAdmin || !politica?.id || politica.fija) return

  const resumen =
    politica.texto.length > 90 ? `${politica.texto.slice(0, 90)}…` : politica.texto
  if (!confirm(`¿Eliminar esta política del Muro?\n\n"${resumen}"`)) return

  borrandoPolitica.value = politica.id
  errorPoliticas.value = ''
  try {
    await eliminar('politicasOperaciones', politica.id)
    politicasExtra.value = politicasExtra.value.filter((p) => p.id !== politica.id)
    mostrar('Política eliminada del Muro.')
  } catch (e) {
    console.error('No se pudo eliminar la política', e)
    errorPoliticas.value = 'No se pudo eliminar. Revisa las reglas de Firestore.'
  } finally {
    borrandoPolitica.value = ''
  }
}

// Envía la sugerencia sin pedir nombre ni correo. Firestore guarda el texto y la fecha.
async function enviarSugerencia() {
  const texto = textoSugerencia.value.trim()
  errorSugerencia.value = ''

  if (texto.length < 10) {
    errorSugerencia.value = 'Escribe al menos 10 caracteres.'
    return
  }
  if (texto.length > 1500) {
    errorSugerencia.value = 'La sugerencia no puede pasar de 1500 caracteres.'
    return
  }
  if (!auth.usuario) {
    errorSugerencia.value = 'Espera un momento y vuelve a intentar.'
    return
  }

  enviandoSugerencia.value = true
  try {
    await crear('sugerenciasPoliticas', { texto })
    modalSugerencia.value = false
    textoSugerencia.value = ''
    mostrar('Sugerencia enviada. Gracias.')
  } catch (e) {
    console.error('No se pudo enviar la sugerencia', e)
    errorSugerencia.value =
      'No se pudo enviar la sugerencia. El buzón todavía no está habilitado.'
  } finally {
    enviandoSugerencia.value = false
  }
}

// Guardar
async function guardarPrestamo() {
  const f = formPrestamo.value
  const obj = {
    vehiculo: f.vehiculo,
    solicitante: f.solicitante,
    fechaSalida: f.fechaSalida,
    horaSalida: f.horaSalida || null,
    fechaEntrada: f.fechaEntrada || null,
    horaEntrada: f.horaEntrada || null,
    estado: estadoFormPrestamo.value,
    obs: f.obs,
  }
  guardando.value = true
  try {
    if (f.id) await actualizar('prestamos', f.id, obj)
    else await crear('prestamos', obj)
    await datos.recargar('prestamos')
    modalPrestamo.value = false
    borradorPrestamo.limpiar()
    mostrar(f.id ? 'Préstamo actualizado.' : 'Préstamo registrado.')
  } finally {
    guardando.value = false
  }
}

async function guardarReserva() {
  const f = formReserva.value
  const obj = {
    solicitante: f.solicitante,
    vehiculo: f.vehiculo,
    fecha: f.fecha,
    hora: f.hora,
  }
  guardando.value = true
  try {
    if (f.id) await actualizar('reservas', f.id, obj)
    else await crear('reservas', { ...obj, estado: 'Pendiente' })
    await datos.recargar('reservas')
    modalReserva.value = false
    borradorReserva.limpiar()
    mostrar(f.id ? 'Reserva actualizada.' : 'Reserva creada.')
  } finally {
    guardando.value = false
  }
}

async function guardarEquipo() {
  const f = formEquipo.value
  const obj = {
    fechaSalida: f.fechaSalida,
    entrega: f.entrega,
    depto: f.depto,
    equipo: f.equipo,
    ref: f.ref,
    cantidad: parseInt(f.cantidad) || 1,
    solicitante: f.solicitante,
    fechaEntrada: f.fechaEntrada || null,
    firma: f.firma || null,
  }
  guardando.value = true
  try {
    if (f.id) await actualizar('equipos', f.id, obj)
    else await crear('equipos', obj)
    await datos.recargar('equipos')
    modalEquipo.value = false
    borradorEquipo.limpiar()
    mostrar(f.id ? 'Préstamo de equipo actualizado.' : 'Préstamo de equipo registrado.')
  } finally {
    guardando.value = false
  }
}

// Confirmar reservas (solo admin): genera el préstamo automático
async function confirmarReserva(r) {
  if (!auth.esAdmin) return
  await actualizar('reservas', r.id, { estado: 'Solicitado' })
  await crear('prestamos', {
    vehiculo: r.vehiculo,
    solicitante: r.solicitante,
    fechaSalida: r.fecha,
    horaSalida: r.hora || null,
    fechaEntrada: null,
    horaEntrada: null,
    estado: 'En uso',
    obs: 'Generado desde reserva',
  })
  await datos.recargarVarias(['reservas', 'prestamos'])
  mostrar('Reserva confirmada. Préstamo creado.')
}

// Eliminar (solo admin)
async function eliminarPrestamo(item) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar préstamo?')) return
  await eliminar('prestamos', item.id)
  await datos.recargar('prestamos')
  mostrar('Préstamo eliminado.')
}

async function eliminarReserva(item) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar reserva?')) return
  await eliminar('reservas', item.id)
  if (formReserva.value.id === item.id) modalReserva.value = false
  await datos.recargar('reservas')
  mostrar('Reserva eliminada.')
}

async function eliminarEquipo(item) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar préstamo de equipo?')) return
  await eliminar('equipos', item.id)
  await datos.recargar('equipos')
  mostrar('Préstamo de equipo eliminado.')
}

function verFirma(dataUrl) {
  window.open(dataUrl, '_blank', 'width=400,height=200')
}
</script>

<template>
  <div>
    <AvisoToast :mensaje="aviso" />

    <header class="muro-hero">
      <div>
        <p class="muro-kicker">Clase Alpha · Logística</p>
        <h1>🌐 Muro público</h1>
        <p class="muro-lead">Reservas y préstamos visibles para todos.</p>
      </div>
      <span class="muro-chip">Vista pública</span>
    </header>

    <!-- Recordatorios para quienes llegan al muro sin iniciar sesión. -->
    <section class="politicas-muro" aria-label="Políticas del Área de Operaciones">
      <div class="politicas-head">
        <div>
          <p class="politicas-kicker">Antes de usar el muro</p>
          <h3>📌 Políticas del Área de Operaciones</h3>
        </div>
        <div class="politicas-acciones">
          <button class="btn btn-outline btn-sm" @click="abrirModalSugerencia">
            💡 Sugerir política
          </button>
          <button
            v-if="auth.esAdmin"
            class="btn btn-primary btn-sm"
            @click="abrirModalPolitica"
          >
            + Nueva política
          </button>
          <span class="politicas-doc">EN REVISIÓN - POR APROBAR</span>
        </div>
      </div>

      <ul v-if="politicas.length" class="politicas-grid">
        <li v-for="(politica, indice) in politicas" :key="politica.id">
          <span class="politica-numero">{{ indice + 1 }}</span>
          <span class="politica-texto">{{ politica.texto }}</span>
          <div v-if="auth.esAdmin && !politica.fija" class="politica-acciones">
            <button
              class="politica-mover"
              :disabled="indice === 0 || moviendoPolitica"
              title="Subir política"
              aria-label="Subir política"
              @click="moverPolitica(politica, -1)"
            >
              ↑
            </button>
            <button
              class="politica-mover"
              :disabled="indice === politicas.length - 1 || moviendoPolitica"
              title="Bajar política"
              aria-label="Bajar política"
              @click="moverPolitica(politica, 1)"
            >
              ↓
            </button>
            <button
              class="politica-editar"
              title="Editar política"
              aria-label="Editar política"
              @click="abrirEditarPolitica(politica)"
            >
              ✎
            </button>
            <button
              class="politica-eliminar"
              :disabled="borrandoPolitica === politica.id"
              title="Eliminar política"
              aria-label="Eliminar política"
              @click="borrarPolitica(politica)"
            >
              X
            </button>
          </div>
        </li>
      </ul>
      <div v-else class="muro-empty">Todavía no hay políticas publicadas.</div>

      <p v-if="cargandoPoliticas" class="politicas-estado">Cargando políticas nuevas…</p>
      <p v-else-if="errorPoliticas" class="aviso-inline aviso-error politicas-estado">
        {{ errorPoliticas }}
      </p>

      <details class="politicas-extra">
        <summary>Ver principios, prohibiciones y consecuencias</summary>
        <p>
          <strong>Principios:</strong> responsabilidad, puntualidad, orden, trabajo en equipo,
          comunicación efectiva y cuidado de los activos dentro y fuera de las instalaciones.
        </p>
        <p>
          <strong>Prohibido:</strong> prestar sin autorización, sacar sin registro, alterar
          inventarios, manipular sin capacitación, usar para fines personales u omitir daños.
        </p>
        <p>
          <strong>Si no se cumple:</strong> llamado verbal, llamado escrito, plan de mejora o
          aplicación del reglamento interno de trabajo.
        </p>
      </details>
    </section>

    <div class="muro-grid">
      <!-- Carros -->
      <section class="muro-card muro-card-carros">
        <div class="reserva-box reserva-box-carros">
          <div class="reserva-head">
            <span class="reserva-title">📅 Reservas</span>
            <span class="muro-count">{{ reservas.length }}</span>
            <button class="btn btn-outline btn-sm muro-btn" @click="abrirModalReserva()">
              + Reservar
            </button>
          </div>
          <div v-if="!reservas.length" class="muro-empty muro-empty-sm">Sin reservas por ahora.</div>
          <div v-for="r in reservas" :key="r.id" class="reserva-item">
            <span>
              <strong>{{ r.solicitante }}</strong> — {{ r.vehiculo }}
              <small>{{ r.fecha }} {{ r.hora }}</small>
            </span>
            <span class="reserva-actions">
              <span class="badge badge-yellow">Pendiente</span>
              <button
                v-if="auth.esAdmin"
                class="btn btn-sm btn-success muro-icon-btn"
                title="Confirmar reserva"
                @click="confirmarReserva(r)"
              >
                ✓
              </button>
              <!-- Editar queda disponible también para quien entra sin sesión. -->
              <button
                class="btn btn-sm btn-outline muro-reserva-btn"
                title="Editar reserva"
                @click="abrirModalReserva(r)"
              >
                Editar
              </button>
              <button
                v-if="auth.esAdmin"
                class="btn btn-sm btn-danger muro-icon-btn"
                title="Eliminar reserva"
                @click="eliminarReserva(r)"
              >
                🗑
              </button>
            </span>
          </div>
        </div>

        <div class="muro-card-head">
          <div>
            <h2>🚗 Préstamo de carros</h2>
            <p>{{ carrosEnUso }} en uso · {{ prestamos.length }} registros</p>
          </div>
          <button class="btn btn-primary btn-sm" @click="abrirModalPrestamo()">
            + Registrar
          </button>
        </div>

        <div v-if="!prestamos.length" class="muro-empty">🚗 No hay préstamos registrados.</div>
        <article v-for="p in prestamos" :key="p.id" class="loan-card">
          <div class="loan-top">
            <span class="loan-name">{{ p.vehiculo }}</span>
            <span class="badge" :class="p.estado === 'Devuelto' ? 'badge-green' : 'badge-yellow'">
              {{ p.estado }}
            </span>
          </div>
          <div class="loan-detail">
            <span>👤 {{ p.solicitante }}</span>
            <span>📅 {{ p.fechaSalida }}{{ p.horaSalida ? ' ' + p.horaSalida : '' }}</span>
            <span v-if="p.fechaEntrada">✅ {{ p.fechaEntrada }}</span>
            <span v-else class="loan-pending">⏳ Sin devolver</span>
          </div>
          <div class="loan-actions">
            <button class="btn btn-sm btn-outline" @click="abrirModalPrestamo(p)">Editar</button>
            <button
              v-if="auth.esAdmin"
              class="btn btn-sm btn-danger"
              title="Eliminar préstamo"
              @click="eliminarPrestamo(p)"
            >
              🗑
            </button>
          </div>
        </article>
      </section>

      <!-- Equipos -->
      <section class="muro-card muro-card-equipos">
        <div class="muro-card-head">
          <div>
            <h2>📦 Préstamo de equipos</h2>
            <p>{{ equiposPendientes }} pendientes · {{ equipos.length }} registros</p>
          </div>
          <button class="btn btn-primary btn-sm" @click="abrirModalEquipo()">+ Solicitar</button>
        </div>

        <!-- Reservas de equipos, el mismo panel de Préstamo Equipos -->
        <ReservasEquiposPanel compacto />

        <div v-if="!equipos.length" class="muro-empty">📦 No hay préstamos de equipos.</div>
        <article v-for="e in equipos" :key="e.id" class="loan-card">
          <div class="loan-top">
            <span class="loan-name">{{ e.equipo }}</span>
            <span class="badge" :class="e.fechaEntrada ? 'badge-green' : 'badge-yellow'">
              {{ e.fechaEntrada ? 'Devuelto' : 'Prestado' }}
            </span>
          </div>
          <div class="loan-detail">
            <span>👤 {{ e.solicitante }}</span>
            <span>📦 {{ e.entrega }}</span>
            <span>📅 {{ e.fechaSalida }}</span>
            <span v-if="e.ref">🔖 {{ e.ref }}</span>
            <span>×{{ e.cantidad }}</span>
            <span v-if="e.firma">
              ✍️
              <img
                class="loan-firma"
                :src="e.firma"
                alt="Firma"
                title="Ver firma"
                @click="verFirma(e.firma)"
              />
            </span>
            <span v-if="e.fechaEntrada">✅ {{ e.fechaEntrada }}</span>
            <span v-else class="loan-pending">⏳ Pendiente</span>
          </div>
          <div class="loan-actions">
            <button class="btn btn-sm btn-outline" @click="abrirModalEquipo(e)">Editar</button>
            <button
              v-if="auth.esAdmin"
              class="btn btn-sm btn-danger"
              title="Eliminar préstamo de equipo"
              @click="eliminarEquipo(e)"
            >
              🗑
            </button>
          </div>
        </article>
      </section>
    </div>

    <!-- Modal de préstamo de carro -->
    <BaseModal :abierto="modalPrestamo" @cerrar="modalPrestamo = false">
      <h2>{{ formPrestamo.id ? 'Editar préstamo' : 'Registrar préstamo' }}</h2>
      <p v-if="restauradoPrestamo" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarPrestamo">
        <div>
          <label>Vehículo</label>
          <select v-model="formPrestamo.vehiculo" required>
            <option value="" disabled>
              {{
                cargandoVehiculos
                  ? 'Cargando vehículos…'
                  : sinVehiculos
                    ? 'No hay vehículos disponibles'
                    : 'Seleccione'
              }}
            </option>
            <option v-for="v in opcionesVehiculos" :key="v.placa" :value="v.placa">
              {{ v.texto }}
            </option>
          </select>
          <button
            v-if="sinVehiculos"
            type="button"
            class="btn btn-outline btn-sm"
            style="margin-top: 0.35rem"
            @click="recargarVehiculos"
          >
            Recargar vehículos
          </button>
        </div>
        <div><label>Solicitante</label><input v-model="formPrestamo.solicitante" required /></div>
        <div><label>Fecha de salida</label><input v-model="formPrestamo.fechaSalida" type="date" required /></div>
        <div><label>Hora de salida</label><input v-model="formPrestamo.horaSalida" type="time" /></div>
        <div><label>Fecha de entrada</label><input v-model="formPrestamo.fechaEntrada" type="date" /></div>
        <div><label>Hora de entrada</label><input v-model="formPrestamo.horaEntrada" type="time" /></div>
        <div>
          <label>Estado</label>
          <input
            :value="estadoFormPrestamo"
            readonly
            style="background: #f3f4f6; font-weight: 600"
          />
        </div>
        <div class="full"><label>Observaciones</label><textarea v-model="formPrestamo.obs" rows="2" /></div>
        <div class="full" style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem">
          <button type="button" class="btn btn-outline" @click="modalPrestamo = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : 'Guardar' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de reserva -->
    <BaseModal :abierto="modalReserva" @cerrar="modalReserva = false">
      <h2>{{ formReserva.id ? 'Editar reserva' : 'Nueva reserva' }}</h2>
      <p v-if="restauradoReserva" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarReserva">
        <div><label>Solicitante</label><input v-model="formReserva.solicitante" required /></div>
        <div>
          <label>Vehículo</label>
          <select v-model="formReserva.vehiculo" required>
            <option value="" disabled>
              {{
                cargandoVehiculos
                  ? 'Cargando vehículos…'
                  : sinVehiculos
                    ? 'No hay vehículos disponibles'
                    : 'Seleccione'
              }}
            </option>
            <option v-for="v in opcionesVehiculos" :key="v.placa" :value="v.placa">
              {{ v.texto }}
            </option>
          </select>
          <button
            v-if="sinVehiculos"
            type="button"
            class="btn btn-outline btn-sm"
            style="margin-top: 0.35rem"
            @click="recargarVehiculos"
          >
            Recargar vehículos
          </button>
        </div>
        <div><label>Fecha</label><input v-model="formReserva.fecha" type="date" required /></div>
        <div><label>Hora</label><input v-model="formReserva.hora" type="time" required /></div>
        <div class="full" style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem">
          <button type="button" class="btn btn-outline" @click="modalReserva = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : formReserva.id ? 'Guardar cambios' : 'Solicitar' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de préstamo de equipo -->
    <BaseModal :abierto="modalEquipo" @cerrar="modalEquipo = false">
      <h2>{{ formEquipo.id ? 'Editar préstamo de equipo' : 'Registrar préstamo de equipo' }}</h2>
      <p v-if="restauradoEquipo" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarEquipo">
        <div><label>Fecha de salida</label><input v-model="formEquipo.fechaSalida" type="date" required /></div>
        <div><label>Quién entrega</label><input v-model="formEquipo.entrega" required /></div>
        <div>
          <label>Área</label>
          <select v-model="formEquipo.depto">
            <option value="">Seleccione</option>
            <option v-for="a in AREAS" :key="a" :value="a">{{ etiquetaArea(a) }}</option>
          </select>
        </div>
        <div><label>Equipo</label><input v-model="formEquipo.equipo" required /></div>
        <div><label>Referencia</label><input v-model="formEquipo.ref" /></div>
        <div><label>Cantidad</label><input v-model="formEquipo.cantidad" type="number" min="1" /></div>
        <div><label>Solicitante</label><input v-model="formEquipo.solicitante" required /></div>
        <div><label>Fecha de entrada</label><input v-model="formEquipo.fechaEntrada" type="date" /></div>
        <div class="full">
          <label>Firma</label>
          <FirmaCanvas v-model="formEquipo.firma" :alto="100" />
        </div>
        <div class="full" style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem">
          <button type="button" class="btn btn-outline" @click="modalEquipo = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : 'Guardar' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Buzón de sugerencias para las políticas -->
    <BaseModal :abierto="modalSugerencia" ancho="560px" @cerrar="modalSugerencia = false">
      <h2>Sugerir una política</h2>
      <p class="sugerencia-ayuda">
        Cuéntanos qué política de logística agregarías o qué cambiarías. La revisa Operaciones y no
        se publica automáticamente en el muro.
      </p>
      <form @submit.prevent="enviarSugerencia">
        <div class="full">
          <label>Tu sugerencia</label>
          <textarea
            v-model="textoSugerencia"
            rows="5"
            maxlength="1500"
            placeholder="Escribe aquí tu sugerencia…"
            required
          />
          <div class="sugerencia-contador">{{ textoSugerencia.length }}/1500</div>
        </div>
        <p v-if="errorSugerencia" class="full aviso-inline aviso-error">{{ errorSugerencia }}</p>
        <div
          class="full"
          style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem"
        >
          <button type="button" class="btn btn-outline" @click="modalSugerencia = false">
            Cancelar
          </button>
          <button type="submit" class="btn btn-primary" :disabled="enviandoSugerencia">
            {{ enviandoSugerencia ? 'Enviando…' : 'Enviar sugerencia' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Nueva política o edición. Solo aparece para el administrador. -->
    <BaseModal :abierto="modalPolitica" ancho="560px" @cerrar="cerrarModalPolitica">
      <h2>{{ politicaEditando ? 'Editar política' : 'Nueva política' }}</h2>
      <p class="sugerencia-ayuda">
        {{
          politicaEditando
            ? 'Los cambios se publican directamente en el Muro.'
            : 'Esta política se publica directamente en el Muro. Solo el administrador puede crearla.'
        }}
      </p>
      <form @submit.prevent="guardarPolitica">
        <div class="full">
          <label>Texto de la política</label>
          <textarea
            v-model="textoPolitica"
            rows="5"
            maxlength="1500"
            placeholder="Escribe aquí la política…"
            required
          />
          <div class="sugerencia-contador">{{ textoPolitica.length }}/1500</div>
        </div>
        <p v-if="errorPolitica" class="full aviso-inline aviso-error">{{ errorPolitica }}</p>
        <div
          class="full"
          style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem"
        >
          <button type="button" class="btn btn-outline" @click="cerrarModalPolitica">
            Cancelar
          </button>
          <button type="submit" class="btn btn-primary" :disabled="guardandoPolitica">
            {{
              guardandoPolitica
                ? 'Guardando…'
                : politicaEditando
                  ? 'Guardar cambios'
                  : 'Publicar política'
            }}
          </button>
        </div>
      </form>
    </BaseModal>
  </div>
</template>

<style scoped>
.muro-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
  padding: 1.15rem 1.35rem;
  border-radius: 16px;
  color: #fff;
  background: linear-gradient(135deg, #0f3460 0%, #2563eb 100%);
  box-shadow: 0 8px 20px rgba(15, 52, 96, 0.18);
}
.muro-kicker {
  margin: 0 0 0.25rem;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.75;
}
.muro-hero h1 {
  margin: 0;
  font-size: 1.4rem;
}
.muro-lead {
  margin: 0.3rem 0 0;
  font-size: 0.82rem;
  opacity: 0.85;
}
.muro-chip {
  padding: 0.28rem 0.65rem;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 0.7rem;
  font-weight: 700;
}

.muro-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1rem;
  align-items: start;
}
.muro-card {
  padding: 1rem;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.muro-card-carros {
  border-top: 3px solid #2563eb;
}
.muro-card-equipos {
  border-top: 3px solid #0d9488;
}
.muro-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}
.muro-card-head h2 {
  margin: 0;
  font-size: 1rem;
  color: #0f3460;
}
.muro-card-head p {
  margin: 0.2rem 0 0;
  font-size: 0.72rem;
  color: #6b7280;
}
.muro-count {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 0.68rem;
  font-weight: 700;
}
.muro-btn {
  font-size: 0.7rem;
}
.muro-icon-btn {
  padding: 0.2rem 0.5rem;
  font-size: 0.7rem;
}
.muro-reserva-btn {
  padding: 0.2rem 0.5rem;
  font-size: 0.68rem;
}
.muro-empty {
  padding: 1rem;
  text-align: center;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  background: #f8fafc;
  color: #64748b;
  font-size: 0.8rem;
}
.muro-empty-sm {
  padding: 0.55rem;
  font-size: 0.75rem;
}

.reserva-box {
  padding: 0.8rem;
  margin-bottom: 0.9rem;
  border-radius: 12px;
}
.reserva-box-carros {
  background: #fffbeb;
  border: 1px solid #fde68a;
}
.reserva-head {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-bottom: 0.55rem;
}
.reserva-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: #92400e;
}
.reserva-head .muro-btn {
  margin-left: auto;
}
.reserva-item {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding: 0.45rem 0;
  border-top: 1px solid #fef3c7;
  font-size: 0.76rem;
  color: #78350f;
}
.reserva-item:first-of-type {
  border-top: 0;
}
.reserva-item small {
  display: block;
  margin-top: 0.1rem;
  color: #a16207;
  font-size: 0.68rem;
}
.reserva-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.loan-card {
  position: relative;
  padding: 0.75rem 0.85rem 0.7rem;
  margin-bottom: 0.55rem;
  background: #f8fafc;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
}
.loan-card::before {
  content: '';
  position: absolute;
  top: 0.65rem;
  bottom: 0.65rem;
  left: 0;
  width: 3px;
  border-radius: 999px;
  background: #cbd5e1;
}
.loan-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 0.25rem;
  padding-left: 0.35rem;
}
.loan-name {
  font-size: 0.85rem;
  font-weight: 700;
  color: #0f3460;
}
.loan-detail {
  display: flex;
  gap: 0.4rem 0.75rem;
  flex-wrap: wrap;
  padding-left: 0.35rem;
  font-size: 0.74rem;
  color: #6b7280;
}
.loan-pending {
  color: #dc2626;
  font-weight: 600;
}
.loan-actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.5rem;
  padding-left: 0.35rem;
}
.loan-actions .btn {
  padding: 0.18rem 0.45rem;
  font-size: 0.68rem;
}
.loan-firma {
  height: 18px;
  vertical-align: middle;
  cursor: pointer;
  border-radius: 4px;
}

.politicas-muro {
  margin-bottom: 1rem;
  padding: 1rem 1.1rem;
  border: 1px solid #fcd34d;
  border-left: 4px solid #f59e0b;
  border-radius: 14px;
  background: #fffbeb;
}
.politicas-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}
.politicas-kicker {
  margin: 0 0 0.2rem;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #92400e;
}
.politicas-head h3 {
  margin: 0;
  font-size: 1rem;
  color: #78350f;
}
.politicas-acciones {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.politicas-acciones .btn-outline {
  color: #92400e;
  border-color: #f59e0b;
  background: #fff;
}
.politicas-acciones .btn-outline:hover {
  background: #fef3c7;
}
.politicas-acciones .btn-primary {
  background: #0f3460;
  border-color: #0f3460;
  color: #fff;
}
.politicas-acciones .btn-primary:hover {
  background: #164b82;
}
.politicas-estado {
  margin: 0.6rem 0 0;
  font-size: 0.7rem;
}
.politicas-doc {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.6rem;
  border: 1px solid #f59e0b;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.politicas-doc::before {
  content: '';
  flex: 0 0 auto;
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: #d97706;
}
.politicas-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.politicas-grid li {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  font-size: 0.78rem;
  line-height: 1.35;
  color: #78350f;
}
.politica-numero {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 50%;
  background: #f59e0b;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 700;
}

.politica-texto {
  flex: 1 1 auto;
  min-width: 0;
}

.politica-acciones {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
}

.politica-mover,
.politica-editar,
.politica-eliminar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.15rem;
  height: 1.15rem;
  border: 0;
  border-radius: 50%;
  background: transparent;
  padding: 0;
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  opacity: 0.65;
}

.politica-mover,
.politica-editar {
  color: #92400e;
}

.politica-eliminar {
  color: #b91c1c;
}

.politica-mover:hover,
.politica-editar:hover {
  background: #fef3c7;
  opacity: 1;
}

.politica-eliminar:hover {
  background: #fee2e2;
  opacity: 1;
}

.politica-mover:disabled {
  cursor: default;
  opacity: 0.25;
}

.politica-eliminar:disabled {
  cursor: wait;
  opacity: 0.35;
}
.politicas-extra {
  margin-top: 0.75rem;
  padding-top: 0.6rem;
  border-top: 1px dashed #fcd34d;
  font-size: 0.75rem;
  color: #78350f;
}
.politicas-extra summary {
  cursor: pointer;
  font-weight: 700;
  color: #92400e;
}
.politicas-extra p {
  margin: 0.45rem 0 0;
  line-height: 1.4;
}

.sugerencia-ayuda {
  margin: -0.35rem 0 1rem;
  color: #6b7280;
  font-size: 0.8rem;
  line-height: 1.4;
}
.sugerencia-contador {
  margin-top: 0.25rem;
  color: #9ca3af;
  font-size: 0.7rem;
  text-align: right;
}

:deep(.badge) {
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 700;
}

@media (max-width: 860px) {
  .muro-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  .muro-hero {
    align-items: flex-start;
    flex-direction: column;
  }
  .politicas-grid {
    grid-template-columns: 1fr;
  }
  .reserva-head .muro-btn {
    width: 100%;
    margin-left: 0;
  }
}
</style>
