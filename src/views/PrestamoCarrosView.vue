<script setup>
// Control de préstamos y reservas de carros.
// La hora de entrada marca el préstamo como Devuelto; el filtro por vehículo
// también se aplica en estas tablas.
import { computed, ref } from 'vue'
import AvisoToast from '@/components/ui/AvisoToast.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { actualizar, crear, eliminar } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { useFiltroStore } from '@/stores/filtro'
import { useAviso } from '@/composables/useAviso'
import { useBorrador } from '@/composables/useBorrador'
import { ahora, hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()
const filtro = useFiltroStore()
const { aviso, mostrar } = useAviso()

// Lo último registrado se muestra primero. El filtro global por vehículo
// también se aplica aquí.
const prestamos = computed(() => [...filtro.filtrar(datos.prestamos)].reverse())
const reservas = computed(() => [...filtro.filtrar(datos.reservas)].reverse())

// Los préstamos activos se listan tal como se registraron.
const prestamosActivos = computed(() =>
  filtro.filtrar(datos.prestamos).filter((p) => p.estado === 'En uso'),
)

// Placas disponibles para el selector.
const opcionesVehiculos = computed(() =>
  datos.vehiculos.map((v) => ({
    placa: v.placa,
    texto: `${v.placa} - ${v.marca} ${v.modelo}`,
  })),
)

// Si la placa está en el catálogo, se muestra esa.
function placaDe(p) {
  return datos.vehiculos.find((v) => v.placa === p.vehiculo)?.placa || p.vehiculo
}

// El estado se calcula al mostrar la tabla.
function estadoPrestamo(p) {
  if (p.estado === 'Devuelto') return { clase: 'badge-green', texto: 'Devuelto' }
  const salida = new Date(p.fechaSalida + 'T' + (p.horaSalida || '00:00'))
  const diffHoras = (new Date() - salida) / (1000 * 60 * 60)
  if (diffHoras > 24) return { clase: 'badge-gray', texto: 'Atrasado' }
  return { clase: 'badge-yellow', texto: 'En uso' }
}

// Tiempo que lleva desde la salida.
function tiempoTranscurrido(p) {
  const salida = new Date(p.fechaSalida + 'T' + (p.horaSalida || '00:00'))
  const ms = new Date() - salida
  const horas = Math.floor(ms / (1000 * 60 * 60))
  const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60))
  return `${horas}h ${mins}m`
}

// Números que se muestran arriba para tener el panorama de un vistazo.
const resumen = computed(() => ({
  enUso: prestamosActivos.value.length,
  pendientes: reservas.value.filter((r) => r.estado !== 'Solicitado').length,
  devueltos: prestamos.value.filter((p) => p.estado === 'Devuelto').length,
  atrasados: prestamos.value.filter((p) => estadoPrestamo(p).texto === 'Atrasado').length,
}))

// ---------------------------------------------------------------
// Agrupación por mes
// ---------------------------------------------------------------
const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

// Toma los primeros 7 caracteres de una fecha ISO (AAAA-MM).
function claveMes(fecha) {
  const texto = String(fecha || '').slice(0, 7)
  return /^\d{4}-\d{2}$/.test(texto) ? texto : 'sin-fecha'
}

function etiquetaMes(clave) {
  if (clave === 'sin-fecha') return 'Sin fecha'
  const [anio, mes] = clave.split('-')
  const nombre = MESES[Number(mes) - 1]
  return nombre ? `${nombre} ${anio}` : 'Sin fecha'
}

function valorFecha(item, campoFecha, campoHora) {
  return `${item[campoFecha] || ''}T${item[campoHora] || '00:00'}`
}

// Agrupa y ordena los meses del más reciente al más antiguo. Dentro de cada
// mes, lo último programado o registrado queda primero.
function agruparPorMes(lista, campoFecha, campoHora) {
  const grupos = new Map()
  lista.forEach((item) => {
    const clave = claveMes(item[campoFecha])
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave).push(item)
  })

  return [...grupos.entries()]
    .sort(([a], [b]) => {
      if (a === 'sin-fecha') return 1
      if (b === 'sin-fecha') return -1
      return b.localeCompare(a)
    })
    .map(([clave, items]) => ({
      clave,
      etiqueta: etiquetaMes(clave),
      items: [...items].sort((a, b) =>
        valorFecha(b, campoFecha, campoHora).localeCompare(valorFecha(a, campoFecha, campoHora)),
      ),
    }))
}

