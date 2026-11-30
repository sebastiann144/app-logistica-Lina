// Opciones del menú lateral y de móvil. `requiere` define qué rol puede ver cada una.
export const ITEMS_MENU = [
  // El inicio es el Muro Público, así que "/" lleva al muro y el Home está en "/home".
  { to: '/home', icono: '🏠', etiqueta: 'Home', corto: 'Home', requiere: 'admin' },
  { to: '/vehiculos', icono: '🚗', etiqueta: 'Vehiculos', corto: 'Veh.', requiere: 'admin' },
  {
    to: '/prestamo-carros',
    icono: '🔑',
    etiqueta: 'Prestamo Carros',
    corto: 'Prest.',
    requiere: 'admin',
  },
  {
    to: '/prestamo-equipos',
    icono: '📦',
    etiqueta: 'Prestamo Equipos',
    corto: 'Equip.',
    requiere: 'admin',
  },
  {
    to: '/checklist-despacho',
    icono: '✅',
    etiqueta: 'Checklist Despacho',
    corto: 'Checklist',
    requiere: 'admin',
  },
  { to: '/muro-publico', icono: '🌐', etiqueta: 'Muro Publico', corto: 'Muro' },
  {
    to: '/mant-equipos',
    icono: '⚙️',
    etiqueta: 'Mant. Equipos',
    corto: 'M.Eq.',
    requiere: 'mant',
  },
  {
    to: '/equipos-asignados',
    icono: '🖥️',
    etiqueta: 'EQUIPOS ASIGNADOS',
    corto: 'Eq.O.',
    requiere: 'equipos',
  },
  {
    to: '/inventario',
    icono: '📋',
    etiqueta: 'Inventario Eq.',
    corto: 'Inv.Eq.',
    requiere: 'admin',
  },
]
