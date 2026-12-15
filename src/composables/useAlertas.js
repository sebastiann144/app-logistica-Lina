// Calcula las alertas del Inicio y el número que se muestra en el menú.
// Así la vista y el menú cuentan exactamente lo mismo.
import { computed, ref } from 'vue'
import { useDatosStore } from '@/stores/datos'
import { useFiltroStore } from '@/stores/filtro'
import { diffDias, hoy } from '@/utils/fechas'

const ALERTAS_OCULTAS_KEY = 'clase-alpha-alertas-ocultas'
const ALERTAS_VISTAS_KEY = 'clase-alpha-alertas-vistas'

// Estas listas viven fuera de la función para que Inicio, el menú lateral y el
// menú del celular cuenten exactamente lo mismo. "Vistas" baja del contador;
// "ocultas" además las quita de la lista.
const alertasOcultas = ref(leerSet(ALERTAS_OCULTAS_KEY))
const alertasVistas = ref(leerSet(ALERTAS_VISTAS_KEY))

function leerSet(key) {
  try {
    const guardadas = JSON.parse(localStorage.getItem(key) || '[]')
    return new Set(Array.isArray(guardadas) ? guardadas : [])
  } catch {
    return new Set()
  }
}

function guardarSet(key, conjunto) {
  try {
    localStorage.setItem(key, JSON.stringify([...conjunto]))
  } catch {
    // Si el navegador bloquea el almacenamiento, sigue funcionando en esta sesión.
  }
}

// Si Lina cambia una alerta en otra pestaña, el menú y la vista se enteran.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (evento) => {
    if (evento.key === ALERTAS_OCULTAS_KEY || evento.key === ALERTAS_VISTAS_KEY || evento.key === null) {
      alertasOcultas.value = leerSet(ALERTAS_OCULTAS_KEY)
      alertasVistas.value = leerSet(ALERTAS_VISTAS_KEY)
    }
  })
}

