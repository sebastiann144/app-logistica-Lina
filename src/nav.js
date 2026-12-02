// Opciones del menú lateral y de móvil. `requiere` define qué rol puede ver cada una.
export const ITEMS_MENU = [
  // El inicio es el Muro Público, así que "/" lleva al muro y el Home está en "/home".
  { to: '/home', icono: '🏠', etiqueta: 'Inicio', corto: 'Inicio', requiere: 'admin' },
  { to: '/vehiculos', icono: '🚗', etiqueta: 'Vehículos', corto: 'Veh.', requiere: 'admin' },
  {
    to: '/prestamo-carros',
    icono: '🔑',
    etiqueta: 'Préstamo de carros',
    corto: 'Prést.',
    requiere: 'admin',
  },
  {
    to: '/prestamo-equipos',
    icono: '📦',
    etiqueta: 'Préstamo de equipos',
    corto: 'Equip.',
    requiere: 'admin',
  },
  {
    to: '/checklist-despacho',
    icono: '✅',
    etiqueta: 'Checklist de despacho',
    corto: 'Checklist',
    requiere: 'admin',
  },
  { to: '/muro-publico', icono: '🌐', etiqueta: 'Muro público', corto: 'Muro' },
  {
    to: '/mant-equipos',
    icono: '⚙️',
    etiqueta: 'Mant. equipos',
    corto: 'M.Eq.',
    requiere: 'mant',
  },
  {
    to: '/equipos-asignados',
    icono: '🖥️',
    etiqueta: 'Equipos asignados',
    corto: 'Eq.O.',
    requiere: 'equipos',
  },
  {
    to: '/inventario',
    icono: '📋',
    etiqueta: 'Inventario de equipos',
    corto: 'Inv.Eq.',
    requiere: 'admin',
  },
]
