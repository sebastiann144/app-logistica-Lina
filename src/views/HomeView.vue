<script setup>
// Panel de monitoreo: reservas pendientes y alertas operativas.
// El admin confirma las reservas; las alertas se agrupan por categoría.
// El filtro global por vehículo también se aplica aquí.
import { computed } from 'vue'
import { useAlertas } from '@/composables/useAlertas'
import { actualizar, crear } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'
import { hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()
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
        <!-- Espacio reservado para el buzón de sugerencias. -->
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
            <span class="badge badge-gray">Próximamente</span>
          </div>
          <div class="empty" style="padding: 1.25rem 0 0">
            Aquí se verán las sugerencias de los visitantes cuando activemos el buzón.
          </div>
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
