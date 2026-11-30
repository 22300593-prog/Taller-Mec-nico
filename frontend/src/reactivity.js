import { onMounted, onScopeDispose, reactive, watch } from 'vue';

// Explicit dependencies keep API effects from subscribing to values they update.
export function observe(effect, dependencies) {
  let cleanup;
  const run = () => {
    if (typeof cleanup === 'function') cleanup();
    cleanup = effect();
  };
  onMounted(() => {
    run();
    if (dependencies().length) watch(dependencies, run);
  });
  onScopeDispose(() => { if (typeof cleanup === 'function') cleanup(); });
}

export function useRemote(api, route, revision = () => 0) {
  const state = reactive({ data: null, loading: false, error: '' });
  watch([route, revision], async ([url], _, onCleanup) => {
    let active = true;
    onCleanup(() => { active = false; });
    Object.assign(state, { data: null, loading: Boolean(url), error: '' });
    if (!url) return;
    try {
      const data = await api(url);
      if (active) Object.assign(state, { data, loading: false, error: '' });
    } catch (error) {
      if (active) Object.assign(state, { data: null, loading: false, error: error.message });
    }
  }, { immediate: true });
  return state;
}
