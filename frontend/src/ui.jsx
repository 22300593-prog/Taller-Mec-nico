import { defineComponent, h, provide, inject, ref, onMounted, onUnmounted, Fragment } from 'vue';

const box = (tag, classes) => defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) { return () => h(tag, { ...attrs, class: [classes, attrs.class] }, slots.default?.()); }
});
export const Row = box('div', 'row');
export const Col = defineComponent({ props: ['md', 'xs'], setup(p, { attrs, slots }) { return () => h('div', { ...attrs, class: [p.md && `col-md-${p.md}`, p.xs && `col-${p.xs}`, attrs.class] }, slots.default?.()); } });
export const Card = box('div', 'card');
Card.Body = box('div', 'card-body');
export const Badge = box('span', 'badge bg-primary');
export const Button = defineComponent({ inheritAttrs: false, props: ['variant', 'size', 'type'], setup(p, { attrs, slots }) { return () => h('button', { ...attrs, type: p.type || 'button', class: ['btn', `btn-${p.variant || 'primary'}`, p.size && `btn-${p.size}`, attrs.class] }, slots.default?.()); } });
export const Alert = defineComponent({ inheritAttrs: false, props: ['variant', 'dismissible', 'onClose'], setup(p, { attrs, slots }) { return () => h('div', { ...attrs, role: 'alert', class: ['alert', `alert-${p.variant || 'primary'}`, p.dismissible && 'alert-dismissible', attrs.class] }, [slots.default?.(), p.dismissible && h('button', { type: 'button', class: 'btn-close', 'aria-label': 'Cerrar aviso', onClick: p.onClose })]); } });
export const Spinner = defineComponent({ props: ['size'], setup(p) { return () => h('span', { class: ['spinner-border', p.size && 'spinner-border-sm'], role: 'status', 'aria-label': 'Cargando' }); } });
export const Table = defineComponent({ inheritAttrs: false, props: ['responsive', 'hover'], setup(p, { attrs, slots }) { return () => { const table = h('table', { ...attrs, class: ['table', p.hover && 'table-hover', attrs.class] }, slots.default?.()); return p.responsive ? h('div', { class: 'table-responsive' }, table) : table; }; } });
export const Nav = box('nav', 'nav');
Nav.Link = defineComponent({ inheritAttrs: false, props: ['active'], setup(p, { attrs, slots }) { return () => h('button', { ...attrs, type: 'button', class: ['nav-link', p.active && 'active', attrs.class] }, slots.default?.()); } });
export const Form = box('form', '');
Form.Group = defineComponent({ inheritAttrs: false, props: ['controlId'], setup(p, { attrs, slots }) { provide('controlId', () => p.controlId); return () => h('div', attrs, slots.default?.()); } });
Form.Label = defineComponent({ setup(_, { attrs, slots }) { const id = inject('controlId', () => undefined); return () => h('label', { ...attrs, for: id(), class: ['form-label', attrs.class] }, slots.default?.()); } });
function control(tag, classes) {
  return defineComponent({ inheritAttrs: false, props: ['size', 'onChange'], setup(p, { attrs, slots }) {
    const id = inject('controlId', () => undefined);
    return () => h(tag, { ...attrs, id: attrs.id || id(), class: [classes, p.size && `${classes}-${p.size}`, attrs.class], ...(tag === 'select' || attrs.type === 'file' ? { onChange: p.onChange } : { onInput: p.onChange }) }, slots.default?.());
  } });
}
Form.Control = control('input', 'form-control');
Form.Select = control('select', 'form-select');
Form.Check = defineComponent({
  inheritAttrs: false,
  props: ['id', 'label'],
  setup(props, { attrs }) {
    return () => h('div', { class: 'form-check' }, [
      h('input', { ...attrs, id: props.id, type: 'checkbox', class: ['form-check-input', attrs.class] }),
      h('label', { for: props.id, class: 'form-check-label' }, props.label)
    ]);
  }
});
Form.Text = box('small', 'form-text');
const modalClose = Symbol('modalClose');
export const Modal = defineComponent({ inheritAttrs: false, props: ['show', 'onHide', 'size', 'scrollable', 'centered', 'dialogClassName'], setup(p, { slots }) {
  provide(modalClose, () => p.onHide?.());
  const keydown = (e) => { if (p.show && e.key === 'Escape') p.onHide?.(); };
  let previousFocus;
  onMounted(() => { previousFocus = document.activeElement; document.addEventListener('keydown', keydown); });
  onUnmounted(() => { document.removeEventListener('keydown', keydown); previousFocus?.focus(); });
  return () => p.show ? <div class="modal d-block" role="dialog" aria-modal="true" tabindex="-1" style={{ background: '#0008' }} onClick={(e) => { if (e.target === e.currentTarget) p.onHide?.(); }}><div class={['modal-dialog', p.size && `modal-${p.size}`, p.scrollable && 'modal-dialog-scrollable', p.centered && 'modal-dialog-centered', p.dialogClassName]}><div class="modal-content">{slots.default?.()}</div></div></div> : null;
} });
Modal.Header = defineComponent({ props: ['closeButton'], setup(p, { slots }) { const close = inject(modalClose); return () => <div class="modal-header">{slots.default?.()}{p.closeButton && <button type="button" class="btn-close" aria-label="Cerrar" onClick={close} />}</div>; } });
Modal.Title = box('h2', 'modal-title fs-5');
Modal.Body = box('div', 'modal-body');
export const Tab = defineComponent({ props: ['eventKey', 'title'], setup(_, { slots }) { return () => slots.default?.(); } });
function flatten(nodes = []) { return nodes.flatMap(n => n.type === Fragment ? flatten(n.children) : [n]).filter(n => n.type === Tab); }
export const Tabs = defineComponent({ inheritAttrs: false, props: ['defaultActiveKey'], setup(p, { attrs, slots }) {
  const active = ref(p.defaultActiveKey);
  return () => { const tabs = flatten(slots.default?.()); const selected = tabs.find(n => n.props.eventKey === active.value) || tabs[0]; return <div><div {...attrs} class={['nav nav-tabs', attrs.class]} role="tablist">{tabs.map(n => <button type="button" role="tab" aria-selected={selected === n} class={['nav-link', selected === n && 'active']} onClick={() => { active.value = n.props.eventKey; }}>{n.props.title}</button>)}</div><div role="tabpanel">{selected}</div></div>; };
} });
