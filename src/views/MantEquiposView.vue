<script setup>
// Mantenimiento de equipos: inventario de audio, video y accesorios.
//
// Es una pantalla completa con su propio encabezado. La sesión decide quién entra;
// aquí solo se comprueba quién puede editar.
import { computed, onMounted, ref } from 'vue'
import BaseModal from '@/components/ui/BaseModal.vue'
import { actualizar, crear, eliminar, listar } from '@/services/firestore'
import { useAuthStore } from '@/stores/auth'
import { diffDias, hoy } from '@/utils/fechas'

const auth = useAuthStore()

// Tipos de equipo y el color de cada sección.
const TIPOS_EQUIPOS = [
  { key: 'Amplificador', label: 'Amplificadores', color: '#7c3aed' },
  { key: 'Canasta Sonido', label: 'Canasta Sonido', color: '#0891b2' },
  { key: 'Pantalla Grande', label: 'Pantalla Grande', color: '#059669' },
  { key: 'Pantalla Pequena', label: 'Pantalla Pequena', color: '#d97706' },
  { key: 'Proyector', label: 'Proyectores', color: '#dc2626' },
  { key: 'Tula Extensiones', label: 'Tulas', color: '#2563eb' },
  { key: 'Tripode', label: 'Tripodes', color: '#db2777' },
  { key: 'Pendon', label: 'Pendones', color: '#65a30d' },
  { key: 'Grabacion', label: 'Grabacion', color: '#0d9488' },
  { key: 'Proyeccion Dobles', label: 'Doble Pantalla', color: '#9333ea' },
]

// Opciones del tipo en el modal, en el orden habitual.
const TIPOS_FORM = [
  'Amplificador',
  'Pantalla Grande',
  'Pantalla Pequena',
  'Proyector',
  'Tula Extensiones',
  'Canasta Sonido',
  'Grabacion',
  'Proyeccion Dobles',
  'Tripode',
  'Pendon',
]

// El visitante solo consulta; pueden editar los editores de equipos y los
// administradores.
const puedeEditar = computed(
  () => auth.esVisitanteMant || auth.esEditorEquipos || auth.esAdmin,
)

// Quién tiene la sesión abierta y con qué permisos.
const estadoAcceso = computed(() => {
  const correo = auth.usuario?.email || ''
  if (auth.esAdmin) return 'Admin: ' + correo
  if (auth.esVisitanteMant) return 'Visitante: ' + correo
  if (auth.esEditorEquipos) return 'Editor: ' + correo
  return 'Acceso denegado. Solo administradores.'
})

// Equipos de mantenimiento. Se piden aparte porque no están en el store general.
const equipos = ref([])
const cargando = ref(true)

async function cargar() {
  cargando.value = true
  try {
    equipos.value = await listar('mantEquipos')
  } catch (e) {
    console.warn('Error cargando:', e)
    equipos.value = []
  }
  cargando.value = false
}

onMounted(cargar)

// Secciones por tipo de equipo.
const secciones = computed(() =>
  TIPOS_EQUIPOS.map((tipo) => ({
    ...tipo,
    items: equipos.value.filter((e) => e.tipo === tipo.key),
  })),
)

// Totales por estado.
const stats = computed(() => ({
  total: equipos.value.length,
  bueno: equipos.value.filter((e) => e.estado === 'Bueno').length,
  mal: equipos.value.filter((e) => e.estado === 'Mal estado').length,
  taller: equipos.value.filter((e) => e.estado === 'En taller').length,
  baja: equipos.value.filter((e) => e.estado === 'Dada de baja').length,
}))

// Alertas por mal estado, taller y vencimiento.
const alertas = computed(() => {
  const lista = []
  const hoyDate = new Date()
  equipos.value.forEach((e) => {
    if (e.estado === 'Mal estado') {
      lista.push({ msg: `${e.nombre} (${e.tipo}) en mal estado`, tipo: 'danger' })
    } else if (e.estado === 'En taller') {
      lista.push({ msg: `${e.nombre} (${e.tipo}) en taller`, tipo: 'warning' })
    }
    if (e.fechaVen) {
      const vence = new Date(e.fechaVen)
      if (vence <= hoyDate) {
        lista.push({ msg: `${e.nombre} (${e.tipo}) vencido el ${e.fechaVen}`, tipo: 'danger' })
      } else {
        const dias = diffDias(hoy(), e.fechaVen)
        if (dias >= -30 && dias < 0) {
          lista.push({
            msg: `${e.nombre} (${e.tipo}) vence en ${Math.abs(dias)} dias (${e.fechaVen})`,
            tipo: 'warning',
          })
        }
      }
    }
  })
  return lista
})

// Secciones plegadas, recordadas solo mientras la pantalla está abierta.
const colapsadas = ref({})
const alertasColapsadas = ref(false)

// Abrir y cerrar secciones.
function toggleSeccion(key) {
  colapsadas.value[key] = !colapsadas.value[key]
}
function toggleAlertas() {
  alertasColapsadas.value = !alertasColapsadas.value
}

