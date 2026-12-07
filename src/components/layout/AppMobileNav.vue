<script setup>
import { useAlertas } from '@/composables/useAlertas'
import { ITEMS_MENU } from '@/nav'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { totalAlertas } = useAlertas()
</script>

<template>
  <nav class="mobile-nav">
    <RouterLink
      v-for="item in ITEMS_MENU"
      v-show="auth.puede(item.requiere)"
      :key="item.to"
      class="mob-item"
      active-class="active"
      :to="item.to"
    >
      <span class="mob-icon">
        {{ item.icono }}
        <span
          v-if="item.to === '/home' && auth.esAdmin && totalAlertas"
          class="mob-badge"
          :title="`${totalAlertas} alertas en Inicio`"
        >
          {{ totalAlertas > 99 ? '99+' : totalAlertas }}
        </span>
      </span>{{ item.corto }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.mob-item {
  text-decoration: none;
}

.mob-icon {
  position: relative;
  display: inline-block;
}

.mob-badge {
  position: absolute;
  top: -6px;
  right: -10px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 999px;
  background: #dc2626;
  color: #fff;
  font-size: 0.55rem;
  font-weight: 700;
  line-height: 15px;
  text-align: center;
}
</style>
