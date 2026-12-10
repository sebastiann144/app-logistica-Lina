import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import MuroPublicoView from '@/views/MuroPublicoView.vue'

// Cada pantalla tiene su ruta. `requiere` define quién puede entrar:
//  - 'admin'   -> solo operaciones
//  - 'mant'    -> operaciones o mantenimiento
//  - 'equipos' -> operaciones o gestión humana
// `sinShell` quita la cabecera y la barra de sesión en las vistas a pantalla completa.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/muro-publico' },
    {
      path: '/home',
      name: 'home',
      component: () => import('@/views/HomeView.vue'),
      meta: { requiere: 'admin', filtroVehiculo: true },
    },
    {
      path: '/muro-publico',
      name: 'muro-publico',
      component: MuroPublicoView,
    },
    {
      path: '/vehiculos',
      name: 'vehiculos',
      component: () => import('@/views/VehiculosView.vue'),
      meta: { requiere: 'admin', filtroVehiculo: true },
    },
    {
      path: '/prestamo-carros',
      name: 'prestamo-carros',
      component: () => import('@/views/PrestamoCarrosView.vue'),
      meta: { requiere: 'admin', filtroVehiculo: true, anchoCompleto: true },
    },
    {
      path: '/prestamo-equipos',
      name: 'prestamo-equipos',
      component: () => import('@/views/PrestamoEquiposView.vue'),
      meta: { requiere: 'admin' },
    },
    {
      path: '/checklist-despacho',
      name: 'checklist-despacho',
      component: () => import('@/views/ChecklistDespachoView.vue'),
      meta: { requiere: 'admin' },
    },
    {
      path: '/mant-equipos',
      name: 'mant-equipos',
      component: () => import('@/views/MantEquiposView.vue'),
      meta: { requiere: 'mant', sinShell: true },
    },
    {
      path: '/equipos-asignados',
      name: 'equipos-asignados',
      component: () => import('@/views/EquiposAsignadosView.vue'),
      meta: { requiere: 'equipos', sinShell: true },
    },
    {
      path: '/inventario',
      name: 'inventario',
      component: () => import('@/views/InventarioView.vue'),
      meta: { requiere: 'admin' },
    },
    // Estos enlaces siguen existiendo en favoritos y se redirigen a la pantalla correcta:
    //  - /asignaciones-equipos.html -> Equipos Asignados.
    //  - /equipos-oficina.html -> Equipos Asignados (ahí se ven los registros antiguos).
    { path: '/asignaciones-equipos', redirect: '/equipos-asignados' },
    { path: '/equipos-oficina', redirect: '/equipos-asignados' },
    // Cualquier dirección desconocida vuelve al Muro Público.
    { path: '/:pathMatch(.*)*', redirect: '/muro-publico' },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  // Esperamos a saber si hay sesión antes de decidir; si no, un admin que recarga acabaría en el muro.
  await auth.esperarListo()
  if (!auth.puede(to.meta.requiere)) {
    return { name: 'muro-publico' }
  }
  return true
})

export default router