export function useAlertas() {
  const datos = useDatosStore()
  const filtro = useFiltroStore()

  // Reservas que aún faltan por confirmar.
  const reservasPendientes = computed(() =>
    filtro.filtrar(datos.reservas).filter((r) => r.estado !== 'Solicitado'),
  )

  // Agrupa las alertas por categoría. El color lo define la primera que entra,
  // por eso importa el orden en que se revisan.
  const categoriasAlertas = computed(() => {
    const hoyDate = new Date()
    const categorias = []

    function addAlerta(cat, icon, color, msg, tipo, origen) {
      let grupo = categorias.find((g) => g.cat === cat)
      if (!grupo) {
        grupo = { cat, icon, color, items: [] }
        categorias.push(grupo)
      }
      // La clave identifica la alerta aunque cambie el texto de días restantes.
      // El tipo incluido permite que una alerta oculta vuelva si pasa a crítica.
      const key = `${tipo}|${origen || `${cat}|${msg}`}`
      grupo.items.push({ msg, tipo, key })
    }

    // Mantenimientos
    filtro.filtrar(datos.mantenimientos).forEach((m) => {
      if (m.proxFecha && new Date(m.proxFecha) <= hoyDate) {
        addAlerta(
          'Mantenimiento',
          '🔧',
          '#dc2626',
          `${m.vehiculo} — ${m.tipo} vencido el ${m.proxFecha}`,
          'danger',
          `mantenimiento-fecha-${m.id || m.vehiculo}-${m.proxFecha}`,
        )
      } else if (m.proxFecha) {
        const dias = diffDias(hoy(), m.proxFecha)
        if (dias >= -30 && dias < 0) {
          addAlerta(
            'Mantenimiento',
            '🔧',
            '#f59e0b',
            `${m.vehiculo} — ${m.tipo} vence en ${Math.abs(dias)} días (${m.proxFecha})`,
            'warning',
            `mantenimiento-fecha-${m.id || m.vehiculo}-${m.proxFecha}`,
          )
        }
      }
      if (m.proxKm) {
        const ultKm = [...datos.mantenimientos]
          .filter((x) => x.vehiculo === m.vehiculo && x.km)
          .sort((a, b) => b.km - a.km)[0]
        if (ultKm && ultKm.proxKm && ultKm.km >= ultKm.proxKm) {
          addAlerta(
            'Mantenimiento',
            '🔧',
            '#dc2626',
            `${m.vehiculo} — ${m.tipo} excedió km (${ultKm.km}/${ultKm.proxKm})`,
            'danger',
            `mantenimiento-km-${m.id || m.vehiculo}-${ultKm.proxKm}`,
          )
        }
      }
    })

    // Revisión de gas
    filtro.filtrar(datos.revisionGas).forEach((r) => {
      if (new Date(r.vence) <= hoyDate) {
        addAlerta(
          'Revisión Gas',
          '⛽',
          '#dc2626',
          `${r.vehiculo} vencida el ${r.vence}`,
          'danger',
          `revision-gas-${r.id || r.vehiculo}-${r.vence}`,
        )
      } else {
        const dias = diffDias(hoy(), r.vence)
        if (dias >= -30 && dias < 0) {
          addAlerta(
            'Revisión Gas',
            '⛽',
            '#f59e0b',
            `${r.vehiculo} vence en ${Math.abs(dias)} días (${r.vence})`,
            'warning',
            `revision-gas-${r.id || r.vehiculo}-${r.vence}`,
          )
        }
      }
    })

    // Líquidos y revisión de aceite
    filtro.filtrar(datos.liquidos).forEach((l) => {
      const bajos = ['aceite', 'refrigerante', 'frenos', 'direccion', 'limpia']
        .filter((f) => l[f] && l[f] !== 'OK')
        .map((f) => ({ f, v: l[f] }))
      if (bajos.length) {
        bajos.forEach((b) => {
          addAlerta(
            'Revisión Aceite',
            '🛢️',
            '#f59e0b',
            `${l.vehiculo} — ${b.f} en ${b.v}`,
            'warning',
            `liquido-${l.id || l.vehiculo}-${b.f}-${b.v}`,
          )
        })
      }
    })

    // Préstamos de carros
    filtro
      .filtrar(datos.prestamos)
      .filter((p) => p.estado === 'En uso')
      .forEach((p) => {
        const salida = new Date(p.fechaSalida + 'T' + (p.horaSalida || '00:00'))
        const horas = (new Date() - salida) / (1000 * 60 * 60)
        if (horas > 24) {
          addAlerta(
            'Préstamo Carros',
            '🚗',
            '#dc2626',
            `${p.vehiculo} — ${p.solicitante} lleva ${Math.floor(horas)}h sin devolver`,
            'danger',
            `prestamo-carro-${p.id || `${p.vehiculo}-${p.solicitante}`}`,
          )
        } else if (horas > 12) {
          addAlerta(
            'Préstamo Carros',
            '🚗',
            '#f59e0b',
            `${p.vehiculo} — ${p.solicitante} lleva ${Math.floor(horas)}h en uso`,
            'warning',
            `prestamo-carro-${p.id || `${p.vehiculo}-${p.solicitante}`}`,
          )
        }
      })

    // Pico y placa: se avisa con 30 días de anticipación.
    filtro.filtrar(datos.permisos).forEach((p) => {
      if (new Date(p.fin) <= hoyDate) {
        addAlerta(
          'Pico y Placa',
          '🚦',
          '#dc2626',
          `${p.vehiculo} — ${p.municipio} vencido el ${p.fin}`,
          'danger',
          `permiso-${p.id || p.vehiculo}-${p.fin}`,
        )
      } else {
        const dias = diffDias(hoy(), p.fin)
        if (dias >= 0 && dias <= 30) {
          addAlerta(
            'Pico y Placa',
            '🚦',
            '#f59e0b',
            `${p.vehiculo} — Próximo a vencer (${dias} días - ${p.fin})`,
            'warning',
            `permiso-${p.id || p.vehiculo}-${p.fin}`,
          )
        }
      }
    })

    // Préstamos de equipos
    datos.equipos.forEach((e) => {
      if (!e.fechaEntrada) {
        const dias = diffDias(e.fechaSalida, hoy())
        if (dias > 7)
          addAlerta(
            'Préstamo Equipos',
            '📦',
            '#dc2626',
            `${e.equipo} — ${e.solicitante} lleva ${dias} días sin devolver`,
            'danger',
            `equipo-${e.id || e.equipo}-${e.fechaSalida}`,
          )
        else if (dias > 3)
          addAlerta(
            'Préstamo Equipos',
            '📦',
            '#f59e0b',
            `${e.equipo} — ${e.solicitante} lleva ${dias} días sin devolver`,
            'warning',
            `equipo-${e.id || e.equipo}-${e.fechaSalida}`,
          )
      }
    })

    // SOAT
    filtro.filtrar(datos.soat).forEach((s) => {
      const vence = new Date(s.vence)
      const ahoraDate = new Date()
      if (vence < ahoraDate) {
        addAlerta(
          'SOAT',
          '🪪',
          '#dc2626',
          `${s.vehiculo} — Vencido el ${s.vence}`,
          'danger',
          `soat-${s.id || s.vehiculo}-${s.vence}`,
        )
      } else {
        const dias = diffDias(hoy(), s.vence)
        if (dias >= 0 && dias <= 30) {
          addAlerta(
            'SOAT',
            '🪪',
            '#f59e0b',
            `${s.vehiculo} — Próximo a vencer (${dias} días - ${s.vence})`,
            'warning',
            `soat-${s.id || s.vehiculo}-${s.vence}`,
          )
        }
      }
    })

    // Kilometraje: solo cuenta el último registro de cada vehículo.
    filtro.filtrar(datos.kilometraje).forEach((k) => {
      const v = datos.vehiculos.find((x) => x.placa === k.vehiculo)
      if (!v) return
      const regs = datos.kilometraje
        .filter((r) => r.vehiculo === k.vehiculo)
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
      const ult = regs[regs.length - 1]
      if (ult !== k) return
      const proxMeta = Math.ceil(k.km / 10000) * 10000
      const diff = proxMeta - k.km
      if (diff <= 0) {
        addAlerta(
          'Kilometraje',
          '📏',
          '#dc2626',
          `${k.vehiculo} alcanzó ${k.km.toLocaleString()} km — Meta ${proxMeta.toLocaleString()}`,
          'danger',
          `kilometraje-${k.id || k.vehiculo}-${proxMeta}`,
        )
      } else if (diff <= 1000) {
        addAlerta(
          'Kilometraje',
          '📏',
          '#f59e0b',
          `${k.vehiculo} próximo a ${proxMeta.toLocaleString()} km (${diff} km restantes)`,
          'warning',
          `kilometraje-${k.id || k.vehiculo}-${proxMeta}`,
        )
      }
      // Vencimiento personalizado
      if (k.alertaKm) {
        const diffV = k.alertaKm - k.km
        if (diffV <= 0) {
          addAlerta(
            'Kilometraje Venc',
            '📏',
            '#dc2626',
            `${k.vehiculo} — vencimiento alcanzado (${k.alertaKm.toLocaleString()} km)`,
            'danger',
            `kilometraje-venc-${k.id || k.vehiculo}-${k.alertaKm}`,
          )
        } else if (diffV <= 1000) {
          addAlerta(
            'Kilometraje Venc',
            '📏',
            '#f59e0b',
            `${k.vehiculo} — próximo vencimiento en ${diffV} km`,
            'warning',
            `kilometraje-venc-${k.id || k.vehiculo}-${k.alertaKm}`,
          )
        }
      }
    })

    // Hojas de ruta que siguen abiertas después de su fecha de vencimiento.
    filtro.filtrar(datos.checklistRutas).forEach((r) => {
      if (r.estado !== 'Cerrada' && r.fecha && r.fecha < hoy()) {
        const conjunto = (r.paradas || []).map((p) => p.conjunto).filter(Boolean).join(' → ')
        addAlerta(
          'Checklist Despacho',
          '📋',
          '#f59e0b',
          `${conjunto || 'Hoja sin conjunto'} — hoja del ${r.fecha} sigue ${r.estado || 'abierta'}`,
          'warning',
          `checklist-${r.id || r.fecha}`,
        )
      }
    })

    // Se quitan solo las alertas ocultadas con la X. Las revisadas se quedan
    // en la lista, pero se marcan para no contar en el badge del menú.
    return categorias
      .map((g) => {
        const items = g.items
          .filter((i) => !alertasOcultas.value.has(i.key))
          .map((i) => ({ ...i, revisada: alertasVistas.value.has(i.key) }))
        const pendientes = items.filter((i) => !i.revisada)
        return {
          ...g,
          items,
          danger: pendientes.filter((i) => i.tipo === 'danger').length,
          warning: pendientes.filter((i) => i.tipo === 'warning').length,
        }
      })
      .filter((g) => g.items.length)
  })

  // Número total de alertas pendientes. Las revisadas siguen visibles, pero ya
  // no suman al contador del menú.
  const totalAlertas = computed(() =>
    categoriasAlertas.value.reduce(
      (total, grupo) => total + grupo.items.filter((i) => !i.revisada).length,
      0,
    ),
  )

  const hayOcultas = computed(() => alertasOcultas.value.size > 0)
  const hayRevisadas = computed(() => alertasVistas.value.size > 0)

  // Marca una alerta como revisada: baja del contador, pero sigue en la lista.
  function marcarAlertaRevisada(key) {
    if (!key || alertasVistas.value.has(key)) return
    alertasVistas.value = new Set([...alertasVistas.value, key])
    guardarSet(ALERTAS_VISTAS_KEY, alertasVistas.value)
  }

  // Marca como revisadas todas las alertas visibles en este momento.
  function marcarTodasAlertasRevisadas() {
    const keys = categoriasAlertas.value.flatMap((grupo) => grupo.items.map((item) => item.key))
    if (!keys.length) return
    alertasVistas.value = new Set([...alertasVistas.value, ...keys])
    guardarSet(ALERTAS_VISTAS_KEY, alertasVistas.value)
  }

  // La X sigue ocultando la alerta de la lista.
  function ocultarAlerta(key) {
    if (!key) return
    alertasOcultas.value = new Set([...alertasOcultas.value, key])
    guardarSet(ALERTAS_OCULTAS_KEY, alertasOcultas.value)
  }

  // Devuelve todas las alertas ocultas a la lista.
  function restaurarAlertas() {
    alertasOcultas.value = new Set()
    guardarSet(ALERTAS_OCULTAS_KEY, alertasOcultas.value)
  }

  // Vuelven a contar las alertas antes marcadas como revisadas.
  function restaurarRevisiones() {
    alertasVistas.value = new Set()
    guardarSet(ALERTAS_VISTAS_KEY, alertasVistas.value)
  }

  return {
    reservasPendientes,
    categoriasAlertas,
    totalAlertas,
    hayOcultas,
    hayRevisadas,
    marcarAlertaRevisada,
    marcarTodasAlertasRevisadas,
    ocultarAlerta,
    restaurarAlertas,
    restaurarRevisiones,
  }
}