// Color del punto y de la etiqueta según el estado.
function colorEstado(estado) {
  if (estado === 'Bueno') return '#059669'
  if (estado === 'Mal estado') return '#dc2626'
  if (estado === 'En taller') return '#d97706'
  return '#6b7280'
}
function claseEstado(estado) {
  if (estado === 'Bueno') return 'badge-green'
  if (estado === 'Mal estado') return 'tag-danger'
  if (estado === 'En taller') return 'badge-yellow'
  return 'badge-gray'
}

// El tipo llega ya puesto cuando se agrega un equipo desde una sección.
const modalAbierto = ref(false)
const form = ref({})

function abrirModal(item, tipo) {
  if (item) {
    form.value = {
      id: item.id,
      tipo: item.tipo || '',
      nombre: item.nombre || '',
      estado: item.estado || 'Bueno',
      fechaRev: item.fechaRev || '',
      fechaVen: item.fechaVen || '',
      obs: item.obs || '',
    }
  } else {
    form.value = {
      id: null,
      tipo: tipo || '',
      nombre: '',
      estado: 'Bueno',
      fechaRev: hoy(),
      fechaVen: '',
      obs: '',
    }
  }
  modalAbierto.value = true
}

// Crear o actualizar un equipo.
async function guardar() {
  const f = form.value
  const obj = {
    tipo: f.tipo,
    nombre: f.nombre,
    estado: f.estado,
    fechaRev: f.fechaRev,
    fechaVen: f.fechaVen || null,
    obs: f.obs,
  }
  if (f.id) await actualizar('mantEquipos', f.id, obj)
  else await crear('mantEquipos', obj)
  await cargar()
  modalAbierto.value = false
}

// Borrar un equipo después de confirmar.
async function eliminarEquipo(e) {
  if (!confirm('Eliminar equipo?')) return
  await eliminar('mantEquipos', e.id)
  await cargar()
}
</script>

