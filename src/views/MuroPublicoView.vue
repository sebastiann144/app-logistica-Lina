<script setup>
// Muro público: reservas y préstamos de carros y equipos a la vista de todos.
import { computed, ref } from 'vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import FirmaCanvas from '@/components/ui/FirmaCanvas.vue'
import ReservasEquiposPanel from '@/components/equipos/ReservasEquiposPanel.vue'
import { actualizar, crear, eliminar } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { useBorrador } from '@/composables/useBorrador'
import { AREAS, etiquetaArea } from '@/utils/areas'
import { ahora, hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()

// Lo último registrado se muestra primero.
const prestamos = computed(() => [...datos.prestamos].reverse())
const equipos = computed(() => [...datos.equipos].reverse())
// Una reserva confirmada pasa a estado "Solicitado" y sale de la lista.
const reservas = computed(() => datos.reservas.filter((r) => r.estado !== 'Solicitado'))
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
  datos.prestamos.forEach((p) => agregar(p.vehiculo, `${p.vehiculo} (prestamo anterior)`))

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

const formPrestamo = ref({})
const formReserva = ref({})
const formEquipo = ref({})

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
  activo: () => modalReserva.value,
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

async function abrirModalReserva() {
  await asegurarVehiculos()
  formReserva.value = { solicitante: '', vehiculo: '', fecha: hoy(), hora: ahora() }
  modalReserva.value = true
  borradorReserva.reiniciar()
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
  if (f.id) await actualizar('prestamos', f.id, obj)
  else await crear('prestamos', obj)
  await datos.recargar('prestamos')
  modalPrestamo.value = false
  borradorPrestamo.limpiar()
}

async function guardarReserva() {
  const f = formReserva.value
  await crear('reservas', {
    solicitante: f.solicitante,
    vehiculo: f.vehiculo,
    fecha: f.fecha,
    hora: f.hora,
    estado: 'Pendiente',
  })
  await datos.recargar('reservas')
  modalReserva.value = false
  borradorReserva.limpiar()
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
  if (f.id) await actualizar('equipos', f.id, obj)
  else await crear('equipos', obj)
  await datos.recargar('equipos')
  modalEquipo.value = false
  borradorEquipo.limpiar()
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
}

// Eliminar (solo admin)
async function eliminarPrestamo(item) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar préstamo?')) return
  await eliminar('prestamos', item.id)
  await datos.recargar('prestamos')
}

async function eliminarEquipo(item) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar préstamo de equipo?')) return
  await eliminar('equipos', item.id)
  await datos.recargar('equipos')
}

function verFirma(dataUrl) {
  window.open(dataUrl, '_blank', 'width=400,height=200')
}
</script>

