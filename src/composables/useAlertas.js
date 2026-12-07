// Calcula las alertas del Inicio y el número que se muestra en el menú.
// Así la vista y el menú cuentan exactamente lo mismo.
import { computed } from 'vue'
import { useDatosStore } from '@/stores/datos'
import { useFiltroStore } from '@/stores/filtro'
import { diffDias, hoy } from '@/utils/fechas'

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

    function addAlerta(cat, icon, color, msg, tipo) {
      let grupo = categorias.find((g) => g.cat === cat)
      if (!grupo) {
        grupo = { cat, icon, color, items: [] }
        categorias.push(grupo)
      }
      grupo.items.push({ msg, tipo })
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
          )
        }
      }
    })

    // Revisión de gas
    filtro.filtrar(datos.revisionGas).forEach((r) => {
      if (new Date(r.vence) <= hoyDate) {
        addAlerta('Revisión Gas', '⛽', '#dc2626', `${r.vehiculo} vencida el ${r.vence}`, 'danger')
      } else {
        const dias = diffDias(hoy(), r.vence)
        if (dias >= -30 && dias < 0) {
          addAlerta(
            'Revisión Gas',
            '⛽',
            '#f59e0b',
            `${r.vehiculo} vence en ${Math.abs(dias)} días (${r.vence})`,
            'warning',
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
          addAlerta('Revisión Aceite', '🛢️', '#f59e0b', `${l.vehiculo} — ${b.f} en ${b.v}`, 'warning')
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
          )
        } else if (horas > 12) {
          addAlerta(
            'Préstamo Carros',
            '🚗',
            '#f59e0b',
            `${p.vehiculo} — ${p.solicitante} lleva ${Math.floor(horas)}h en uso`,
            'warning',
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
          )
        else if (dias > 3)
          addAlerta(
            'Préstamo Equipos',
            '📦',
            '#f59e0b',
            `${e.equipo} — ${e.solicitante} lleva ${dias} días sin devolver`,
            'warning',
          )
      }
    })

    // SOAT
    filtro.filtrar(datos.soat).forEach((s) => {
      const vence = new Date(s.vence)
      const ahoraDate = new Date()
      if (vence < ahoraDate) {
        addAlerta('SOAT', '🪪', '#dc2626', `${s.vehiculo} — Vencido el ${s.vence}`, 'danger')
      } else {
        const dias = diffDias(hoy(), s.vence)
        if (dias >= 0 && dias <= 30) {
          addAlerta(
            'SOAT',
            '🪪',
            '#f59e0b',
            `${s.vehiculo} — Próximo a vencer (${dias} días - ${s.vence})`,
            'warning',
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
        )
      } else if (diff <= 1000) {
        addAlerta(
          'Kilometraje',
          '📏',
          '#f59e0b',
          `${k.vehiculo} próximo a ${proxMeta.toLocaleString()} km (${diff} km restantes)`,
          'warning',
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
          )
        } else if (diffV <= 1000) {
          addAlerta(
            'Kilometraje Venc',
            '📏',
            '#f59e0b',
            `${k.vehiculo} — próximo vencimiento en ${diffV} km`,
            'warning',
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
        )
      }
    })

    // Total de críticas y próximas a vencer por categoría.
    return categorias.map((g) => ({
      ...g,
      danger: g.items.filter((i) => i.tipo === 'danger').length,
      warning: g.items.filter((i) => i.tipo === 'warning').length,
    }))
  })

  // Número total de alertas que se ven en Inicio.
  const totalAlertas = computed(() =>
    categoriasAlertas.value.reduce((total, grupo) => total + grupo.items.length, 0),
  )

  return { reservasPendientes, categoriasAlertas, totalAlertas }
}
