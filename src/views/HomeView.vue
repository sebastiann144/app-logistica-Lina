<script setup>
// Panel de monitoreo: reservas pendientes y alertas operativas.
// El admin confirma las reservas; las alertas se agrupan por categoría.
// El filtro global por vehículo también se aplica aquí.
import { computed, onMounted, ref } from 'vue'
import AvisoToast from '@/components/ui/AvisoToast.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { useAlertas } from '@/composables/useAlertas'
import { useAviso } from '@/composables/useAviso'
import { actualizar, crear, eliminar, listar } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()
const { aviso, mostrar } = useAviso()
const {
  reservasPendientes,
  categoriasAlertas,
  hayOcultas,
  ocultarAlerta,
  limpiarAlertas,
  restaurarAlertas,
} = useAlertas()

// Cuenta las hojas de ruta actuales; los registros antiguos quedan fuera.
const resumenDespacho = computed(() => {
  const rutas = datos.checklistRutas || []
  const mesActual = hoy().slice(0, 7)
  const delMes = rutas.filter((r) => String(r.fecha || '').startsWith(mesActual)).length
  const ultima =
    [...rutas].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')))[0] || null
  return { total: rutas.length, delMes, ultima }
})

// Oculta las alertas visibles. No borra los datos de origen.
function limpiarTodasAlertas() {
  if (!confirm('¿Ocultar todas las alertas visibles? Los datos no se borran.')) return
  limpiarAlertas()
}

// Buzón de sugerencias. Solo lo carga el administrador.
const sugerencias = ref([])
const cargandoSugerencias = ref(false)
const errorSugerencias = ref('')
const modalSugerencias = ref(false)
const sugerenciasResumen = computed(() => sugerencias.value.slice(0, 3))

const formatoFechaSugerencia = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function fechaSugerencia(s) {
  const valor = s?.createdAt
  if (!valor) return 'Sin fecha'
  const fecha = typeof valor.toDate === 'function' ? valor.toDate() : new Date(valor)
  return Number.isNaN(fecha.getTime()) ? 'Sin fecha' : formatoFechaSugerencia.format(fecha)
}

async function cargarSugerencias() {
  if (!auth.esAdmin) return
  cargandoSugerencias.value = true
  errorSugerencias.value = ''
  try {
    const lista = await listar('sugerenciasPoliticas')
    sugerencias.value = [...lista].reverse()
  } catch (e) {
    console.error('No se pudieron cargar las sugerencias', e)
    errorSugerencias.value = 'No se pudieron cargar. Revisa las reglas de Firestore.'
  } finally {
    cargandoSugerencias.value = false
  }
}

function abrirSugerencias() {
  modalSugerencias.value = true
  cargarSugerencias()
}

async function borrarSugerencia(s) {
  if (!auth.esAdmin) return
  if (!confirm('¿Eliminar esta sugerencia?')) return
  errorSugerencias.value = ''
  try {
    await eliminar('sugerenciasPoliticas', s.id)
    sugerencias.value = sugerencias.value.filter((item) => item.id !== s.id)
    mostrar('Sugerencia eliminada.')
  } catch (e) {
    console.error('No se pudo eliminar la sugerencia', e)
    errorSugerencias.value = 'No se pudo eliminar la sugerencia.'
  }
}

onMounted(cargarSugerencias)

