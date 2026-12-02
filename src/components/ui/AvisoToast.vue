<script setup>
defineProps({
  mensaje: { type: String, default: '' },
})
</script>

<template>
  <Teleport to="body">
    <Transition name="aviso-toast">
      <div v-if="mensaje" class="aviso-toast" role="status" aria-live="polite">
        <span class="aviso-toast-icon">✓</span>
        <span>{{ mensaje }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.aviso-toast {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 3000;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  max-width: min(360px, calc(100vw - 2rem));
  padding: 0.75rem 1rem;
  border: 1px solid #86efac;
  border-radius: 12px;
  background: #f0fdf4;
  color: #166534;
  font-size: 0.82rem;
  font-weight: 600;
  box-shadow: 0 10px 25px rgba(15, 23, 42, 0.16);
}
.aviso-toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.25rem;
  height: 1.25rem;
  flex: 0 0 auto;
  border-radius: 50%;
  background: #16a34a;
  color: #fff;
  font-size: 0.7rem;
}
.aviso-toast-enter-active,
.aviso-toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}
.aviso-toast-enter-from,
.aviso-toast-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
@media (max-width: 640px) {
  .aviso-toast {
    top: 0.75rem;
    right: 0.75rem;
    left: 0.75rem;
    max-width: none;
  }
}
</style>
