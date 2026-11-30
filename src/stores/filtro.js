// Filtro por vehículo compartido entre Home, Vehículos y Préstamo de Carros.
// La barra aparece en App.vue, solo para admin y en las rutas que lo usan.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useDatosStore } from '@/stores/datos'

export const useFiltroStore = defineStore('filtro', () => {
  const datos = useDatosStore()

  // Placa elegida. Vacía = todos los vehículos.
  const vehiculo = ref('')

  const activo = computed(() => vehiculo.value !== '')

  const opciones = computed(() =>
    datos.vehiculos.map((v) => ({
      placa: v.placa,
      texto: `${v.placa} - ${v.marca || ''} ${v.modelo || ''}`.trim(),
    })),
  )

  const etiqueta = computed(() => {
    if (!vehiculo.value) return ''
    const v = datos.vehiculos.find((x) => x.placa === vehiculo.value)
    return v ? `${v.placa} - ${v.marca || ''} ${v.modelo || ''}`.trim() : vehiculo.value
  })

  // Filtra por placa. `campo` sirve cuando la placa se guarda con otro nombre.
  function filtrar(lista, campo = 'vehiculo') {
    if (!vehiculo.value) return lista
    return lista.filter((item) => item && item[campo] === vehiculo.value)
  }

  function coincide(item, campo = 'vehiculo') {
    if (!vehiculo.value) return true
    return item?.[campo] === vehiculo.value
  }

  function seleccionar(valor) {
    vehiculo.value = valor || ''
  }

  function limpiar() {
    vehiculo.value = ''
  }

  return { vehiculo, activo, opciones, etiqueta, filtrar, coincide, seleccionar, limpiar }
})