// El admin confirma la reserva y se genera el préstamo automático.
async function confirmarReserva(r) {
  if (!auth.esAdmin) return
  if (!confirm('Confirmar esta reserva?')) return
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
</script>

<template>
  <div>
    <AvisoToast :mensaje="aviso" />

    <!-- Encabezado -->
    <div
      style="
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        margin-bottom: 1.25rem;
        padding-bottom: 1rem;
        border-bottom: 2px solid #e5e7eb;
      "
    >
      <h2 style="margin: 0; font-size: 1.2rem; color: #0f3460; letter-spacing: 0.5px">
        CLASE ALPHA <span style="font-weight: 400; color: #6b7280">· Logística</span>
      </h2>
      <p style="margin: 0; font-size: 0.8rem; color: #9ca3af">Panel de monitoreo operativo</p>
    </div>

    <div class="home-grid">
      <div class="home-col">
        <!-- Reservas pendientes -->
        <div v-if="reservasPendientes.length" class="card" style="border-left: 4px solid #f59e0b">
          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 0.75rem;
              flex-wrap: wrap;
              gap: 0.5rem;
            "
          >
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <span style="font-size: 1.1rem">📅</span>
              <h2 style="margin: 0; font-size: 1rem">Reservas Pendientes</h2>
            </div>
            <span class="badge badge-yellow" style="font-size: 0.8rem; padding: 0.25rem 0.75rem">
              {{ reservasPendientes.length }}
            </span>
          </div>
          <div
            v-for="r in reservasPendientes"
            :key="r.id"
            class="alert-item"
            style="border-left: 3px solid #f59e0b"
          >
            <span style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap">
              <span style="font-weight: 600">{{ r.solicitante }}</span>
              <span style="color: #6b7280">—</span>
              <span>{{ r.vehiculo }}</span>
              <span class="badge badge-blue" style="font-size: 0.7rem">
                {{ r.fecha }} {{ r.hora }}
              </span>
            </span>
            <button
              v-if="auth.esAdmin"
              class="btn btn-sm btn-primary"
              style="flex-shrink: 0"
              @click="confirmarReserva(r)"
            >
              ✓ Confirmar
            </button>
          </div>
        </div>

        <div v-else class="card" style="border-left: 4px solid #10b981">
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <span style="font-size: 1.1rem">📅</span>
            <h2 style="margin: 0; font-size: 1rem">Reservas Pendientes</h2>
          </div>
          <div class="empty" style="padding: 1rem 0 0">No hay reservas pendientes.</div>
        </div>
      </div>

      <div class="home-col">
        <!-- Checklist de Despacho -->
        <div class="card" style="border-left: 4px solid #0f3460">
          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 0.75rem;
              flex-wrap: wrap;
              gap: 0.5rem;
            "
          >
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <span style="font-size: 1.1rem">📋</span>
              <h2 style="margin: 0; font-size: 1rem">Checklist de Despacho</h2>
            </div>
            <RouterLink to="/checklist-despacho" class="btn btn-sm btn-outline">
              Ver fichas
            </RouterLink>
          </div>
          <div
            style="
              display: flex;
              gap: 1.75rem;
              flex-wrap: wrap;
              align-items: baseline;
              font-size: 0.85rem;
            "
          >
            <div>
              <strong style="font-size: 1.25rem; color: #0f3460">
                {{ resumenDespacho.total }}
              </strong>
              <span style="color: #6b7280"> rutas</span>
            </div>
            <div>
              <strong style="font-size: 1.25rem; color: #0f3460">
                {{ resumenDespacho.delMes }}
              </strong>
              <span style="color: #6b7280"> este mes</span>
            </div>
            <div v-if="resumenDespacho.ultima">
              Última:
              <strong>
                {{ (resumenDespacho.ultima.paradas || [])[0]?.conjunto || 'Sin conjunto' }}
              </strong>
              <span style="color: #6b7280">
                · {{ resumenDespacho.ultima.fecha || 'sin fecha' }} ·
                {{ resumenDespacho.ultima.tipoServicio || 'sin tipo' }}
              </span>
            </div>
            <div v-else style="color: #6b7280">Todavía no hay rutas registradas</div>
          </div>
        </div>
      </div>

      <div class="home-col home-col-sugerencias">
        <!-- Buzón de sugerencias: resumen para el administrador. -->
        <div class="card sugerencias-card">
          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              gap: 0.5rem;
              flex-wrap: wrap;
            "
          >
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <span style="font-size: 1.1rem">💡</span>
              <h2 style="margin: 0; font-size: 1rem">Buzón de Sugerencias</h2>
            </div>
            <span class="badge" :class="sugerencias.length ? 'badge-yellow' : 'badge-gray'">
              {{
                sugerencias.length
                  ? `${sugerencias.length} sugerencia${sugerencias.length > 1 ? 's' : ''}`
                  : 'Sin sugerencias'
              }}
            </span>
          </div>

          <div v-if="cargandoSugerencias" class="empty" style="padding: 1.25rem 0 0">
            Cargando sugerencias…
          </div>

          <div v-else-if="errorSugerencias" style="padding: 1rem 0 0">
            <p class="aviso-inline aviso-error" style="margin: 0 0 0.5rem">
              {{ errorSugerencias }}
            </p>
            <button class="btn btn-sm btn-outline" @click="cargarSugerencias">Reintentar</button>
          </div>

          <div v-else-if="!sugerencias.length" class="empty" style="padding: 1.25rem 0 0">
            Todavía no hay sugerencias.
          </div>

          <div v-else style="padding-top: 0.75rem">
            <div v-for="s in sugerenciasResumen" :key="s.id" class="sugerencia-mini">
              <p>{{ s.texto }}</p>
              <small>{{ fechaSugerencia(s) }}</small>
            </div>
          </div>

          <button
            class="btn btn-sm btn-outline"
            style="margin-top: 0.85rem"
            @click="abrirSugerencias"
          >
            Ver todas{{ sugerencias.length ? ` (${sugerencias.length})` : '' }}
          </button>
          <p class="sugerencias-nota">Solo visible para administración. No se publican en el Muro.</p>
        </div>
      </div>
    </div>

    <!-- Alertas operativas -->
    <div class="card alertas-panel">
      <div class="alertas-head">
        <div style="display: flex; align-items: center; gap: 0.5rem">
          <span style="font-size: 1rem">🔔</span>
          <h2 style="margin: 0; font-size: 1rem; color: #0f3460">Alertas Operativas</h2>
        </div>
        <div class="alertas-acciones">
          <button v-if="hayOcultas" class="btn btn-sm btn-outline" @click="restaurarAlertas">
            Restaurar ocultas
          </button>
          <button
            v-if="categoriasAlertas.length"
            class="btn btn-sm btn-outline"
            @click="limpiarTodasAlertas"
          >
            Limpiar alertas
          </button>
        </div>
      </div>

      <div class="empty" v-if="!categoriasAlertas.length" style="padding: 2.5rem 2rem">
        ✅ No hay alertas pendientes
      </div>

      <div v-else style="display: flex; flex-direction: column; gap: 0.75rem">
        <div
          v-for="g in categoriasAlertas"
          :key="g.cat"
          class="card"
          style="margin: 0; padding: 1rem 1.1rem"
          :style="{ borderLeft: `4px solid ${g.color}` }"
        >
          <div
            style="
              display: flex;
              align-items: center;
              justify-content: space-between;
              margin-bottom: 0.5rem;
            "
          >
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <span style="font-size: 1.1rem">{{ g.icon }}</span>
              <span style="font-weight: 600; font-size: 0.85rem; color: #0f3460">{{ g.cat }}</span>
            </div>
            <div style="display: flex; gap: 0.3rem; font-size: 0.7rem">
              <span v-if="g.danger" class="badge tag-danger">
                {{ g.danger }} crítico{{ g.danger > 1 ? 's' : '' }}
              </span>
              <span v-if="g.warning" class="badge tag-warning">
                {{ g.warning }} próximo{{ g.warning > 1 ? 's' : '' }}
              </span>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; gap: 0.3rem">
            <div
              v-for="i in g.items"
              :key="i.key"
              style="
                display: flex;
                align-items: center;
                gap: 0.5rem;
                font-size: 0.8rem;
                padding: 0.2rem 0;
              "
            >
              <span
                style="width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0"
                :style="{ background: i.tipo === 'danger' ? '#dc2626' : '#f59e0b' }"
              />
              <span style="color: #374151; flex: 1">{{ i.msg }}</span>
              <button
                class="btn-ocultar"
                title="Ocultar esta alerta"
                aria-label="Ocultar esta alerta"
                @click="ocultarAlerta(i.key)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Todas las sugerencias, solo para administración. -->
    <BaseModal :abierto="modalSugerencias" ancho="680px" @cerrar="modalSugerencias = false">
      <div class="sugerencias-modal-head">
        <h2>Sugerencias para las políticas</h2>
        <button class="btn btn-sm btn-outline" :disabled="cargandoSugerencias" @click="cargarSugerencias">
          {{ cargandoSugerencias ? 'Actualizando…' : 'Actualizar' }}
        </button>
      </div>
      <p class="sugerencias-nota">
        Solo visible para administración. Las sugerencias no se publican en el Muro.
      </p>

      <div v-if="cargandoSugerencias" class="empty">Cargando sugerencias…</div>

      <div v-else-if="errorSugerencias">
        <p class="aviso-inline aviso-error">{{ errorSugerencias }}</p>
        <button class="btn btn-sm btn-outline" @click="cargarSugerencias">Reintentar</button>
      </div>

      <div v-else-if="!sugerencias.length" class="empty">Todavía no hay sugerencias.</div>

      <div v-else class="sugerencias-lista">
        <article v-for="s in sugerencias" :key="s.id" class="sugerencia-item">
          <p>{{ s.texto }}</p>
          <div class="sugerencia-meta">
            <small>{{ fechaSugerencia(s) }}</small>
            <button class="btn btn-sm btn-outline" @click="borrarSugerencia(s)">
              Eliminar
            </button>
          </div>
        </article>
      </div>
    </BaseModal>
  </div>
</template>

<style scoped>
/* Tres columnas en escritorio; se van acomodando en pantallas menores. */
.home-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  align-items: start;
}

