// Funciones de fecha que se usan en varias pantallas.

// Cuidado: toISOString() usa UTC y después de las 19:00 en Colombia da el día siguiente.
// Se mantiene ese criterio para no cambiar lo que ya quedó guardado.
export function hoy() {
  return new Date().toISOString().split('T')[0]
}

export function ahora() {
  return new Date().toTimeString().slice(0, 5)
}

export function diffDias(a, b) {
  return Math.round((new Date(b) - new Date(a)) / (1000 * 60 * 60 * 24))
}

// Convierte la fecha a dd/mm/aaaa, venga de Firestore o de un texto.
export function formatearFecha(valor) {
  if (!valor) return '-'
  if (typeof valor === 'string') return valor
  if (typeof valor.toDate === 'function') return valor.toDate().toLocaleDateString('es-CO')
  if (valor instanceof Date) return valor.toLocaleDateString('es-CO')
  return String(valor)
}
