// Accesorios disponibles al asignar o devolver un equipo.
// Se guardan separados por comas para respetar el formato de los registros actuales.
export const ACCESORIOS = [
  'Mouse',
  'Teclado',
  'Audífonos',
  'Cargador',
  'Estuche',
  'Forro',
  'Base',
  'Cable',
]

// Convierte "Mouse, Cargador" en ['Mouse', 'Cargador'] sin duplicados.
// También acepta punto y coma, que aparece en registros antiguos.
export function parseAccesorios(valor) {
  if (!valor) return []
  const vistos = new Set()
  return String(valor)
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter((x) => {
      if (!x) return false
      const key = x
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      if (vistos.has(key)) return false
      vistos.add(key)
      return true
    })
}

// Vuelve a armar el texto que se guarda en Firestore.
export function joinAccesorios(lista) {
  return parseAccesorios((lista || []).join(',')).join(', ')
}