<template>
  <div>
    <div
      style="
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        margin-bottom: 1.25rem;
        padding-bottom: 0.75rem;
        border-bottom: 2px solid #e5e7eb;
      "
    >
      <h2 style="margin: 0; font-size: 1.1rem; color: #0f3460">🌐 Muro Público</h2>
      <p style="margin: 0; font-size: 0.8rem; color: #9ca3af">
        Préstamo de carros y equipos · Clase Alpha
      </p>
    </div>

    <!-- Recordatorios para quienes llegan al muro sin iniciar sesión. -->
    <section class="politicas-muro" aria-label="Políticas del área de operaciones">
      <div class="politicas-head">
        <div>
          <p class="politicas-kicker">Antes de usar el muro</p>
          <h3>📌 Políticas de Operaciones</h3>
        </div>
        <span class="politicas-doc">Políticas área Operaciones.docx</span>
      </div>

      <ul class="politicas-grid">
        <li><span>1</span> Prepara y registra todo antes del servicio.</li>
        <li><span>2</span> No saques ni preste elementos sin autorización.</li>
        <li><span>3</span> Al recibir, revisa cantidad, estado y funcionamiento.</li>
        <li><span>4</span> Reporta daños, pérdidas o retrasos de inmediato.</li>
        <li><span>5</span> Cada persona responde por lo que recibe hasta su devolución.</li>
        <li><span>6</span> Registra la hora de entrada: queda Devuelto automáticamente.</li>
      </ul>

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
      <div class="card" style="margin: 0">
        <div class="reserva-box reserva-box-carros">
          <div class="reserva-head">
            <span class="reserva-title" style="color: #7d6608">📅 Reservas</span>
            <button
              class="btn btn-outline btn-sm"
              style="font-size: 0.7rem"
              @click="abrirModalReserva()"
            >
              + Reservar
            </button>
          </div>
          <div v-if="!reservas.length" class="empty" style="padding: 0.5rem">Sin reservas</div>
          <div v-for="r in reservas" :key="r.id" class="reserva-item">
            <span>
              <strong>{{ r.solicitante }}</strong> — {{ r.vehiculo }}
              <span style="color: #6b7280">{{ r.fecha }} {{ r.hora }}</span>
            </span>
            <span style="display: flex; gap: 0.3rem; align-items: center">
              <span class="badge badge-yellow">Pendiente</span>
              <button
                v-if="auth.esAdmin"
                class="btn btn-sm btn-success"
                style="padding: 0.2rem 0.5rem; font-size: 0.7rem"
                @click="confirmarReserva(r)"
              >
                ✓
              </button>
            </span>
          </div>
        </div>

        <div class="seccion-head">
          <h2 style="margin: 0; font-size: 1rem">🚗 Préstamo de Carros</h2>
          <button class="btn btn-primary btn-sm" @click="abrirModalPrestamo()">+ Registrar</button>
        </div>

        <div v-if="!prestamos.length" class="empty">No hay préstamos registrados</div>
        <div v-for="p in prestamos" :key="p.id" class="loan-card">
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
            <span v-else style="color: #dc2626">⏳ Sin devolver</span>
            <span style="display: flex; gap: 0.3rem">
              <button class="btn btn-sm btn-outline" style="font-size: 0.65rem; padding: 0.15rem 0.4rem" @click="abrirModalPrestamo(p)">
                Editar
              </button>
              <button
                v-if="auth.esAdmin"
                class="btn btn-sm btn-danger"
                style="font-size: 0.65rem; padding: 0.15rem 0.4rem"
                @click="eliminarPrestamo(p)"
              >
                🗑
              </button>
            </span>
          </div>
        </div>
      </div>

      <!-- Equipos -->
      <div class="card" style="margin: 0">
        <div class="seccion-head">
          <h2 style="margin: 0; font-size: 1rem">📦 Préstamo de Equipos</h2>
          <button class="btn btn-primary btn-sm" @click="abrirModalEquipo()">+ Solicitar</button>
        </div>

        <!-- Reservas de equipos, el mismo panel de Préstamo Equipos -->
        <ReservasEquiposPanel compacto />

        <div v-if="!equipos.length" class="empty">No hay préstamos de equipos</div>
        <div v-for="e in equipos" :key="e.id" class="loan-card">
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
                :src="e.firma"
                alt="Firma"
                title="Ver firma"
                style="height: 18px; vertical-align: middle; cursor: pointer"
                @click="verFirma(e.firma)"
              />
            </span>
            <span v-if="e.fechaEntrada">✅ {{ e.fechaEntrada }}</span>
            <span v-else style="color: #dc2626">⏳ Pendiente</span>
            <span style="display: flex; gap: 0.3rem">
              <button class="btn btn-sm btn-outline" style="font-size: 0.65rem; padding: 0.15rem 0.4rem" @click="abrirModalEquipo(e)">
                Editar
              </button>
              <button
                v-if="auth.esAdmin"
                class="btn btn-sm btn-danger"
                style="font-size: 0.65rem; padding: 0.15rem 0.4rem"
                @click="eliminarEquipo(e)"
              >
                🗑
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de préstamo de carro -->
    <BaseModal :abierto="modalPrestamo" @cerrar="modalPrestamo = false">
      <h2>{{ formPrestamo.id ? 'Editar Préstamo' : 'Registrar Préstamo' }}</h2>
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
        <div><label>Fecha Salida</label><input v-model="formPrestamo.fechaSalida" type="date" required /></div>
        <div><label>Hora Salida</label><input v-model="formPrestamo.horaSalida" type="time" /></div>
        <div><label>Fecha Entrada</label><input v-model="formPrestamo.fechaEntrada" type="date" /></div>
        <div><label>Hora Entrada</label><input v-model="formPrestamo.horaEntrada" type="time" /></div>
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
          <button type="submit" class="btn btn-primary">Guardar</button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de reserva -->
    <BaseModal :abierto="modalReserva" @cerrar="modalReserva = false">
      <h2>Nueva Reserva</h2>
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
          <button type="submit" class="btn btn-primary">Solicitar</button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal de préstamo de equipo -->
    <BaseModal :abierto="modalEquipo" @cerrar="modalEquipo = false">
      <h2>{{ formEquipo.id ? 'Editar Préstamo Equipo' : 'Registrar Préstamo Equipo' }}</h2>
      <p v-if="restauradoEquipo" class="borrador-aviso">
        Se recuperó el borrador que tenías sin guardar.
      </p>
      <form @submit.prevent="guardarEquipo">
        <div><label>Fecha Salida</label><input v-model="formEquipo.fechaSalida" type="date" required /></div>
        <div><label>Quien Entrega</label><input v-model="formEquipo.entrega" required /></div>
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
        <div><label>Fecha Entrada</label><input v-model="formEquipo.fechaEntrada" type="date" /></div>
        <div class="full">
          <label>Firma</label>
          <FirmaCanvas v-model="formEquipo.firma" :alto="100" />
        </div>
        <div class="full" style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem">
          <button type="button" class="btn btn-outline" @click="modalEquipo = false">Cancelar</button>
          <button type="submit" class="btn btn-primary">Guardar</button>
        </div>
      </form>
    </BaseModal>
  </div>
</template>

<style scoped>
.muro-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
  align-items: start;
}
@media (max-width: 860px) {
  .muro-grid {
    grid-template-columns: 1fr;
  }
}

.seccion-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.loan-card {
  background: #f8fafc;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 0.7rem 0.9rem;
  margin-bottom: 0.5rem;
}
.loan-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.2rem;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.loan-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #0f3460;
}
.loan-detail {
  font-size: 0.75rem;
  color: #6b7280;
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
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
.politicas-doc {
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
  font-size: 0.68rem;
  font-weight: 600;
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
.politicas-grid li span {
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
@media (max-width: 640px) {
  .politicas-grid {
    grid-template-columns: 1fr;
  }
}
</style>
