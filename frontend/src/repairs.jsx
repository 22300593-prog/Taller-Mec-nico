import { defineComponent, ref } from 'vue';
import { Alert, Button, Form, Spinner } from './ui.jsx';
import { useRemote } from './reactivity.js';

export const Repairs = defineComponent({
  name: 'Repairs',
  props: ['api', 'user', 'orders', 'showOrders'],
  setup(props) {
    const revision = ref(0);
    const before = ref(null);
    const search = ref('');
    const lookup = ref('');
    const vehicleId = ref('');
    const complaint = ref('');
    const notes = ref('');
    const findings = ref({});
    const busy = ref(false);
    const notice = ref(null);
    const options = useRemote(props.api, () => props.orders ? null : `/repairs/options?${new URLSearchParams({ search: lookup.value })}`);
    const list = useRemote(props.api, () => {
      const route = props.orders ? '/repairs/orders' : '/repairs/checklists';
      return before.value ? `${route}?before=${before.value}` : route;
    }, () => revision.value);

    const post = async (route, payload) => {
      if (busy.value) return false;
      busy.value = true;
      notice.value = null;
      try {
        const result = await props.api(route, { method: 'POST', body: JSON.stringify(payload) });
        notice.value = { variant: 'success', message: result.message };
        before.value = null;
        revision.value++;
        return true;
      } catch (error) {
        notice.value = { variant: 'danger', message: error.message };
        return false;
      } finally {
        busy.value = false;
      }
    };

    const save = async (event) => {
      event.preventDefault();
      if (await post('/repairs/checklists', { vehicleId: vehicleId.value, complaint: complaint.value, notes: notes.value, findings: findings.value })) {
        vehicleId.value = '';
        complaint.value = '';
        notes.value = '';
        findings.value = {};
      }
    };

    return () => (
      <section class="customers-module">
        <div class="section-head">
          <h2>{props.orders ? 'Órdenes de reparación' : 'Checklists de recepción'}</h2>
          {props.orders && props.user.permissions.includes('checklists.fill') &&
            <Button variant="outline-secondary" onClick={() => props.showOrders(false)}>Ir a Checklists</Button>}
        </div>
        {notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}
        {options.error && <Alert variant="danger">{options.error}</Alert>}
        {!props.orders && <>
          <Form class="d-flex gap-2 mb-3" onSubmit={event => {
            event.preventDefault();
            vehicleId.value = '';
            lookup.value = search.value.trim();
          }}>
            <Form.Control aria-label="Buscar vehículo" placeholder="Placa, VIN o cliente" value={search.value} onChange={event => { search.value = event.target.value; }} />
            <Button type="submit" variant="outline-secondary">Buscar</Button>
          </Form>
          <Form class="d-grid gap-3 mb-4" onSubmit={save}>
            <fieldset class="d-grid gap-3" disabled={busy.value || options.loading || !options.data}>
              <label>Vehículo
                <Form.Select required value={vehicleId.value} onChange={event => { vehicleId.value = event.target.value; }}>
                  <option value="">{options.data?.vehicles.length ? 'Selecciona un vehículo' : 'Sin vehículos disponibles'}</option>
                  {options.data?.vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.plate} · {vehicle.customer} · {vehicle.workshop}</option>)}
                </Form.Select>
              </label>
              <label>Motivo de ingreso
                <Form.Control required maxlength="500" value={complaint.value} onChange={event => { complaint.value = event.target.value; }} />
              </label>
              <div class="row g-3">
                {options.data?.inspectionItems.map(item => <label class="col-md-4" key={item}>{item}
                  <Form.Select required value={findings.value[item] || ''} onChange={event => { findings.value[item] = event.target.value; }}>
                    <option value="">Selecciona un resultado</option>
                    {options.data.outcomes.map(outcome => <option key={outcome}>{outcome}</option>)}
                  </Form.Select>
                </label>)}
              </div>
              <label>Observaciones
                <textarea class="form-control" maxlength="1000" value={notes.value} onInput={event => { notes.value = event.target.value; }} />
              </label>
              <Button class="btn-gold justify-self-start" type="submit">Guardar checklist</Button>
            </fieldset>
          </Form>
          <h3 class="h5">Pendientes de generar orden</h3>
        </>}
        {list.error && <Alert variant="danger">{list.error}</Alert>}
        {list.loading && <Spinner />}
        {list.data?.items.length === 0 && <p>{props.orders ? 'Aún no hay órdenes generadas.' : 'No hay checklists pendientes.'}</p>}
        {list.data?.items.map(item => (
          <article class="border rounded p-3 mb-2" key={item.id}>
            <h4 class="h6">#{item.id} · {item.plate} · {item.customer}</h4>
            <p class="mb-2">{item.workshop} · {item.complaint}</p>
            <details class="mb-2">
              <summary>Ver revisión</summary>
              <ul>{item.findings.map(({ item: label, outcome }) => <li key={label}>{label} · {outcome}</li>)}</ul>
              {item.notes && <p>{item.notes}</p>}
            </details>
            {!props.orders && props.user.permissions.includes('orders.edit') &&
              <Button variant="outline-secondary" disabled={busy.value} onClick={() => post(`/repairs/checklists/${item.id}/order`, {})}>Generar orden</Button>}
          </article>
        ))}
        <div class="d-flex gap-2">
          {before.value && <Button variant="outline-secondary" onClick={() => { before.value = null; }}>Volver al inicio</Button>}
          {list.data?.next && <Button variant="outline-secondary" onClick={() => { before.value = list.data.next; }}>Siguiente</Button>}
        </div>
      </section>
    );
  }
});
