// Áreas de la empresa disponibles en los formularios.
export const AREAS = [
  'Administracion',
  'Asesorias',
  'Talento Humano',
  'Operaciones',
  'Clase Aparte',
  'Gerencia',
  'Otros',
]

// Se guarda sin tilde, pero se muestra con tilde.
export const ETIQUETA_AREA = {
  Administracion: 'Administración',
  Asesorias: 'Asesorías',
}

export function etiquetaArea(area) {
  return ETIQUETA_AREA[area] || area || ''
}
