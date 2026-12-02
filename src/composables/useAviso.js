// Muestra un mensaje breve después de guardar, editar o eliminar.
import { onBeforeUnmount, ref } from 'vue'

export function useAviso() {
  const aviso = ref('')
  let temporizador = null

  function mostrar(mensaje) {
    aviso.value = mensaje
    clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      aviso.value = ''
    }, 3200)
  }

  onBeforeUnmount(() => clearTimeout(temporizador))

  return { aviso, mostrar }
}