<template>
  <!-- Encabezado -->
  <div class="header">
    <h1>Mantenimiento de Equipos</h1>
    <div><RouterLink to="/">← Volver al panel principal</RouterLink></div>
  </div>

  <!-- Estado de la sesión -->
  <div class="auth-info">
    <span>{{ estadoAcceso }}</span>
  </div>

  <div class="container">
    <!-- Carga -->
    <div v-if="cargando" class="loading-bar show">Cargando datos...</div>

    <!-- Alertas (se pueden plegar) -->
    <div v-if="alertas.length" class="alert-bar show">
      <div class="alert-header" @click="toggleAlertas">
        <span class="alert-toggle" :class="{ collapsed: alertasColapsadas }">▼</span>
        <h3>Alertas</h3>
      </div>
      <div class="alert-content" :class="{ collapsed: alertasColapsadas }">
        <div>
          <div v-for="(a, i) in alertas" :key="i" class="alert-item">
            <span>
              <span class="tag" :class="a.tipo === 'danger' ? 'tag-danger' : 'tag-warning'">
                {{ a.tipo === 'danger' ? 'Critico' : 'Atencion' }}
              </span>
              {{ a.msg }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Totales -->
    <div class="stats">
      <div class="stat">
        <div class="num">{{ stats.total }}</div>
        <div class="lbl">Total Equipos</div>
      </div>
      <div class="stat">
        <div class="num">{{ stats.bueno }}</div>
        <div class="lbl">Buen Estado</div>
      </div>
      <div class="stat">
        <div class="num">{{ stats.mal }}</div>
        <div class="lbl">Mal Estado</div>
      </div>
      <div class="stat">
        <div class="num">{{ stats.taller }}</div>
        <div class="lbl">En Taller</div>
      </div>
      <div class="stat">
        <div class="num">{{ stats.baja }}</div>
        <div class="lbl">Dadas de Baja</div>
      </div>
    </div>

    <!-- Equipos agrupados por tipo -->
    <div>
      <div
        v-for="tipo in secciones"
        :key="tipo.key"
        class="seccion-card"
        :style="{ borderLeftColor: tipo.color }"
      >
        <h3 @click="toggleSeccion(tipo.key)">
          <span class="left">
            <span class="toggle" :class="{ collapsed: colapsadas[tipo.key] }">▼</span>
            {{ tipo.label }} ({{ tipo.items.length }})
          </span>
          <button
            v-if="puedeEditar"
            class="btn btn-primary btn-sm"
            :style="{ background: tipo.color }"
            @click.stop="abrirModal(null, tipo.key)"
          >
            + Agregar
          </button>
        </h3>
        <div class="content" :class="{ collapsed: colapsadas[tipo.key] }">
          <div
            v-if="!tipo.items.length"
            style="color: #9ca3af; font-size: 0.85rem; padding: 0.5rem 0"
          >
            Sin equipos registrados
          </div>
          <div v-for="e in tipo.items" :key="e.id" class="item">
            <div class="info">
              <div style="display: flex; align-items: center; gap: 0.3rem">
                <span class="item-dot" :style="{ background: colorEstado(e.estado) }"></span>
                <span class="nombre">{{ e.nombre }}</span>
              </div>
              <div class="detalle">
                Rev: {{ e.fechaRev || '-' }} | Vence: {{ e.fechaVen || '-' }} | {{ e.obs || '' }}
              </div>
            </div>
            <span
              :class="claseEstado(e.estado)"
              style="padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.75rem"
            >
              {{ e.estado }}
            </span>
            <template v-if="puedeEditar">
              <button class="btn btn-sm btn-outline" @click="abrirModal(e)">Editar</button>
              <button class="btn btn-sm btn-danger" @click="eliminarEquipo(e)">Eliminar</button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Modal de alta y edición -->
  <BaseModal :abierto="modalAbierto" @cerrar="modalAbierto = false">
    <h2>{{ form.id ? 'Editar Equipo' : 'Agregar Equipo' }}</h2>
    <form @submit.prevent="guardar">
      <div>
        <label>Tipo</label>
        <select v-model="form.tipo" required>
          <option value="">Seleccione...</option>
          <option v-for="t in TIPOS_FORM" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
      <div class="full">
        <label>Nombre / Identificacion</label>
        <input v-model="form.nombre" required />
      </div>
      <div>
        <label>Estado</label>
        <select v-model="form.estado" required>
          <option value="Bueno">Bueno</option>
          <option value="Mal estado">Mal estado</option>
          <option value="En taller">En taller</option>
          <option value="Dada de baja">Dada de baja</option>
        </select>
      </div>
      <div><label>Fecha Revision</label><input v-model="form.fechaRev" type="date" required /></div>
      <div><label>Fecha Vencimiento</label><input v-model="form.fechaVen" type="date" /></div>
      <div class="full">
        <label>Observaciones</label>
        <textarea v-model="form.obs" rows="2" />
      </div>
      <div
        class="full"
        style="display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 0.5rem"
      >
        <button type="button" class="btn btn-outline" @click="modalAbierto = false">Cancelar</button>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </div>
    </form>
  </BaseModal>
</template>

<style scoped>
/* Enlace y estado de sesión del encabezado. */
.header a {
  color: #93c5fd;
  font-size: 0.8rem;
  text-decoration: none;
}
.header a:hover {
  text-decoration: underline;
}

.auth-info {
  text-align: right;
  padding: 0.5rem 2rem;
  background: #f8fafc;
  border-bottom: 1px solid #e5e7eb;
  font-size: 0.8rem;
  color: #374151;
}
.auth-info a {
  color: #0f3460;
}

/* El espaciado va en el encabezado de la barra, no en la barra completa. */
.alert-bar {
  padding: 0;
}
.alert-bar .alert-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 1rem 1.25rem;
  cursor: pointer;
  user-select: none;
}
.alert-bar .alert-header h3 {
  color: #991b1b;
  font-size: 0.95rem;
  margin: 0;
}
.alert-bar .alert-toggle {
  font-size: 1.1rem;
  color: #991b1b;
  transition: transform 0.2s;
}
.alert-bar .alert-toggle.collapsed {
  transform: rotate(-90deg);
}
.alert-bar .alert-content {
  overflow: hidden;
  transition: max-height 0.25s ease;
  padding: 0 1.25rem;
}
.alert-bar .alert-content.collapsed {
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
}
.alert-bar .alert-content:not(.collapsed) {
  max-height: 2000px;
  padding-bottom: 1rem;
}

/* Borde de color según el estado de cada total. */
.stat {
  background: #fff;
  border-radius: 12px;
  padding: 1rem 0.75rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  text-align: center;
  border-top: 3px solid #0f3460;
  position: relative;
  overflow: hidden;
}
.stat::before {
  content: '';
  position: absolute;
  inset: 0;
  opacity: 0.06;
  border-radius: 12px;
}
.stat-total {
  border-top-color: #0f3460;
}
.stat-total::before {
  background: linear-gradient(135deg, #0f3460, #4f8bc9);
}
.stat-bueno {
  border-top-color: #059669;
}
.stat-bueno::before {
  background: linear-gradient(135deg, #059669, #6ee7b7);
}
.stat-mal {
  border-top-color: #dc2626;
}
.stat-mal::before {
  background: linear-gradient(135deg, #dc2626, #fca5a5);
}
.stat-taller {
  border-top-color: #d97706;
}
.stat-taller::before {
  background: linear-gradient(135deg, #d97706, #fcd34d);
}
.stat-baja {
  border-top-color: #6b7280;
}
.stat-baja::before {
  background: linear-gradient(135deg, #6b7280, #d1d5db);
}
.stat .num {
  font-size: 1.6rem;
  font-weight: 800;
  position: relative;
  color: #0f3460;
}
.stat .lbl {
  font-size: 0.7rem;
  color: #6b7280;
  margin-top: 0.15rem;
  position: relative;
  font-weight: 500;
}

/* Punto de color del estado. */
.item-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 0.5rem;
  flex-shrink: 0;
}
</style>
