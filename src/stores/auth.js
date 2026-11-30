// Maneja el acceso: quién entra, qué puede ver y cuándo se considera listo.
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { ADMIN_EMAIL, EDITOR_EQUIPOS_EMAIL, VISITANTE_MANT_EMAIL, auth } from '@/firebase'

export const useAuthStore = defineStore('auth', () => {
  const usuario = ref(null)
  const listo = ref(false)
  const cargandoSesion = ref(false)
  const errorSesion = ref('')
  const loginAbierto = ref(false)
  const errorLogin = ref('')
  const avisoReset = ref('')

  const email = computed(() => usuario.value?.email || '')
  // El muro público entra como visitante para poder leer datos. No es una cuenta
  // real: cerrarla solo la crearía de nuevo, así que el botón ofrece iniciar sesión.
  const esAnonimo = computed(() => !!usuario.value?.isAnonymous)
  const esCuentaReal = computed(() => !!usuario.value && !esAnonimo.value)
  const esAdmin = computed(() => email.value === ADMIN_EMAIL)
  const esEditorEquipos = computed(() => email.value === EDITOR_EQUIPOS_EMAIL)
  const esVisitanteMant = computed(() => email.value === VISITANTE_MANT_EMAIL)

  // Permisos para decidir qué opciones del menú ve cada persona.
  const puedeVerMantEquipos = computed(() => esAdmin.value || esVisitanteMant.value)
  const puedeVerEquiposAsignados = computed(() => esAdmin.value || esEditorEquipos.value)
  const puedeEditarEquipos = computed(() => esAdmin.value || esEditorEquipos.value)

  const etiquetaUsuario = computed(() => {
    if (!usuario.value) return 'No conectado'
    if (esAnonimo.value) return 'Visitante'
    return usuario.value.email || 'Visitante'
  })

  let iniciado = false
  let resolverListo = null
  let intentandoAnonimo = false
  // Se completa cuando ya sabemos quién hay detrás (o ya intentamos la sesión de
  // visitante). El router y App.vue esperan antes de decidir rutas o pedir datos.
  const promesaListo = new Promise((resolve) => {
    resolverListo = resolve
  })

  const ESPERA_SESION_MS = 12000

  function resolver() {
    if (listo.value) return
    listo.value = true
    resolverListo()
  }

  // Si Firebase tarda demasiado, mostramos el error con botón de reintentar en vez
  // de dejar el muro en blanco.
  function conLimite(promesa) {
    return Promise.race([
      promesa,
      new Promise((_, rechazar) => {
        setTimeout(() => rechazar(new Error('tiempo de espera agotado')), ESPERA_SESION_MS)
      }),
    ])
  }

  // Se llama una sola vez al arrancar la app.
  function iniciar() {
    if (iniciado) return promesaListo
    iniciado = true
    cargandoSesion.value = true
    // Si ni siquiera llega el primer estado de sesión, salimos del "Conectando..."
    // para no quedarnos colgados.
    setTimeout(() => {
      if (listo.value) return
      errorSesion.value =
        'No se pudo conectar con el servidor. Revisa la conexión e inténtalo de nuevo.'
      cargandoSesion.value = false
      resolver()
    }, ESPERA_SESION_MS)
    onAuthStateChanged(auth, async (user) => {
      usuario.value = user
      if (user) {
        errorSesion.value = ''
        cargandoSesion.value = false
        resolver()
        return
      }
      // Sin cuenta, el muro necesita una sesión para leer datos; entramos como visitante.
      if (intentandoAnonimo) return
      intentandoAnonimo = true
      cargandoSesion.value = true
      try {
        await conLimite(signInAnonymously(auth))
        // onAuthStateChanged volverá a avisar con el usuario visitante.
      } catch (e) {
        console.error('No se pudo iniciar la sesion anonima', e)
        errorSesion.value =
          'No se pudo conectar con el servidor. Revisa la conexión e inténtalo de nuevo.'
        cargandoSesion.value = false
        resolver()
      } finally {
        intentandoAnonimo = false
      }
    })
    return promesaListo
  }

  function esperarListo() {
    return iniciar()
  }

  // Comprueba qué rol puede entrar en cada ruta.
  function puede(requiere) {
    if (!requiere) return true
    if (requiere === 'admin') return esAdmin.value
    if (requiere === 'mant') return puedeVerMantEquipos.value
    if (requiere === 'equipos') return puedeVerEquiposAsignados.value
    return false
  }

  function abrirLogin() {
    errorLogin.value = ''
    avisoReset.value = ''
    loginAbierto.value = true
  }

  function cerrarLogin() {
    loginAbierto.value = false
  }

  async function iniciarSesion(emailEscrito, password) {
    errorLogin.value = ''
    avisoReset.value = ''
    try {
      await signInWithEmailAndPassword(auth, emailEscrito.trim().toLowerCase(), password)
      cerrarLogin()
      return true
    } catch {
      errorLogin.value = 'No se pudo iniciar sesión. Verifica el correo y la contraseña.'
      return false
    }
  }

  async function restablecerContrasena(emailEscrito) {
    errorLogin.value = ''
    avisoReset.value = ''
    if (!emailEscrito) {
      errorLogin.value = 'Escribe primero el correo electrónico.'
      return
    }
    try {
      await sendPasswordResetEmail(auth, emailEscrito.trim().toLowerCase())
      avisoReset.value = 'Enlace enviado. Revisa el correo y la carpeta de spam.'
    } catch {
      errorLogin.value = 'No se pudo enviar el enlace. Verifica que el usuario exista.'
    }
  }

  async function cerrarSesion() {
    await signOut(auth)
  }

  // Vuelve a abrir la sesión de visitante si falló la primera conexión.
  async function reintentarSesion() {
    if (usuario.value) {
      errorSesion.value = ''
      return true
    }
    errorSesion.value = ''
    cargandoSesion.value = true
    try {
      await conLimite(signInAnonymously(auth))
      return true
    } catch (e) {
      console.error('No se pudo reintentar la sesion anonima', e)
      errorSesion.value =
        'No se pudo conectar con el servidor. Revisa la conexión e inténtalo de nuevo.'
      return false
    } finally {
      cargandoSesion.value = false
    }
  }

  // El botón de la barra cierra la sesión si hay una cuenta real; si solo hay
  // visita al muro, abre el acceso.
  function alPresionarBotonSesion() {
    if (esCuentaReal.value) {
      cerrarSesion()
      return
    }
    abrirLogin()
  }

  return {
    usuario,
    listo,
    cargandoSesion,
    errorSesion,
    loginAbierto,
    errorLogin,
    avisoReset,
    email,
    esAnonimo,
    esCuentaReal,
    esAdmin,
    esEditorEquipos,
    esVisitanteMant,
    puedeVerMantEquipos,
    puedeVerEquiposAsignados,
    puedeEditarEquipos,
    etiquetaUsuario,
    iniciar,
    esperarListo,
    reintentarSesion,
    puede,
    abrirLogin,
    cerrarLogin,
    iniciarSesion,
    restablecerContrasena,
    cerrarSesion,
    alPresionarBotonSesion,
  }
})
