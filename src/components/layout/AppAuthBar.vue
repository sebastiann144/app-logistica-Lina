<script setup>
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

// Quien solo visita el muro aparece como visitante: su botón abre el acceso, no cierra sesión.
const textoBoton = computed(() =>
  auth.esCuentaReal ? 'Cerrar sesión' : 'Iniciar sesión como admin',
)
</script>

<template>
  <div class="auth-bar">
    <span class="email">{{ auth.etiquetaUsuario }}</span>
    <button class="btn-link" @click="auth.alPresionarBotonSesion()">{{ textoBoton }}</button>
  </div>
</template>