const gruposReservas = computed(() =>
  agruparPorMes(reservas.value, 'fecha', 'hora').map((grupo) => ({
    ...grupo,
    pendientes: grupo.items.filter((r) => r.estado !== 'Solicitado').length,
    confirmadas: grupo.items.filter((r) => r.estado === 'Solicitado').length,
  })),
)

const gruposPrestamos = computed(() =>
  agruparPorMes(prestamos.value, 'fechaSalida', 'horaSalida').map((grupo) => ({
    ...grupo,
    enUso: grupo.items.filter((p) => p.estado === 'En uso').length,
    devueltos: grupo.items.filter((p) => p.estado === 'Devuelto').length,
    atrasados: grupo.items.filter((p) => estadoPrestamo(p).texto === 'Atrasado').length,
  })),
)

// El mes actual arranca abierto en reservas para no perder de vista lo próximo.
// Los préstamos quedan cerrados y se abren solo cuando se necesitan.
const reservasAbiertas = ref(new Set([claveMes(hoy())]))
const prestamosAbiertos = ref(new Set())

function estaAbiertoReservas(clave) {
  return reservasAbiertas.value.has(clave)
}

function alternarReservas(clave) {
  const abiertos = new Set(reservasAbiertas.value)
  if (abiertos.has(clave)) abiertos.delete(clave)
  else abiertos.add(clave)
  reservasAbiertas.value = abiertos
}

function estaAbiertoPrestamos(clave) {
  return prestamosAbiertos.value.has(clave)
}

function alternarPrestamos(clave) {
  const abiertos = new Set(prestamosAbiertos.value)
  if (abiertos.has(clave)) abiertos.delete(clave)
  else abiertos.add(clave)
  prestamosAbiertos.value = abiertos
}

// Modales
const modalPrestamo = ref(false)
const modalReserva = ref(false)
const guardando = ref(false)

const formPrestamo = ref({})
const formReserva = ref({})

// Si Lina recarga a mitad del formulario, no pierde lo escrito.
const borradorPrestamo = useBorrador({
  clave: 'admin:prestamo-carro',
  fuente: formPrestamo,
  activo: () => modalPrestamo.value && !formPrestamo.value.id,
  alRestaurar: () => {
    modalPrestamo.value = true
  },
})
const restauradoPrestamo = borradorPrestamo.restaurado

const borradorReserva = useBorrador({
  clave: 'admin:reserva-carro',
  fuente: formReserva,
  activo: () => modalReserva.value && !formReserva.value.id,
  alRestaurar: () => {
    modalReserva.value = true
  },
})
const restauradoReserva = borradorReserva.restaurado

// Con hora de entrada, el préstamo queda como Devuelto.
const estadoFormPrestamo = computed(() => (formPrestamo.value.horaEntrada ? 'Devuelto' : 'En uso'))

