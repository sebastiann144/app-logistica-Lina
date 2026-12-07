<script setup>
import { ref } from 'vue'
import { useAlertas } from '@/composables/useAlertas'
import { ITEMS_MENU } from '@/nav'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { totalAlertas } = useAlertas()
// La barra se abre al pasar el mouse o al hacer clic en la marca.
const expandido = ref(false)
</script>

<template>
  <nav
    class="sidebar"
    :class="{ expanded: expandido }"
    @mouseenter="expandido = true"
    @mouseleave="expandido = false"
  >
    <div class="brand" @click="expandido = !expandido">
      <span class="icon">☰</span>
      <span>Clase Alpha</span>
    </div>
    <div class="nav">
      <RouterLink
        v-for="item in ITEMS_MENU"
        v-show="auth.puede(item.requiere)"
        :key="item.to"
        class="nav-item"
        active-class="active"
        :to="item.to"
      >
        <span class="nav-icon">
          {{ item.icono }}
          <span
            v-if="item.to === '/home' && auth.esAdmin && totalAlertas"
            class="nav-badge"
            :title="`${totalAlertas} alertas en Inicio`"
          >
            {{ totalAlertas > 99 ? '99+' : totalAlertas }}
          </span>
        </span>
        <span class="nav-label">{{ item.etiqueta }}</span>
      </RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.nav-item {
  text-decoration: none;
}

/* El aviso queda pegado al icono para que también se vea con el menú cerrado. */
.nav-icon {
  position: relative;
}

.nav-badge {
  position: absolute;
  top: -6px;
  right: -8px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 0.6rem;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  box-shadow: 0 0 0 2px #1a1a2e;
}
</style>
