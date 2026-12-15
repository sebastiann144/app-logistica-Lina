<script setup>
// Panel de monitoreo: reservas pendientes y alertas operativas.
// El admin confirma las reservas; las alertas se agrupan por categoría.
// El filtro global por vehículo también se aplica aquí.
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import AvisoToast from '@/components/ui/AvisoToast.vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { useAlertas } from '@/composables/useAlertas'
import { useAviso } from '@/composables/useAviso'
import {
  actualizar,
  collection,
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
import { hoy } from '@/utils/fechas'

const auth = useAuthStore()
const datos = useDatosStore()
const { aviso, mostrar } = useAviso()
const {
  reservasPendientes,
  categoriasAlertas,
  hayOcultas,
  hayRevisadas,
  marcarAlertaRevisada,
  marcarTodasAlertasRevisadas,
  ocultarAlerta,
  restaurarAlertas,
  restaurarRevisiones,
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

// Marca las alertas visibles como revisadas: bajan del contador y siguen en la lista.
function revisarTodasAlertas() {
  marcarTodasAlertasRevisadas()
}

// Buzón de sugerencias. Solo lo carga el administrador.
const sugerencias = ref([])
const cargandoSugerencias = ref(false)
const errorSugerencias = ref('')
const modalSugerencias = ref(false)
const sugerenciaAprobando = ref(null)
const textoAprobacion = ref('')
const publicandoAprobacion = ref(false)
const errorAprobacion = ref('')
const modalPolitica = ref(false)
const textoPolitica = ref('')
const guardandoPolitica = ref(false)
const errorPolitica = ref('')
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

function milisegundosSugerencia(s) {
  const valor = s?.createdAt
  if (!valor) return 0
  if (typeof valor.toMillis === 'function') return valor.toMillis()
  if (typeof valor.seconds === 'number') return valor.seconds * 1000
  const fecha = new Date(valor)
  return Number.isNaN(fecha.getTime()) ? 0 : fecha.getTime()
}

// Las más recientes primero. Así la primera tarjeta siempre es la última que llegó.
function ordenarSugerencias(lista) {
  return [...lista].sort((a, b) => {
    const diferencia = milisegundosSugerencia(b) - milisegundosSugerencia(a)
    if (diferencia !== 0) return diferencia
    return String(b.id || '').localeCompare(String(a.id || ''))
  })
}

// El buzón se refresca solo cada 20 segundos y al volver a la pestaña. Es más
// estable que una escucha permanente y evita el error cuando cambia la sesión.
let temporizadorSugerencias = null

function refrescarSugerencias() {
  if (!auth.esAdmin || cargandoSugerencias.value) return
  cargarSugerencias()
}

function alEnfocarVentana() {
  refrescarSugerencias()
}

function alCambiarVisibilidad() {
  if (document.visibilityState === 'visible') refrescarSugerencias()
}

function iniciarRefrescoSugerencias() {
  detenerRefrescoSugerencias()
  temporizadorSugerencias = setInterval(refrescarSugerencias, 20000)
  window.addEventListener('focus', alEnfocarVentana)
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
}

function detenerRefrescoSugerencias() {
  if (temporizadorSugerencias) {
    clearInterval(temporizadorSugerencias)
    temporizadorSugerencias = null
  }
  window.removeEventListener('focus', alEnfocarVentana)
  document.removeEventListener('visibilitychange', alCambiarVisibilidad)
}

async function cargarSugerencias() {
  if (!auth.esAdmin) return
  cargandoSugerencias.value = true
  errorSugerencias.value = ''
  try {
    const lista = await listarTodos('sugerenciasPoliticas')
    sugerencias.value = ordenarSugerencias(lista)
  } catch (e) {
    console.error('No se pudieron cargar las sugerencias', e)
    errorSugerencias.value = 'No se pudieron cargar. Revisa las reglas de Firestore.'
  } finally {
    cargandoSugerencias.value = false
  }
}

function volverAListaSugerencias() {
  sugerenciaAprobando.value = null
  textoAprobacion.value = ''
  errorAprobacion.value = ''
}

function abrirSugerencias() {
  volverAListaSugerencias()
  modalSugerencias.value = true
  cargarSugerencias()
}

function cerrarSugerencias() {
  modalSugerencias.value = false
  volverAListaSugerencias()
}

// Revisar permite corregir el texto antes de publicarlo en el Muro.
function abrirAprobacion(s) {
  if (!auth.esAdmin) return
  sugerenciaAprobando.value = s
  textoAprobacion.value = s.texto || ''
  errorAprobacion.value = ''
}

// Las políticas nuevas van al final del orden actual.
async function siguienteOrdenPolitica() {
  const lista = await listarTodos('politicasOperaciones')
  const mayor = lista.reduce((maximo, politica) => {
    const orden = Number(politica.orden)
    return Number.isFinite(orden) ? Math.max(maximo, orden) : maximo
  }, 0)
  return mayor + 1
}

// Lina también puede publicar una política directamente desde Inicio.
function abrirNuevaPolitica() {
  if (!auth.esAdmin) return
  textoPolitica.value = ''
  errorPolitica.value = ''
  modalPolitica.value = true
}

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

  guardandoPolitica.value = true
  try {
    const orden = await siguienteOrdenPolitica()
    await crear('politicasOperaciones', { texto, orden })
    modalPolitica.value = false
    textoPolitica.value = ''
    mostrar('Política publicada en el Muro.')
  } catch (e) {
    console.error('No se pudo publicar la política', e)
    errorPolitica.value = 'No se pudo publicar. Revisa las reglas de Firestore.'
  } finally {
    guardandoPolitica.value = false
  }
}

// Publica el texto revisado en el Muro y descarta la sugerencia en un solo paso.
async function publicarAprobacion() {
  if (!auth.esAdmin || !sugerenciaAprobando.value) return

  const texto = textoAprobacion.value.trim()
  errorAprobacion.value = ''

  if (texto.length < 10) {
    errorAprobacion.value = 'Escribe al menos 10 caracteres.'
    return
  }
  if (texto.length > 1500) {
    errorAprobacion.value = 'La política no puede pasar de 1500 caracteres.'
    return
  }

  publicandoAprobacion.value = true
  try {
    const orden = await siguienteOrdenPolitica()
    const lote = writeBatch(db)
    const nuevaPolitica = doc(collection(db, 'politicasOperaciones'))
    lote.set(nuevaPolitica, { texto, createdAt: serverTimestamp(), orden })
    lote.delete(doc(db, 'sugerenciasPoliticas', sugerenciaAprobando.value.id))
    await lote.commit()
    sugerencias.value = sugerencias.value.filter(
      (item) => item.id !== sugerenciaAprobando.value.id,
    )
    volverAListaSugerencias()
    mostrar('Sugerencia publicada en el Muro.')
  } catch (e) {
    console.error('No se pudo publicar la sugerencia', e)
    errorAprobacion.value = 'No se pudo publicar. Revisa las reglas de Firestore.'
  } finally {
    publicandoAprobacion.value = false
  }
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

onMounted(() => {
  cargarSugerencias()
  iniciarRefrescoSugerencias()
})
onUnmounted(detenerRefrescoSugerencias)

// Si la sesión deja de ser admin, se limpia el buzón y no se vuelve a consultar.
watch(
  () => auth.esAdmin,
  (esAdmin) => {
    if (!esAdmin) {
      sugerencias.value = []
      errorSugerencias.value = ''
      cargandoSugerencias.value = false
      return
    }
    cargarSugerencias()
  },
)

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

          <div class="sugerencias-acciones">
            <button class="btn btn-sm btn-outline" @click="abrirSugerencias">
              Ver todas{{ sugerencias.length ? ` (${sugerencias.length})` : '' }}
            </button>
            <button class="btn btn-sm btn-primary" @click="abrirNuevaPolitica">
              + Nueva política
            </button>
          </div>
          <p class="sugerencias-nota">
            Solo visible para administración. Se publican en el Muro cuando las apruebas.
          </p>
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
          <button v-if="hayRevisadas" class="btn btn-sm btn-outline" @click="restaurarRevisiones">
            Restaurar contador
          </button>
          <button v-if="hayOcultas" class="btn btn-sm btn-outline" @click="restaurarAlertas">
            Restaurar ocultas
          </button>
          <button
            v-if="categoriasAlertas.length"
            class="btn btn-sm btn-outline"
            @click="revisarTodasAlertas"
          >
            Marcar todas como revisadas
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
              class="alerta-item"
              :class="{ 'alerta-revisada': i.revisada }"
              :title="i.revisada ? 'Ya revisada' : 'Marcar como revisada'"
              @click="marcarAlertaRevisada(i.key)"
            >
              <span
                style="width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0"
                :style="{ background: i.tipo === 'danger' ? '#dc2626' : '#f59e0b' }"
              />
              <span style="flex: 1">{{ i.msg }}</span>
              <span v-if="i.revisada" class="badge tag-revisada">Revisada</span>
              <button
                class="btn-ocultar"
                title="Ocultar esta alerta"
                aria-label="Ocultar esta alerta"
                @click.stop="ocultarAlerta(i.key)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Todas las sugerencias, solo para administración. -->
    <BaseModal :abierto="modalSugerencias" ancho="680px" @cerrar="cerrarSugerencias">
      <template v-if="sugerenciaAprobando">
        <div class="sugerencias-modal-head">
          <h2>Revisar y publicar</h2>
          <button class="btn btn-sm btn-outline" @click="volverAListaSugerencias">
            Volver
          </button>
        </div>
        <p class="sugerencias-nota">
          Corrige la ortografía o ajusta la idea antes de publicarla. El texto original se
          conserva hasta que confirmes.
        </p>

        <div class="aprobacion-grid">
          <div class="aprobacion-original">
            <label>Texto original</label>
            <p>{{ sugerenciaAprobando.texto }}</p>
          </div>
          <div>
            <label>Texto que se publicará</label>
            <textarea v-model="textoAprobacion" rows="6" maxlength="1500" required />
            <div class="sugerencia-contador">{{ textoAprobacion.length }}/1500</div>
          </div>
        </div>

        <div class="aprobacion-preview">
          <small>Vista previa en el Muro</small>
          <p>{{ textoAprobacion || 'Escribe el texto que se publicará.' }}</p>
        </div>

        <p v-if="errorAprobacion" class="aviso-inline aviso-error">{{ errorAprobacion }}</p>

        <div class="aprobacion-acciones">
          <button class="btn btn-outline" @click="volverAListaSugerencias">Cancelar</button>
          <button
            class="btn btn-success"
            :disabled="publicandoAprobacion"
            @click="publicarAprobacion"
          >
            {{ publicandoAprobacion ? 'Publicando…' : 'Publicar en el Muro' }}
          </button>
        </div>
      </template>

      <template v-else>
        <div class="sugerencias-modal-head">
          <h2>Sugerencias para las políticas</h2>
          <button
            class="btn btn-sm btn-outline"
            :disabled="cargandoSugerencias"
            @click="cargarSugerencias"
          >
            {{ cargandoSugerencias ? 'Actualizando…' : 'Actualizar' }}
          </button>
        </div>
        <p class="sugerencias-nota">
          Solo visible para administración. Revisar permite corregir el texto antes de publicarlo.
          Eliminar solo descarta la sugerencia.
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
              <div class="sugerencia-botones">
                <button class="btn btn-sm btn-success" @click="abrirAprobacion(s)">
                  Revisar
                </button>
                <button class="btn btn-sm btn-outline" @click="borrarSugerencia(s)">
                  Eliminar
                </button>
              </div>
            </div>
          </article>
        </div>
      </template>
    </BaseModal>

    <!-- Nueva política, solo para administración. -->
    <BaseModal :abierto="modalPolitica" ancho="560px" @cerrar="modalPolitica = false">
      <h2>Nueva política</h2>
      <p class="sugerencias-nota">
        Se publica directamente en el Muro. Solo administración puede crearla.
      </p>
      <form @submit.prevent="guardarPolitica">
        <div class="full">
          <label>Texto de la política</label>
          <textarea
            v-model="textoPolitica"
            rows="5"
            maxlength="1500"
            placeholder="Escribe aquí la nueva política…"
            required
          />
          <div class="sugerencia-contador">{{ textoPolitica.length }}/1500</div>
        </div>
        <p v-if="errorPolitica" class="full aviso-inline aviso-error">{{ errorPolitica }}</p>
        <div
          class="full"
          style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.3rem"
        >
          <button type="button" class="btn btn-outline" @click="modalPolitica = false">
            Cancelar
          </button>
          <button type="submit" class="btn btn-primary" :disabled="guardandoPolitica">
            {{ guardandoPolitica ? 'Publicando…' : 'Publicar política' }}
          </button>
        </div>
      </form>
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

.sugerencias-acciones {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.85rem;
}

.sugerencias-nota {
  margin: 0.6rem 0 0;
  color: #9ca3af;
  font-size: 0.68rem;
  line-height: 1.35;
}

.sugerencia-contador {
  margin-top: 0.25rem;
  color: #9ca3af;
  font-size: 0.7rem;
  text-align: right;
}

.aprobacion-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.8rem;
}

.aprobacion-original {
  padding: 0.7rem 0.8rem;
  border: 1px solid #fde68a;
  border-radius: 10px;
  background: #fffbeb;
}

.aprobacion-original p {
  margin: 0.3rem 0 0;
  color: #374151;
  font-size: 0.8rem;
  line-height: 1.45;
  white-space: pre-wrap;
}

.aprobacion-preview {
  margin-top: 0.75rem;
  padding: 0.7rem 0.8rem;
  border: 1px dashed #f59e0b;
  border-radius: 10px;
  background: #fffdf5;
}

.aprobacion-preview small {
  color: #9ca3af;
  font-size: 0.68rem;
}

.aprobacion-preview p {
  margin: 0.3rem 0 0;
  color: #78350f;
  font-size: 0.8rem;
  line-height: 1.45;
  white-space: pre-wrap;
}

.aprobacion-acciones {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.8rem;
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

.sugerencia-botones {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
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

/* Fila de alerta: al hacer clic se marca como revisada, baja del contador y se queda en la lista. */
.alerta-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  padding: 0.35rem 0.4rem;
  border-radius: 6px;
  cursor: pointer;
}

.alerta-item:hover {
  background: #f9fafb;
}

.alerta-revisada {
  background: #f3f4f6;
  color: #6b7280;
}

.alerta-revisada > span:nth-child(2) {
  text-decoration: line-through;
}

.tag-revisada {
  background: #e5e7eb;
  color: #4b5563;
}

/* Botón pequeño para ocultar una alerta concreta. */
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

  .aprobacion-grid {
    grid-template-columns: 1fr;
  }
}
</style>