// Con item se edita; sin item se abre uno nuevo.
function abrirModalPrestamo(item) {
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
        // Si hay un filtro global activo, se preselecciona esa placa.
        vehiculo: filtro.vehiculo || '',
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

// Con item se edita; sin item se crea una reserva nueva. Editar queda abierto
// para Lina y para visitantes; Confirmar y Eliminar siguen solo para admin.
function abrirModalReserva(item) {
  formReserva.value = item
    ? {
        id: item.id,
        solicitante: item.solicitante || '',
        vehiculo: item.vehiculo || '',
        fecha: item.fecha || '',
        hora: item.hora || '',
      }
    : {
        id: null,
        solicitante: '',
        vehiculo: filtro.vehiculo || '',
        fecha: hoy(),
        hora: ahora(),
      }
  modalReserva.value = true
  if (!item) borradorReserva.reiniciar()
}

// Guardar
async function guardarPrestamo() {
  const f = formPrestamo.value
  const obj = {
    vehiculo: f.vehiculo,
    solicitante: f.solicitante,
    fechaSalida: f.fechaSalida,
    horaSalida: f.horaSalida,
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
  // Un vehículo no se puede reservar dos veces el mismo día; al editar se
  // excluye la propia reserva.
  const conflicto = datos.reservas.some(
    (r) => r.id !== f.id && r.vehiculo === f.vehiculo && r.fecha === f.fecha,
  )
  if (conflicto) {
    alert('El vehículo ya tiene una reserva en esta fecha.')
    return
  }
  const obj = {
    solicitante: f.solicitante,
    vehiculo: f.vehiculo,
    fecha: f.fecha,
    hora: f.hora,
    // Al editar, la reserva también vuelve a quedar pendiente.
    estado: 'Pendiente',
  }
  guardando.value = true
  try {
    if (f.id) await actualizar('reservas', f.id, obj)
    else await crear('reservas', obj)
    await datos.recargar('reservas')
    modalReserva.value = false
    borradorReserva.limpiar()
    mostrar(f.id ? 'Reserva actualizada.' : 'Reserva creada.')
  } finally {
    guardando.value = false
  }
}

// Confirmar reserva (solo admin): genera el préstamo automático.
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
async function eliminarPrestamo(p) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar préstamo?')) return
  await eliminar('prestamos', p.id)
  await datos.recargar('prestamos')
  mostrar('Préstamo eliminado.')
}

async function eliminarReserva(r) {
  // La comprobación mantiene esta acción solo para el admin.
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar reserva?')) return
  await eliminar('reservas', r.id)
  await datos.recargar('reservas')
  mostrar('Reserva eliminada.')
}
</script>

<template>
  <div class="pc-page">
    <AvisoToast :mensaje="aviso" />

    <!-- Encabezado -->
    <header class="pc-hero">
      <div>
        <p class="pc-kicker">Control de carros</p>
        <h1>Préstamos y reservas</h1>
        <p class="pc-lead">Lo que está en uso, lo que viene y lo que ya volvió.</p>
      </div>
      <div class="pc-hero-actions">
        <button class="btn btn-outline" @click="abrirModalReserva()">📅 Reservar</button>
        <button class="btn btn-primary" @click="abrirModalPrestamo()">+ Registrar préstamo</button>
      </div>
    </header>

    <!-- Resumen rápido -->
    <div class="pc-stats">
      <article class="pc-stat pc-stat-blue">
        <span class="pc-stat-icon">🚗</span>
        <div>
          <strong>{{ resumen.enUso }}</strong>
          <span>En uso ahora</span>
        </div>
      </article>
      <article class="pc-stat pc-stat-amber">
        <span class="pc-stat-icon">📅</span>
        <div>
          <strong>{{ resumen.pendientes }}</strong>
          <span>Reservas pendientes</span>
        </div>
      </article>
      <article class="pc-stat pc-stat-green">
        <span class="pc-stat-icon">✅</span>
        <div>
          <strong>{{ resumen.devueltos }}</strong>
          <span>Devueltos</span>
        </div>
      </article>
      <article class="pc-stat pc-stat-red">
        <span class="pc-stat-icon">⏰</span>
        <div>
          <strong>{{ resumen.atrasados }}</strong>
          <span>Atrasados</span>
        </div>
      </article>
    </div>

    <!-- En uso -->
    <section class="pc-section">
      <div class="pc-section-head">
        <div>
          <h2>🚙 En uso actualmente</h2>
          <p>Al registrar la hora de entrada, el préstamo pasa a Devuelto.</p>
        </div>
        <span class="pc-count">{{ resumen.enUso }} activos</span>
      </div>
      <div v-if="!prestamosActivos.length" class="pc-empty">🚗 No hay vehículos en uso.</div>
      <div v-else class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Vehículo</th>
              <th>Solicitante</th>
              <th>Salida</th>
              <th>Hora</th>
              <th>Tiempo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in prestamosActivos" :key="p.id">
              <td><strong>{{ placaDe(p) }}</strong></td>
              <td>{{ p.solicitante }}</td>
              <td>{{ p.fechaSalida }}</td>
              <td>{{ p.horaSalida || '-' }}</td>
              <td class="pc-time">{{ tiempoTranscurrido(p) }}</td>
              <td>
                <div class="pc-actions">
                  <button class="btn btn-sm btn-outline" @click="abrirModalPrestamo(p)">
                    Editar
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Reservas agrupadas por mes -->
    <section class="pc-section">
      <div class="pc-section-head">
        <div>
          <h2>📅 Reservas</h2>
          <p>Al confirmar una reserva se crea su préstamo automáticamente.</p>
        </div>
        <span class="pc-count">{{ resumen.pendientes }} pendientes</span>
      </div>
      <div v-if="!gruposReservas.length" class="pc-empty">📅 No hay reservas.</div>
      <div v-else class="pc-month-grid">
        <article
          v-for="grupo in gruposReservas"
          :key="grupo.clave"
          class="pc-month-card"
          :class="{ abierto: estaAbiertoReservas(grupo.clave) }"
        >
          <button
            type="button"
            class="pc-month-head"
            :aria-expanded="estaAbiertoReservas(grupo.clave)"
            @click="alternarReservas(grupo.clave)"
          >
            <span class="pc-month-title">
              <span class="pc-month-chevron">▸</span>
              <strong>{{ grupo.etiqueta }}</strong>
              <span class="pc-month-count">
                {{ grupo.items.length }} reserva{{ grupo.items.length === 1 ? '' : 's' }}
              </span>
            </span>
            <span class="pc-month-meta">
              <span class="pc-mini pc-mini-amber">{{ grupo.pendientes }} pendientes</span>
              <span class="pc-mini pc-mini-green">{{ grupo.confirmadas }} confirmadas</span>
            </span>
          </button>
          <div v-show="estaAbiertoReservas(grupo.clave)" class="pc-month-body">
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Solicitante</th>
                    <th>Vehículo</th>
                    <th>Fecha</th>
                    <th>Hora</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in grupo.items" :key="r.id">
                    <td><strong>{{ r.solicitante }}</strong></td>
                    <td>{{ placaDe(r) }}</td>
                    <td>{{ r.fecha }}</td>
                    <td>{{ r.hora }}</td>
                    <td>
                      <span
                        class="badge"
                        :class="r.estado === 'Solicitado' ? 'badge-green' : 'badge-yellow'"
                      >
                        {{ r.estado === 'Solicitado' ? 'Solicitado' : 'Pendiente' }}
                      </span>
                    </td>
                    <td>
                      <div class="pc-actions">
                        <button
                          v-if="auth.esAdmin && r.estado !== 'Solicitado'"
                          class="btn btn-sm btn-outline"
                          style="color:#065f46;border-color:#065f46"
                          @click="confirmarReserva(r)"
                        >
                          ✓ Confirmar
                        </button>
                        <button class="btn btn-sm btn-outline" @click="abrirModalReserva(r)">
                          Editar
                        </button>
                        <button
                          v-if="auth.esAdmin"
                          class="btn btn-sm btn-danger"
                          @click="eliminarReserva(r)"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Préstamos registrados agrupados por mes -->
    <section class="pc-section">
      <div class="pc-section-head">
        <div>
          <h2>📖 Préstamos registrados</h2>
          <p>Historial completo de salidas y devoluciones.</p>
        </div>
        <span class="pc-count">{{ prestamos.length }} registros</span>
      </div>
      <div v-if="!gruposPrestamos.length" class="pc-empty">📖 No hay préstamos registrados.</div>
      <div v-else class="pc-month-grid">
        <article
          v-for="grupo in gruposPrestamos"
          :key="grupo.clave"
          class="pc-month-card"
          :class="{ abierto: estaAbiertoPrestamos(grupo.clave) }"
        >
          <button
            type="button"
            class="pc-month-head"
            :aria-expanded="estaAbiertoPrestamos(grupo.clave)"
            @click="alternarPrestamos(grupo.clave)"
          >
            <span class="pc-month-title">
              <span class="pc-month-chevron">▸</span>
              <strong>{{ grupo.etiqueta }}</strong>
              <span class="pc-month-count">
                {{ grupo.items.length }} registro{{ grupo.items.length === 1 ? '' : 's' }}
              </span>
            </span>
            <span class="pc-month-meta">
              <span class="pc-mini pc-mini-blue">{{ grupo.enUso }} en uso</span>
              <span class="pc-mini pc-mini-green">{{ grupo.devueltos }} devueltos</span>
              <span v-if="grupo.atrasados" class="pc-mini pc-mini-red">
                {{ grupo.atrasados }} atrasados
              </span>
            </span>
          </button>
          <div v-show="estaAbiertoPrestamos(grupo.clave)" class="pc-month-body">
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Salida</th>
                    <th>Hora</th>
                    <th>Vehículo</th>
                    <th>Solicitante</th>
                    <th>Entrada</th>
                    <th>Hora</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="p in grupo.items" :key="p.id">
                    <td>{{ p.fechaSalida }}</td>
                    <td>{{ p.horaSalida || '-' }}</td>
                    <td><strong>{{ placaDe(p) }}</strong></td>
                    <td>{{ p.solicitante }}</td>
                    <td>{{ p.fechaEntrada || '-' }}</td>
                    <td>{{ p.horaEntrada || '-' }}</td>
                    <td>
                      <span class="badge" :class="estadoPrestamo(p).clase">
                        {{ estadoPrestamo(p).texto }}
                      </span>
                    </td>
                    <td>
                      <div class="pc-actions">
                        <button class="btn btn-sm btn-outline" @click="abrirModalPrestamo(p)">
                          Editar
                        </button>
                        <button
                          v-if="auth.esAdmin"
                          class="btn btn-sm btn-danger"
                          @click="eliminarPrestamo(p)"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Modal de préstamo -->
    <BaseModal :abierto="modalPrestamo" @cerrar="modalPrestamo = false">
      <h2>{{ formPrestamo.id ? 'Editar préstamo' : 'Registrar préstamo' }}</h2>
      <p v-if="restauradoPrestamo" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarPrestamo">
        <div>
          <label>Vehículo</label>
          <select v-model="formPrestamo.vehiculo" required>
            <option value="">
              {{ opcionesVehiculos.length ? 'Seleccione vehículo' : 'No hay vehículos' }}
            </option>
            <option v-for="v in opcionesVehiculos" :key="v.placa" :value="v.placa">
              {{ v.texto }}
            </option>
          </select>
        </div>
        <div><label>Solicitante</label><input v-model="formPrestamo.solicitante" required /></div>
        <div>
          <label>Fecha de salida</label>
          <input v-model="formPrestamo.fechaSalida" type="date" required />
        </div>
        <div><label>Hora de salida</label><input v-model="formPrestamo.horaSalida" type="time" required /></div>
        <div><label>Fecha de entrada</label><input v-model="formPrestamo.fechaEntrada" type="date" /></div>
        <div><label>Hora de entrada</label><input v-model="formPrestamo.horaEntrada" type="time" /></div>
        <div>
          <label>Estado</label>
          <input
            :value="estadoFormPrestamo === 'Devuelto' ? 'Devuelto' : 'En uso'"
            readonly
            style="background: #f3f4f6; font-weight: 600"
          />
        </div>
        <div class="full"><label>Observaciones</label><textarea v-model="formPrestamo.obs" rows="2"></textarea></div>
        <div class="full" style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:.5rem">
          <button type="button" class="btn btn-outline" @click="modalPrestamo = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : 'Guardar' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de reserva -->
    <BaseModal :abierto="modalReserva" @cerrar="modalReserva = false">
      <h2>{{ formReserva.id ? 'Editar reserva' : 'Registrar reserva' }}</h2>
      <p v-if="restauradoReserva" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarReserva">
        <div><label>Solicitante</label><input v-model="formReserva.solicitante" required /></div>
        <div>
          <label>Vehículo</label>
          <select v-model="formReserva.vehiculo" required>
            <option value="">
              {{ opcionesVehiculos.length ? 'Seleccione vehículo' : 'No hay vehículos' }}
            </option>
            <option v-for="v in opcionesVehiculos" :key="v.placa" :value="v.placa">
              {{ v.texto }}
            </option>
          </select>
        </div>
        <div><label>Fecha</label><input v-model="formReserva.fecha" type="date" required /></div>
        <div><label>Hora</label><input v-model="formReserva.hora" type="time" required /></div>
        <div class="full" style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:.5rem">
          <button type="button" class="btn btn-outline" @click="modalReserva = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="guardando">
            {{ guardando ? 'Guardando…' : 'Guardar' }}
          </button>
        </div>
      </form>
    </BaseModal>
  </div>
</template>

<style scoped>
.pc-page {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
}

.pc-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1.2rem 1.4rem;
  border-radius: 16px;
  color: #fff;
  background: linear-gradient(135deg, #0f3460 0%, #1d4ed8 100%);
  box-shadow: 0 8px 20px rgba(15, 52, 96, 0.18);
}
.pc-kicker {
  margin: 0 0 0.25rem;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.75;
}
.pc-hero h1 {
  margin: 0;
  font-size: 1.45rem;
}
.pc-lead {
  margin: 0.3rem 0 0;
  font-size: 0.82rem;
  opacity: 0.85;
}
.pc-hero-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.pc-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}
.pc-stat {
  --pc-color: #3b82f6;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.85rem;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-left: 4px solid var(--pc-color);
  border-radius: 12px;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
}
.pc-stat-blue { --pc-color: #3b82f6; }
.pc-stat-amber { --pc-color: #f59e0b; }
.pc-stat-green { --pc-color: #10b981; }
.pc-stat-red { --pc-color: #ef4444; }
.pc-stat-icon {
  font-size: 1.35rem;
  line-height: 1;
}
.pc-stat strong {
  display: block;
  font-size: 1.35rem;
  line-height: 1;
  color: #0f3460;
}
.pc-stat span:not(.pc-stat-icon) {
  font-size: 0.72rem;
  color: #6b7280;
}

.pc-section {
  padding: 1rem;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 14px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.pc-section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}
.pc-section-head h2 {
  margin: 0;
  font-size: 1rem;
  color: #0f3460;
}
.pc-section-head p {
  margin: 0.2rem 0 0;
  font-size: 0.75rem;
  color: #6b7280;
}
.pc-count {
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
}
.pc-empty {
  padding: 1.2rem;
  text-align: center;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  background: #f8fafc;
  color: #64748b;
  font-size: 0.85rem;
}
.pc-actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}
.pc-time {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #0f3460;
}

/* Tarjetas por mes: cerradas ocupan poco y al abrirse usan todo el ancho. */
.pc-month-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 0.7rem;
  align-items: start;
}
.pc-month-card {
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  background: #fff;
  overflow: hidden;
  transition:
    box-shadow 0.15s ease,
    border-color 0.15s ease;
}
.pc-month-card.abierto {
  grid-column: 1 / -1;
  border-color: #bfdbfe;
  box-shadow: 0 6px 18px rgba(15, 52, 96, 0.08);
}
.pc-month-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  width: 100%;
  padding: 0.7rem 0.8rem;
  border: 0;
  background: #f8fafc;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.pc-month-head:hover {
  background: #f1f5f9;
}
.pc-month-card.abierto .pc-month-head {
  background: #eff6ff;
  border-bottom: 1px solid #dbeafe;
}
.pc-month-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  flex-wrap: wrap;
  color: #0f3460;
}
.pc-month-title strong {
  font-size: 0.88rem;
}
.pc-month-count {
  color: #64748b;
  font-size: 0.7rem;
  white-space: nowrap;
}
.pc-month-chevron {
  display: inline-block;
  color: #2563eb;
  font-size: 0.85rem;
  line-height: 1;
  transition: transform 0.15s ease;
}
.pc-month-card.abierto .pc-month-chevron {
  transform: rotate(90deg);
}
.pc-month-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.3rem;
  flex-wrap: wrap;
}
.pc-mini {
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  font-size: 0.64rem;
  font-weight: 700;
  white-space: nowrap;
}
.pc-mini-amber {
  background: #fef3c7;
  color: #92400e;
}
.pc-mini-green {
  background: #d1fae5;
  color: #065f46;
}
.pc-mini-blue {
  background: #dbeafe;
  color: #1e40af;
}
.pc-mini-red {
  background: #fee2e2;
  color: #991b1b;
}
.pc-month-body {
  padding: 0.2rem 0.65rem 0.65rem;
}

:deep(table) {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.82rem;
}
:deep(th) {
  padding: 0.55rem 0.6rem;
  text-align: left;
  font-size: 0.68rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #64748b;
  background: #f8fafc;
  border-bottom: 1px solid #e5e7eb;
}
:deep(td) {
  padding: 0.65rem 0.6rem;
  border-bottom: 1px solid #f1f5f9;
}
:deep(tbody tr:hover) {
  background: #f8fafc;
}
:deep(.badge) {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
}
:deep(.btn-sm) {
  border-radius: 8px;
}

@media (max-width: 900px) {
  .pc-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .pc-hero {
    align-items: flex-start;
    flex-direction: column;
  }
  .pc-hero-actions {
    width: 100%;
  }
  .pc-hero-actions .btn {
    flex: 1;
  }
  .pc-stats {
    grid-template-columns: 1fr;
  }
  .pc-month-head {
    align-items: flex-start;
    flex-direction: column;
  }
  .pc-month-meta {
    justify-content: flex-start;
  }
}
</style>