.home-col {
  min-width: 0;
}

/* Las tarjetas ya no necesitan su margen inferior porque el grid maneja el espacio. */
.home-grid .card {
  margin-bottom: 0;
}

.sugerencias-card {
  border-left: 4px solid #f59e0b;
  background: #fffbeb;
}

.sugerencia-mini {
  padding: 0.55rem 0;
  border-bottom: 1px solid #fde68a;
}

.sugerencia-mini:last-child {
  border-bottom: 0;
}

.sugerencia-mini p {
  margin: 0;
  color: #374151;
  font-size: 0.8rem;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sugerencia-mini small {
  color: #9ca3af;
  font-size: 0.68rem;
}

.sugerencias-nota {
  margin: 0.6rem 0 0;
  color: #9ca3af;
  font-size: 0.68rem;
  line-height: 1.35;
}

.sugerencias-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.35rem;
}

.sugerencias-modal-head h2 {
  margin: 0;
}

.sugerencias-lista {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-top: 1rem;
}

.sugerencia-item {
  padding: 0.8rem 0.9rem;
  border: 1px solid #fde68a;
  border-left: 3px solid #f59e0b;
  border-radius: 10px;
  background: #fffbeb;
}

.sugerencia-item p {
  margin: 0;
  color: #374151;
  font-size: 0.84rem;
  line-height: 1.45;
  white-space: pre-wrap;
}

.sugerencia-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.55rem;
}

.sugerencia-meta small {
  color: #9ca3af;
  font-size: 0.68rem;
}

.alertas-panel {
  margin-top: 1rem;
  padding: 1.25rem;
}

.alertas-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.75rem;
}

.alertas-acciones {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

/* Botón pequeño para quitar una alerta concreta. */
.btn-ocultar {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border: 1px solid #e5e7eb;
  border-radius: 999px;
  background: #fff;
  color: #9ca3af;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.btn-ocultar:hover {
  border-color: #dc2626;
  color: #dc2626;
}

@media (max-width: 1100px) {
  .home-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .home-col-sugerencias {
    grid-column: 1 / -1;
  }
}

@media (max-width: 768px) {
  .home-grid {
    grid-template-columns: 1fr;
  }

  .home-col-sugerencias {
    grid-column: auto;
  }
}
</style>
