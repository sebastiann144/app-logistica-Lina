<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppAuthBar from '@/components/layout/AppAuthBar.vue'
import AppMobileNav from '@/components/layout/AppMobileNav.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import FiltroVehiculoBar from '@/components/layout/FiltroVehiculoBar.vue'
import LoginAdminModal from '@/components/layout/LoginAdminModal.vue'
import { useAuthStore } from '@/stores/auth'
import { useDatosStore } from '@/stores/datos'

// Arma la estructura común de la app: menú lateral, navegación móvil,
// cabecera, barra de sesión y el espacio donde se muestran las vistas.
const auth = useAuthStore()
const datos = useDatosStore()
const route = useRoute()

// Mant. Equipos y Equipos Asignados ocupan toda la pantalla, sin cabecera ni barra de sesión.
const sinShell = computed(() => !!route.meta.sinShell)

// El filtro por vehículo aparece solo en las pantallas que lo usan y solo para admin.
const mostrarFiltro = computed(
  () => !sinShell.value && !!route.meta.filtroVehiculo && auth.esAdmin,
)

// No pedimos datos hasta saber si hay sesión: sin ella Firestore niega el
// acceso y el muro se quedaría vacío.
const conectando = computed(() => !auth.listo)

onMounted(async () => {
  await auth.iniciar()
  if (!auth.errorSesion) await datos.cargarTodo()
})

// Si la sesión de visitante falló por red y vuelve sola, cargamos los datos que faltaban.
watch(
  () => auth.usuario?.uid,
  async (uid) => {
    if (uid && !datos.cargado && !datos.cargando && !auth.errorSesion) {
      await datos.cargarTodo()
    }
  },
)

async function reintentar() {
  if (auth.errorSesion) {
    const ok = await auth.reintentarSesion()
    if (!ok) return
  }
  await datos.cargarTodo()
}
</script>

<template>
  <div class="main-wrapper">
    <AppSidebar />
    <AppMobileNav />
    <div v-if="!sinShell" class="header">
      <h1>Control de Operaciones</h1>
      <div class="user">Lina · Clase Alpha</div>
    </div>
    <AppAuthBar v-if="!sinShell" />
    <div v-if="sinShell" class="embed-wrapper">
      <div v-if="conectando" class="estado-conexion">Conectando con el servidor…</div>
      <RouterView v-else />
    </div>
    <div v-else class="container" :class="{ 'container-ancho': route.meta.anchoCompleto }">
      <div v-if="conectando" class="estado-conexion">Conectando con el servidor…</div>

      <div v-else-if="auth.errorSesion" class="alert-bar show">
        <h3>No se pudo conectar con el servidor</h3>
        <p>{{ auth.errorSesion }}</p>
        <button class="btn btn-primary btn-sm" @click="reintentar">Reintentar</button>
      </div>

      <template v-else>
        <div v-if="datos.cargando" class="loading-bar show">Cargando datos desde la nube...</div>

        <template v-else>
          <div v-if="datos.error" class="alert-bar show">
            <h3>Algunos datos no se pudieron cargar</h3>
            <p>{{ datos.error }}</p>
            <button class="btn btn-primary btn-sm" @click="reintentar">Reintentar</button>
          </div>

          <FiltroVehiculoBar v-if="mostrarFiltro" />
          <RouterView />
        </template>
      </template>
    </div>
  </div>
  <LoginAdminModal />
</template>

<style scoped>
.embed-wrapper {
  flex: 1;
  min-height: 100vh;
}

/* Préstamo de carros aprovecha todo el ancho disponible. */
.container-ancho {
  max-width: none;
  width: 100%;
}
</style>
