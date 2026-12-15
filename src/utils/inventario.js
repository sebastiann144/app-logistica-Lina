// Funciones para manejar el inventario de equipos.
export const INV_ICONOS = {
  Computador: '💻',
  Portátil: '💻',
  Monitor: '🖥️',
  Impresora: '🖨️',
  Celular: '📱',
  Tablet: '📱',
  Router: '📡',
  Teléfono: '📞',
  Escáner: '📄',
  UPS: '🔋',
  Escritorio: '🗄️',
  Silla: '🪑',
  Otros: '📦',
}

// Tipos que se pueden elegir en el formulario de inventario.
export const INV_TIPOS = Object.entries(INV_ICONOS).map(([valor, icono]) => ({
  valor,
  icono,
  etiqueta: valor,
}))

export function invIcono(tipo) {
  return INV_ICONOS[tipo] || '📦'
}

export function invTipoIcono(valor) {
  return INV_ICONOS[valor] || '📦'
}

export function invRef(e) {
  return e.referencia || e.codigo || 'SIN-REF'
}

// Tipos de uso común. Las sillas son la excepción: con responsable siguen
// siendo activos asignables. Escritorio, Otros e Impresora se controlan siempre
// por cantidad y ubicación (impresoras, microondas, mesones...).
export const TIPOS_COMUNES = ['Silla', 'Escritorio', 'Otros', 'Impresora']
const TIPOS_COMUNES_SIEMPRE = ['Escritorio', 'Otros', 'Impresora']

// Textos que en los registros antiguos significan "sin responsable".
export function esSinAsignar(nombre) {
  const texto = String(nombre || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return !texto || ['sin asignar', 'sin asignacion', 'n/a', 'na', '-'].includes(texto)
}

// Asignaciones actuales del equipo.
export function invAsignaciones(e) {
  if (Array.isArray(e.asignaciones) && e.asignaciones.length) {
    return e.asignaciones
  }
  const lista = []
  if (e.asignadoA || e.ubicacion) {
    lista.push({ nombre: e.asignadoA || '', ubicacion: e.ubicacion || '' })
  }
  return lista
}

// Define si un equipo es de uso común.
// Si el registro trae controlTipo o requiereAsignacion, se respeta ese valor.
// Las sillas solo son comunes cuando no tienen responsable; los demás tipos
// de esta lista son comunes siempre.
export function invEsComun(e) {
  if (e.controlTipo) return e.controlTipo === 'comun'
  if (e.requiereAsignacion !== undefined) return !e.requiereAsignacion

  const tipo = String(e.tipo || '').trim()
  if (tipo === 'Silla') {
    return !invAsignaciones(e).some((a) => a.nombre && !esSinAsignar(a.nombre))
  }
  return TIPOS_COMUNES_SIEMPRE.includes(tipo)
}

// Un equipo dado de baja deja de contar como disponible y no se puede asignar.
// Se respeta el flag nuevo y también el estado que usaban los registros viejos.
export function invEsBaja(e) {
  if (!e) return false
  if (typeof e.dadoBaja === 'boolean') return e.dadoBaja
  const texto = String(e.dadoBaja || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return (
    ['si', 'true', '1'].includes(texto) ||
    String(e.estadoGestion || '').toLowerCase() === 'dado de baja'
  )
}

// Solo cuenta como asignado si hay una persona responsable. Estar en Bodega
// o Cocina no convierte el equipo en asignado.
export function invEstaAsignado(e) {
  return invAsignaciones(e).some((a) => a.nombre && !esSinAsignar(a.nombre))
}

// Unidades del equipo y unidades asignadas.
export function invUnidades(e) {
  return Math.max(1, parseInt(e.existencias) || 1)
}
export function invUnidadesAsignadas(e) {
  return invEstaAsignado(e) ? invUnidades(e) : 0
}

// Completa los campos que faltan en registros antiguos para que las pantallas
// puedan usarlos sin más comprobaciones.
export function normalizarInventario(e) {
  let asignaciones = Array.isArray(e.asignaciones) ? e.asignaciones : []
  if (!asignaciones.length && (e.asignadoA || e.ubicacion)) {
    asignaciones = [{ nombre: e.asignadoA || '', ubicacion: e.ubicacion || '' }]
  }
  return {
    ...e,
    referencia: e.referencia || e.codigo || '',
    nombreRef: e.nombreRef || e.codigo || e.referencia || '',
    existencias: e.existencias != null ? e.existencias : 1,
    codigo: e.codigo || '',
    asignaciones,
  }
}
