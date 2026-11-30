import { defineComponent, ref, computed, useId } from 'vue';
import { useRemote } from './reactivity.js';
import { Alert, Button, Card, Col, Form, Modal, Row, Spinner, Table, Tab, Tabs } from "./ui.jsx";
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const PLATE = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{5,8}$/;
const blankPage = {
  items: [],
  pagination: {
    page: 1,
    pages: 0,
    total: 0
  }
};
export const vehicleAccess = (user, permission = 'vehicles.view') => ['SYSTEM_ADMIN', 'RECEPTIONIST'].includes(user.roleCode) && user.permissions.includes(permission);

// Ignora respuestas obsoletas al cambiar filtros o selecciones dependientes.
const Input = defineComponent({
  name: "Input",
  inheritAttrs: false,
  props: ["label", "value", "onChange", "children"],
  setup(componentProps, { attrs, slots }) {
    const id = useId();
    return () => {
      return <Col md={6}><Form.Group controlId={id}><Form.Label>{componentProps.label}</Form.Label>
    {slots.default?.() ? <Form.Select value={componentProps.value} onChange={e => componentProps.onChange(e.target.value)} {...attrs}>{slots.default?.()}</Form.Select> : <Form.Control value={componentProps.value ?? ''} onChange={e => componentProps.onChange(e.target.value)} {...attrs} />}
  </Form.Group></Col>;
    };
  }
});
const Pager = defineComponent({
  name: "Pager",
  inheritAttrs: false,
  props: ["pagination", "onChange", "disabled"],
  setup(componentProps) {
    return () => {
      return <div class="customer-actions"><Button variant="outline-secondary" disabled={componentProps.disabled || componentProps.pagination.page <= 1} onClick={() => componentProps.onChange(componentProps.pagination.page - 1)}>Anterior</Button>
    <span class="align-self-center">Página {componentProps.pagination.page} de {componentProps.pagination.pages || 1} · {componentProps.pagination.total} registros</span>
    <Button variant="outline-secondary" disabled={componentProps.disabled || componentProps.pagination.page >= componentProps.pagination.pages} onClick={() => componentProps.onChange(componentProps.pagination.page + 1)}>Siguiente</Button></div>;
    };
  }
});
/** Cadena Marca → Modelo → Año → Versión, siempre obtenida del backend. */
const CatalogFields = defineComponent({
  name: "CatalogFields",
  inheritAttrs: false,
  props: ["api", "value", "onChange", "revision"],
  setup(componentProps) {
    const brands = useRemote(componentProps.api, () => '/vehicles/catalog/brands', () => componentProps.revision === undefined ? 0 : componentProps.revision);
    const models = useRemote(componentProps.api, () => componentProps.value.brandId ? `/vehicles/catalog/models?brandId=${componentProps.value.brandId}` : null, () => componentProps.revision === undefined ? 0 : componentProps.revision);
    const years = useRemote(componentProps.api, () => componentProps.value.modelId ? `/vehicles/catalog/years?modelId=${componentProps.value.modelId}` : null, () => componentProps.revision === undefined ? 0 : componentProps.revision);
    const versions = useRemote(componentProps.api, () => componentProps.value.yearId ? `/vehicles/catalog/versions?yearId=${componentProps.value.yearId}` : null, () => componentProps.revision === undefined ? 0 : componentProps.revision);
    const error = computed(() => [brands, models, years, versions].find(item => item.error)?.error);
    return () => {
      return <>{error.value && <Col xs={12}><Alert variant="danger">{error.value}</Alert></Col>}
    <Input label="Marca" value={componentProps.value.brandId} required disabled={brands.loading} onChange={brandId => componentProps.onChange({
          brandId,
          modelId: '',
          yearId: '',
          versionId: ''
        })}>
      <option value="">Selecciona una marca</option>{(brands.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Input>
    <Input label="Modelo" value={componentProps.value.modelId} required disabled={!componentProps.value.brandId || models.loading} onChange={modelId => componentProps.onChange({
          modelId,
          yearId: '',
          versionId: ''
        })}>
      <option value="">Selecciona un modelo</option>{(models.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Input>
    <Input label="Año" value={componentProps.value.yearId} required disabled={!componentProps.value.modelId || years.loading} onChange={yearId => componentProps.onChange({
          yearId,
          versionId: ''
        })}>
      <option value="">Selecciona un año</option>{(years.data || []).map(item => <option key={item.id} value={item.id}>{item.year}</option>)}
    </Input>
    <Input label="Versión" value={componentProps.value.versionId} required disabled={!componentProps.value.yearId || versions.loading} onChange={versionId => componentProps.onChange({
          versionId
        })}>
      <option value="">Selecciona una versión</option>{(versions.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Input>
    {componentProps.value.modelId && years.data?.length === 0 && <Col xs={12}><Alert variant="warning">Este modelo aún no tiene años y versiones registrados en el catálogo.</Alert></Col>}
    {componentProps.value.yearId && versions.data?.length === 0 && <Col xs={12}><Alert variant="warning">No hay versiones registradas para este año.</Alert></Col>}
  </>;
    };
  }
});
const VehicleForm = defineComponent({
  name: "VehicleForm",
  inheritAttrs: false,
  props: ["api", "customer", "workshops", "onDone"],
  setup(componentProps) {
    const form = ref({
        vin: '',
        plate: '',
        brandId: '',
        modelId: '',
        yearId: '',
        versionId: '',
        color: '',
        mileage: '',
        workshopId: componentProps.workshops.length === 1 ? String(componentProps.workshops[0].id) : ''
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const error = ref(''),
      setError = next => {
        error.value = typeof next === 'function' ? next(error.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const change = values => setForm(current => ({
      ...current,
      ...values
    }));
    const submit = async event => {
      event.preventDefault();
      if (busy.value) return;
      setError('');
      const vin = form.value.vin.trim().toUpperCase();
      const plate = form.value.plate.trim().toUpperCase().replace(/[ -]/g, '');
      if (!VIN.test(vin)) return setError('El VIN debe tener 17 caracteres; no admite I, O ni Q.');
      if (!PLATE.test(plate)) return setError('La placa debe contener de 5 a 8 letras y números.');
      if (!form.value.color.trim()) return setError('El color es obligatorio.');
      if (!form.value.versionId || !form.value.workshopId) return setError('Selecciona una versión y un taller disponible.');
      if (form.value.mileage !== '' && (!/^\d+$/.test(form.value.mileage) || !Number.isSafeInteger(Number(form.value.mileage)))) return setError('El kilometraje debe ser un entero no negativo.');
      setBusy(true);
      try {
        const result = await componentProps.api('/vehicles', {
          method: 'POST',
          body: JSON.stringify({
            ...form.value,
            vin,
            plate,
            customerId: componentProps.customer.id
          })
        });
        componentProps.onDone(result.message);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <Form onSubmit={submit} class="customer-form">
    {error.value && <Alert variant="danger">{error.value}</Alert>}
    {!componentProps.workshops.length && <Alert variant="warning">El cliente necesita un taller ACTIVO autorizado antes de registrar un vehículo.</Alert>}
    <fieldset disabled={busy.value}><Row class="g-3">
      <Input label="VIN / Número de serie" value={form.value.vin} onChange={vin => change({
              vin: vin.toUpperCase()
            })} required minLength={17} maxLength={17} pattern="[A-HJ-NPR-Z0-9]{17}" />
      <Input label="Placa" value={form.value.plate} onChange={plate => change({
              plate: plate.toUpperCase()
            })} required maxLength={12} />
      <CatalogFields api={componentProps.api} value={form.value} onChange={change} />
      <Input label="Color" value={form.value.color} onChange={color => change({
              color
            })} required maxLength={60} />
      <Input label="Kilometraje (opcional)" value={form.value.mileage} onChange={mileage => change({
              mileage
            })} type="number" min={0} step={1} />
      <Input label="Taller asociado" value={form.value.workshopId} onChange={workshopId => change({
              workshopId
            })} required>
        <option value="">Selecciona un taller</option>{componentProps.workshops.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Input>
      <Input label="Estatus inicial" value="ACTIVO" readOnly onChange={() => {}} />
    </Row></fieldset><div class="customer-actions"><Button class="btn-gold" type="submit" disabled={busy.value || !componentProps.workshops.length}>
      {busy.value ? <Spinner size="sm" /> : <><i aria-hidden="true" class="bi bi-car-front me-2" />Registrar y asociar</>}</Button></div>
  </Form>;
    };
  }
});
const ExistingVehicles = defineComponent({
  name: "ExistingVehicles",
  inheritAttrs: false,
  props: ["api", "customer", "onDone"],
  setup(componentProps) {
    const page = ref(1),
      setPage = next => {
        page.value = typeof next === 'function' ? next(page.value) : next;
      };
    const search = ref(''),
      setSearch = next => {
        search.value = typeof next === 'function' ? next(search.value) : next;
      };
    const query = ref(''),
      setQuery = next => {
        query.value = typeof next === 'function' ? next(query.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const error = ref(''),
      setError = next => {
        error.value = typeof next === 'function' ? next(error.value) : next;
      };
    const remote = useRemote(componentProps.api, () => `/vehicles?${new URLSearchParams({
      eligibleCustomerId: componentProps.customer.id,
      page: page.value,
      limit: 10,
      search: query.value
    })}`);
    const data = computed(() => remote.data || blankPage);
    const associate = async id => {
      if (busy.value) return;
      setBusy(true);
      setError('');
      try {
        const result = await componentProps.api(`/vehicles/${id}/customers`, {
          method: 'POST',
          body: JSON.stringify({
            customerId: componentProps.customer.id
          })
        });
        componentProps.onDone(result.message);
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <><p>Solo se muestran vehículos sin cliente asociado y de un taller autorizado para este cliente.</p><Form class="d-flex gap-2 mb-3" onSubmit={e => {
          e.preventDefault();
          setPage(1);
          setQuery(search.value);
        }}>
    <Form.Control aria-label="Buscar vehículo existente" placeholder="Placa, VIN, marca o modelo" value={search.value} onChange={e => setSearch(e.target.value)} />
    <Button variant="outline-secondary" type="submit" title="Buscar vehículo"><i aria-hidden="true" class="bi bi-search" /></Button></Form>
    {(error.value || remote.error) && <Alert variant="danger">{error.value || remote.error}</Alert>}
    {remote.loading ? <Spinner size="sm" /> : <Table responsive hover><thead><tr><th>PLACA / VIN</th><th>VEHÍCULO</th><th>TALLER</th><th>ACCIÓN</th></tr></thead><tbody>
      {data.value.items.map(item => <tr key={item.id}><td>{item.plate}<small class="d-block">{item.vin}</small></td><td>{item.brand} {item.model} · {item.year}<small class="d-block">{item.version}</small></td><td>{item.workshop}</td>
        <td><Button size="sm" class="btn-gold" disabled={busy.value} onClick={() => associate(item.id)}><i aria-hidden="true" class="bi bi-link-45deg me-1" />Asociar</Button></td></tr>)}
      {!data.value.items.length && <tr><td colSpan={4}>No hay vehículos sin cliente asociado disponibles para este cliente.</td></tr>}
    </tbody></Table>}<Pager pagination={data.value.pagination} onChange={setPage} disabled={busy.value || remote.loading} /></>;
    };
  }
});
export const VehicleAssociation = defineComponent({
  name: "VehicleAssociation",
  inheritAttrs: false,
  props: ["api", "customerId", "user", "onClose", "onDone"],
  setup(componentProps) {
    const context = useRemote(componentProps.api, () => `/vehicles/customers/${componentProps.customerId}`);
    return () => {
      return <Modal show onHide={componentProps.onClose} size="xl" scrollable centered dialogClassName="vehicle-dialog"><Modal.Header closeButton><Modal.Title>Asociar vehículo</Modal.Title></Modal.Header><Modal.Body>
    {context.loading && <Spinner size="sm" />}{context.error && <Alert variant="danger">{context.error}</Alert>}
    {context.data && <><div class="form-section"><h5>{context.data.customer.fullName}</h5>
      <p class="mb-0">{context.data.customer.personalEmail} · {context.data.customer.personalPhone} · ACTIVO</p></div>
      <Tabs defaultActiveKey={vehicleAccess(componentProps.user, 'vehicles.register') ? 'new' : 'existing'} class="mb-3">
        {vehicleAccess(componentProps.user, 'vehicles.register') && <Tab eventKey="new" title="Registrar nuevo"><VehicleForm api={componentProps.api} {...context.data} onDone={componentProps.onDone} /></Tab>}
        {vehicleAccess(componentProps.user, 'vehicles.associate') && <Tab eventKey="existing" title="Vehículo existente"><ExistingVehicles api={componentProps.api} customer={context.data.customer} onDone={componentProps.onDone} /></Tab>}
      </Tabs></>}
  </Modal.Body></Modal>;
    };
  }
});
const CustomerPicker = defineComponent({
  name: "CustomerPicker",
  inheritAttrs: false,
  props: ["api", "onSelect", "onClose"],
  setup(componentProps) {
    const page = ref(1),
      setPage = next => {
        page.value = typeof next === 'function' ? next(page.value) : next;
      };
    const search = ref(''),
      setSearch = next => {
        search.value = typeof next === 'function' ? next(search.value) : next;
      };
    const query = ref(''),
      setQuery = next => {
        query.value = typeof next === 'function' ? next(query.value) : next;
      };
    const remote = useRemote(componentProps.api, () => `/customers?${new URLSearchParams({
      page: page.value,
      limit: 10,
      status: 'ACTIVE',
      search: query.value
    })}`);
    const data = computed(() => remote.data || blankPage);
    return () => {
      return <Modal show onHide={componentProps.onClose} size="lg" centered dialogClassName="vehicle-dialog"><Modal.Header closeButton><Modal.Title>Seleccionar cliente ACTIVO</Modal.Title></Modal.Header><Modal.Body>
    <Form class="d-flex gap-2 mb-3" onSubmit={e => {
            e.preventDefault();
            setQuery(search.value);
            setPage(1);
          }}><Form.Control aria-label="Buscar cliente" placeholder="Nombre, CURP o RFC" value={search.value} onChange={e => setSearch(e.target.value)} /><Button type="submit" variant="outline-secondary" title="Buscar cliente"><i aria-hidden="true" class="bi bi-search" /></Button></Form>
    {remote.error && <Alert variant="danger">{remote.error}</Alert>}{remote.loading ? <Spinner size="sm" /> : <Table responsive hover><thead><tr><th>CLIENTE</th><th>TALLER</th><th>ACCIÓN</th></tr></thead><tbody>
      {data.value.items.map(item => <tr key={item.id}><td>{item.fullName}<small class="d-block">{item.personalEmail}</small></td><td>{item.workshops || 'Sin asignar'}</td><td><Button size="sm" class="btn-gold" onClick={() => componentProps.onSelect(item.id)}>Seleccionar</Button></td></tr>)}
      {!data.value.items.length && <tr><td colSpan={3}>Sin clientes ACTIVO para esta búsqueda.</td></tr>}
    </tbody></Table>}<Pager pagination={data.value.pagination} onChange={setPage} disabled={remote.loading} /></Modal.Body></Modal>;
    };
  }
});
const VehicleEdit = defineComponent({
  name: 'VehicleEdit',
  props: ['api', 'user', 'vehicle', 'workshops', 'onClose', 'onDone'],
  setup(props) {
    const vehicle = props.vehicle;
    const form = ref({ plate: vehicle.plate, color: vehicle.color, mileage: vehicle.mileage ?? '', workshopId: String(vehicle.workshopId), brandId: String(vehicle.brandId), modelId: String(vehicle.modelId), yearId: String(vehicle.yearId), versionId: String(vehicle.versionId), firstNames: vehicle.customerFirstNames || '', firstLastName: vehicle.customerFirstLastName || '', secondLastName: vehicle.customerSecondLastName || '' });
    const error = ref(''); const busy = ref(false); const saved = ref(null);
    const canEditCustomer = Boolean(vehicle.customerId && props.user.permissions.includes('customers.update'));
    const change = values => { form.value = { ...form.value, ...values }; };
    const submit = async event => {
      event.preventDefault(); if (busy.value) return;
      error.value = '';
      const plate = form.value.plate.trim().toUpperCase().replace(/[ -]/g, '');
      if (!PLATE.test(plate)) { error.value = 'La placa debe contener de 5 a 8 letras y números.'; return; }
      if (form.value.mileage !== '' && (!/^\d+$/.test(String(form.value.mileage)) || !Number.isSafeInteger(Number(form.value.mileage)))) { error.value = 'El kilometraje debe ser un entero no negativo.'; return; }
      const body = { plate, color: form.value.color, mileage: form.value.mileage, versionId: form.value.versionId, workshopId: form.value.workshopId };
      if (canEditCustomer && (form.value.firstNames !== vehicle.customerFirstNames || form.value.firstLastName !== vehicle.customerFirstLastName || form.value.secondLastName !== vehicle.customerSecondLastName)) body.customerName = { firstNames: form.value.firstNames, firstLastName: form.value.firstLastName, secondLastName: form.value.secondLastName };
      busy.value = true;
      try { const result = await props.api(`/vehicles/${vehicle.id}`, { method: 'PATCH', body: JSON.stringify(body) }); saved.value = result.vehicle; props.onDone(); }
      catch (requestError) { error.value = requestError.message; }
      finally { busy.value = false; }
    };
    return () => <Modal show onHide={busy.value ? () => {} : props.onClose} size="xl" scrollable centered dialogClassName="vehicle-dialog"><Modal.Header closeButton><Modal.Title>Ficha de actualización del vehículo</Modal.Title></Modal.Header><Modal.Body>
      {saved.value ? <><Alert variant="success">Vehículo actualizado y registrado en auditoría.</Alert><dl><dt>VIN</dt><dd>{saved.value.vin}</dd><dt>Placa</dt><dd>{saved.value.plate}</dd><dt>Cliente</dt><dd>{saved.value.customers || 'Sin cliente en tu alcance'}</dd><dt>Vehículo</dt><dd>{saved.value.brand} {saved.value.model} {saved.value.year} {saved.value.version}</dd><dt>Color</dt><dd>{saved.value.color}</dd><dt>Kilometraje</dt><dd>{saved.value.mileage === null ? 'Sin capturar' : Number(saved.value.mileage).toLocaleString('es-MX')}</dd><dt>Taller</dt><dd>{saved.value.workshop}</dd></dl><Button onClick={props.onClose}>Cerrar</Button></> : <Form class="customer-form" onSubmit={submit}>
        {error.value && <Alert variant="danger">{error.value}</Alert>}
        <fieldset disabled={busy.value}><Row class="g-3">
          <Input label="VIN / Número de serie" value={vehicle.vin} readOnly onChange={() => {}} />
          <Input label="Placa" value={form.value.plate} onChange={plate => change({ plate })} required maxLength={12} />
          <Input label="Taller" value={form.value.workshopId} onChange={workshopId => change({ workshopId })} required><option value={vehicle.workshopId}>{vehicle.workshop}</option>{(props.workshops || []).filter(item => Number(item.id) !== Number(vehicle.workshopId)).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Input>
          <Col xs={12}><small>El taller seleccionado debe estar activo y asociado al propietario.</small></Col>
          {canEditCustomer ? <>
            <Col xs={12}><p>El nombre se actualizará en el expediente del cliente y en sus demás vehículos.</p></Col>
            <Input label="Nombre del cliente" value={form.value.firstNames} onChange={firstNames => change({ firstNames })} required maxLength={120} />
            <Input label="Primer apellido del cliente" value={form.value.firstLastName} onChange={firstLastName => change({ firstLastName })} required maxLength={80} />
            <Input label="Segundo apellido del cliente" value={form.value.secondLastName} onChange={secondLastName => change({ secondLastName })} required maxLength={80} />
          </> : <Input label="Cliente" value={vehicle.customers || 'Sin cliente en tu alcance'} readOnly onChange={() => {}} />}
          <CatalogFields api={props.api} value={form.value} onChange={change} />
          <Input label="Color" value={form.value.color} onChange={color => change({ color })} required maxLength={60} />
          <Input label="Kilometraje (opcional)" value={form.value.mileage} onChange={mileage => change({ mileage })} type="number" min={0} step={1} />
        </Row></fieldset><div class="customer-actions"><Button type="button" variant="outline-secondary" disabled={busy.value} onClick={props.onClose}>Cancelar</Button><Button type="submit" class="btn-gold" disabled={busy.value}>{busy.value ? 'Guardando...' : 'Guardar cambios'}</Button></div>
      </Form>}
    </Modal.Body></Modal>;
  }
});

export const VehicleAdministration = defineComponent({
  name: "VehicleAdministration",
  inheritAttrs: false,
  props: ["api", "user", "showCatalog"],
  setup(componentProps) {
    const filters = ref({
        search: '',
        statusId: '',
        workshopId: '',
        brandId: '',
        orderBy: 'plate',
        sort: 'asc'
      }),
      setFilters = next => {
        filters.value = typeof next === 'function' ? next(filters.value) : next;
      };
    const search = ref(''),
      setSearch = next => {
        search.value = typeof next === 'function' ? next(search.value) : next;
      };
    const page = ref(1),
      setPage = next => {
        page.value = typeof next === 'function' ? next(page.value) : next;
      };
    const revision = ref(0),
      setRevision = next => {
        revision.value = typeof next === 'function' ? next(revision.value) : next;
      };
    const picker = ref(false),
      setPicker = next => {
        picker.value = typeof next === 'function' ? next(picker.value) : next;
      };
    const customerId = ref(null),
      setCustomerId = next => {
        customerId.value = typeof next === 'function' ? next(customerId.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const editing = ref(null);
    const pendingSuspension = ref(null);
    const statuses = useRemote(componentProps.api, () => '/vehicles/catalog/statuses', () => revision.value);
    const brands = useRemote(componentProps.api, () => '/vehicles/catalog/brands');
    const workshops = useRemote(componentProps.api, () => '/workshops/options');
    const query = computed(() => {
      const params = new URLSearchParams({ page: page.value, limit: 10 });
      Object.entries(filters.value).forEach(([key, value]) => value && params.set(key, value));
      return params;
    });
    const remote = useRemote(componentProps.api, () => `/vehicles?${query.value}`, () => revision.value);
    const data = computed(() => remote.data || blankPage);
    const change = (key, value) => {
      setPage(1);
      setFilters(current => ({
        ...current,
        [key]: value
      }));
    };
    const status = async (item, statusId) => {
      if (busy.value) return;
      setBusy(true);
      try {
        const result = await componentProps.api(`/vehicles/${item.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({
            statusId
          })
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
        setRevision(n => n + 1);
        pendingSuspension.value = null;
      } catch (error) {
        pendingSuspension.value = null;
        setNotice({
          variant: 'danger',
          message: error.message
        });
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <section class="customers-module vehicles-module vehicle-list"><div class="section-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>Vehículos</h2></div>
    {componentProps.showCatalog && <Button variant="outline-secondary" onClick={componentProps.showCatalog}>Explorar catálogo de vehículos</Button>}
    {(vehicleAccess(componentProps.user, 'vehicles.register') || vehicleAccess(componentProps.user, 'vehicles.associate')) && <Button class="btn-gold" onClick={() => setPicker(true)}><i aria-hidden="true" class="bi bi-car-front me-2" />Registrar o asociar vehículo</Button>}</div>
    {notice.value && <Alert variant={notice.value.variant} dismissible onClose={() => setNotice(null)}>{notice.value.message}</Alert>}
    {[remote, statuses, brands, workshops].find(item => item.error)?.error && <Alert variant="danger">{[remote, statuses, brands, workshops].find(item => item.error).error}</Alert>}
    <Form onSubmit={e => {
          e.preventDefault();
          change('search', search.value);
        }}><Row class="g-2 mb-3">
      <Col md={4}><Form.Control aria-label="Buscar vehículos" placeholder="Cliente, placa, VIN, marca o modelo" value={search.value} onChange={e => setSearch(e.target.value)} /></Col>
      <Col md={3}><Form.Select aria-label="Filtro por taller" value={filters.value.workshopId} onChange={e => change('workshopId', e.target.value)}><option value="">Todos los talleres</option>{(workshops.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Col>
      <Col md={3}><Form.Select aria-label="Filtro por estatus" value={filters.value.statusId} onChange={e => change('statusId', e.target.value)}><option value="">Todos los estatus</option>{(statuses.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Col>
      <Col md={2}><Button variant="outline-secondary" type="submit" class="w-100"><i aria-hidden="true" class="bi bi-search me-2" />Buscar</Button></Col>
      <Col md={4}><Form.Select aria-label="Filtro por marca" value={filters.value.brandId} onChange={e => change('brandId', e.target.value)}><option value="">Todas las marcas</option>{(brands.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Col>
      <Col md={4}><Form.Select aria-label="Ordenar vehículos por" value={filters.value.orderBy} onChange={e => change('orderBy', e.target.value)}><option value="plate">Placa</option><option value="vin">VIN</option><option value="brand">Marca</option><option value="year">Año</option><option value="createdAt">Fecha de registro</option></Form.Select></Col>
      <Col md={4}><Form.Select aria-label="Dirección del ordenamiento" value={filters.value.sort} onChange={e => change('sort', e.target.value)}><option value="asc">Ascendente</option><option value="desc">Descendente</option></Form.Select></Col>
    </Row></Form>
    {remote.loading ? <Spinner size="sm" /> : <Card class="table-card"><Table responsive hover><thead><tr>
      {['CLIENTE', 'PLACA', 'VIN', 'MARCA', 'MODELO', 'AÑO', 'VERSIÓN', 'COLOR', 'KILOMETRAJE', 'ESTATUS', 'TALLER', 'ACCIÓN'].map(label => <th key={label}>{label}</th>)}
    </tr></thead><tbody>{data.value.items.map(item => <tr key={item.id}>
      <td>{item.customers || 'Sin cliente en tu alcance'}</td><td>{item.plate}</td><td>{item.vin}</td><td>{item.brand}</td><td>{item.model}</td><td>{item.year}</td><td>{item.version}</td><td>{item.color}</td><td>{item.mileage === null ? 'Sin capturar' : item.mileage.toLocaleString('es-MX')}</td>
      <td>{componentProps.user.roleCode === 'SYSTEM_ADMIN' && componentProps.user.permissions.includes('vehicles.status.manage') ? <Form.Select size="sm" aria-label={`Estatus de ${item.plate}`} value={item.statusId} disabled={busy.value} onChange={e => {
        const selected = (statuses.data || []).find(s => Number(s.id) === Number(e.target.value));
        e.target.value = String(item.statusId);
        if (!selected || Number(selected.id) === Number(item.statusId)) return;
        if (selected.code === 'SUSPENDED') pendingSuspension.value = { item, statusId: selected.id };
        else status(item, selected.id);
      }}>
        {(statuses.data || []).filter(s => s.enabled || s.id === item.statusId).map(s => <option key={s.id} value={s.id} disabled={!s.enabled}>{s.name}</option>)}
      </Form.Select> : item.statusName}</td><td>{item.workshop}</td><td>{vehicleAccess(componentProps.user, 'vehicles.register') && <Button variant="outline-secondary" size="sm" onClick={() => { editing.value = item; }} aria-label={`Editar vehículo ${item.plate}`}>Editar</Button>}
        {componentProps.user.roleCode === 'SYSTEM_ADMIN' && componentProps.user.permissions.includes('vehicles.status.manage') && item.status === 'ACTIVE' && (statuses.data || []).some(s => s.code === 'SUSPENDED' && s.enabled) && <Button variant="outline-danger" size="sm" class="ms-1" disabled={busy.value} aria-label={`Desactivar vehículo ${item.plate}`} onClick={() => { pendingSuspension.value = { item, statusId: statuses.data.find(s => s.code === 'SUSPENDED').id }; }}>Desactivar</Button>}
      </td></tr>)}
      {!data.value.items.length && <tr><td colSpan={12} class="text-center py-4">Sin vehículos para los filtros seleccionados.</td></tr>}
    </tbody></Table></Card>}<Pager pagination={data.value.pagination} onChange={setPage} disabled={remote.loading} />
    {editing.value && <VehicleEdit api={componentProps.api} user={componentProps.user} vehicle={editing.value} workshops={workshops.data || []} onClose={() => { editing.value = null; }} onDone={() => setRevision(n => n + 1)} />}
    {pendingSuspension.value && <Modal show onHide={() => { if (!busy.value) pendingSuspension.value = null; }} centered><Modal.Header closeButton><Modal.Title>Confirmar desactivación</Modal.Title></Modal.Header><Modal.Body>
      <p>¿Estás seguro de desactivar el vehículo con placa <strong>{pendingSuspension.value.item.plate}</strong>?</p>
      <p>El vehículo quedará suspendido y su historial se conservará.</p>
      <div class="customer-actions"><Button variant="outline-secondary" disabled={busy.value} onClick={() => { pendingSuspension.value = null; }}>Cancelar</Button><Button variant="danger" disabled={busy.value} onClick={() => status(pendingSuspension.value.item, pendingSuspension.value.statusId)}>{busy.value ? 'Desactivando...' : 'Sí, desactivar'}</Button></div>
    </Modal.Body></Modal>}
    {picker.value && <CustomerPicker api={componentProps.api} onClose={() => setPicker(false)} onSelect={id => {
          setPicker(false);
          setCustomerId(id);
        }} />}
    {customerId.value && <VehicleAssociation api={componentProps.api} user={componentProps.user} customerId={customerId.value} onClose={() => setCustomerId(null)} onDone={message => {
          setCustomerId(null);
          setNotice({
            variant: 'success',
            message
          });
          setRevision(n => n + 1);
        }} />}
  </section>;
    };
  }
});
const StatusCatalog = defineComponent({
  name: "StatusCatalog",
  inheritAttrs: false,
  props: ["api", "onNotice"],
  setup(componentProps) {
    const revision = ref(0),
      setRevision = next => {
        revision.value = typeof next === 'function' ? next(revision.value) : next;
      };
    const form = ref({
        code: '',
        name: '',
        enabled: true
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const remote = useRemote(componentProps.api, () => '/vehicles/catalog/statuses', () => revision.value);
    const submit = async e => {
      e.preventDefault();
      setBusy(true);
      try {
        const result = await componentProps.api(`/vehicles/catalog/statuses${form.value.id ? `/${form.value.id}` : ''}`, {
          method: form.value.id ? 'PUT' : 'POST',
          body: JSON.stringify(form.value)
        });
        componentProps.onNotice({
          variant: 'success',
          message: result.message
        });
        setForm({
          code: '',
          name: '',
          enabled: true
        });
        setRevision(n => n + 1);
      } catch (error) {
        componentProps.onNotice({
          variant: 'danger',
          message: error.message
        });
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <>{remote.error && <Alert variant="danger">{remote.error}</Alert>}<Form class="customer-form" onSubmit={submit}><Row class="g-3">
    <Input label="Código del estatus" value={form.value.code} onChange={code => setForm({
              ...form.value,
              code: code.toUpperCase()
            })} maxLength={40} required readOnly={form.value.code === 'ACTIVE' && Boolean(form.value.id)} />
    <Input label="Nombre del estatus" value={form.value.name} onChange={name => setForm({
              ...form.value,
              name
            })} maxLength={80} required readOnly={form.value.code === 'ACTIVE' && Boolean(form.value.id)} />
    <Col xs={12}><Form.Check id="vehicle-status-enabled" label="Disponible" checked={Boolean(form.value.enabled)} disabled={form.value.code === 'ACTIVE' && Boolean(form.value.id)} onChange={e => setForm({
                ...form.value,
                enabled: e.target.checked
              })} /></Col>
  </Row><div class="customer-actions"><Button type="submit" class="btn-gold" disabled={busy.value}>Guardar estatus</Button>{form.value.id && <Button variant="outline-secondary" onClick={() => setForm({
              code: '',
              name: '',
              enabled: true
            })}>Cancelar edición</Button>}</div></Form>
    <Table responsive hover><thead><tr><th>CÓDIGO</th><th>NOMBRE</th><th>DISPONIBLE</th><th>ACCIÓN</th></tr></thead><tbody>{(remote.data || []).map(item => <tr key={item.id}><td>{item.code}</td><td>{item.name}</td><td>{item.enabled ? 'Sí' : 'No'}</td><td><Button size="sm" variant="outline-secondary" title={`Editar estatus ${item.name}`} onClick={() => setForm({
                  ...item,
                  enabled: Boolean(item.enabled)
                })}><i aria-hidden="true" class="bi bi-pencil-square" /></Button></td></tr>)}</tbody></Table></>;
    };
  }
});
export const VehicleCatalogAdministration = defineComponent({
  name: "VehicleCatalogAdministration",
  inheritAttrs: false,
  props: ["api", "user"],
  setup(componentProps) {
    const form = ref({
        brand: '',
        model: '',
        year: '',
        version: ''
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const browse = ref({
        brandId: '',
        modelId: '',
        yearId: '',
        versionId: ''
      }),
      setBrowse = next => {
        browse.value = typeof next === 'function' ? next(browse.value) : next;
      };
    const revision = ref(0),
      setRevision = next => {
        revision.value = typeof next === 'function' ? next(revision.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const canCatalog = computed(() => componentProps.user.permissions.includes('vehicles.catalog.manage'));
    const canStatus = computed(() => componentProps.user.permissions.includes('vehicles.status.manage'));
    const external = ref({ year: '', make: '', model: '', version: '' });
    const publicCatalogApi = route => componentProps.api(`/vehicles/catalog/external/${route}`);
    const externalYears = useRemote(publicCatalogApi, () => canCatalog.value ? 'years' : null);
    const externalMakes = useRemote(publicCatalogApi, () => external.value.year ? `makes?${new URLSearchParams({ year: external.value.year })}` : null);
    const externalModels = useRemote(publicCatalogApi, () => external.value.make ? `models?${new URLSearchParams({ year: external.value.year, make: external.value.make })}` : null);
    const externalVersions = useRemote(publicCatalogApi, () => external.value.model ? `submodels?${new URLSearchParams({ year: external.value.year, make: external.value.make, model: external.value.model })}` : null);
    const externalError = computed(() => [externalYears, externalMakes, externalModels, externalVersions].find(item => item.error)?.error);
    const selectExternal = (field, value) => {
      const next = { ...external.value, [field]: value };
      const fields = ['year', 'make', 'model', 'version'];
      fields.slice(fields.indexOf(field) + 1).forEach(key => { next[key] = ''; });
      external.value = next;
      if (field === 'version' && value) {
        const brand = externalMakes.data?.find(item => String(item.id) === next.make)?.name;
        const model = externalModels.data?.find(item => String(item.id) === next.model)?.name;
        const version = externalVersions.data?.find(item => String(item.id) === value)?.name;
        if (brand && model && version) setForm({ brand, model, year: next.year, version });
      }
    };
    const submit = async e => {
      e.preventDefault();
      setBusy(true);
      try {
        const result = await componentProps.api('/vehicles/catalog', {
          method: 'POST',
          body: JSON.stringify(form.value)
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
        setForm({
          ...form.value,
          version: ''
        });
        setRevision(n => n + 1);
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <section class="customers-module vehicles-module"><div class="section-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>Catálogo de vehículos</h2></div></div>
    {notice.value && <Alert variant={notice.value.variant} dismissible onClose={() => setNotice(null)}>{notice.value.message}</Alert>}
    <Tabs defaultActiveKey={canCatalog.value ? 'catalog' : 'statuses'} class="mb-3">
      {canCatalog.value && <Tab eventKey="catalog" title="Marcas, modelos y versiones"><div class="form-section"><h5>Buscar en catálogo gratuito</h5>
        <p>Fuente: Wenmar Open, basada en datos de Estados Unidos; pueden faltar vehículos o versiones de México. Selecciona una versión para completar el formulario y guárdala en el catálogo del taller.</p>
        {externalError.value && <Alert variant="warning">{externalError.value}</Alert>}
        <Row class="g-3">
          <Input label="Año externo" value={external.value.year} disabled={externalYears.loading} onChange={value => selectExternal('year', value)}><option value="">Selecciona un año</option>{(externalYears.data || []).filter(year => year <= new Date().getFullYear() + 1).map(year => <option key={year} value={year}>{year}</option>)}</Input>
          <Input label="Marca externa" value={external.value.make} disabled={!external.value.year || externalMakes.loading} onChange={value => selectExternal('make', value)}><option value="">Selecciona una marca</option>{(externalMakes.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Input>
          <Input label="Modelo externo" value={external.value.model} disabled={!external.value.make || externalModels.loading} onChange={value => selectExternal('model', value)}><option value="">Selecciona un modelo</option>{(externalModels.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Input>
          <Input label="Versión externa" value={external.value.version} disabled={!external.value.model || externalVersions.loading} onChange={value => selectExternal('version', value)}><option value="">Selecciona una versión</option>{(externalVersions.data || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Input>
          {external.value.model && !externalVersions.loading && externalVersions.data?.length === 0 && <Col xs={12}><Alert variant="warning">La fuente no ofrece versiones para esta selección; puedes registrarla manualmente.</Alert></Col>}
        </Row></div><Form class="customer-form" onSubmit={submit}><fieldset disabled={busy.value}><Row class="g-3">
        <Input label="Nombre de la marca" value={form.value.brand} onChange={brand => setForm({
                    ...form.value,
                    brand
                  })} required maxLength={80} />
        <Input label="Nombre del modelo" value={form.value.model} onChange={model => setForm({
                    ...form.value,
                    model
                  })} required maxLength={100} />
        <Input label="Año del modelo" value={form.value.year} onChange={year => setForm({
                    ...form.value,
                    year
                  })} type="number" min={1886} max={new Date().getFullYear() + 1} step={1} required />
        <Input label="Nombre de la versión" value={form.value.version} onChange={version => setForm({
                    ...form.value,
                    version
                  })} required maxLength={120} />
      </Row></fieldset><div class="customer-actions"><Button type="submit" class="btn-gold" disabled={busy.value}><i aria-hidden="true" class="bi bi-plus-lg me-2" />Guardar versión</Button></div></Form>
        <div class="form-section"><h5>Catálogo registrado</h5><Row class="g-3"><CatalogFields api={componentProps.api} value={browse.value} revision={revision.value} onChange={values => setBrowse({
                  ...browse.value,
                  ...values
                })} /></Row></div></Tab>}
      {canStatus.value && <Tab eventKey="statuses" title="Estatus"><StatusCatalog api={componentProps.api} onNotice={setNotice} /></Tab>}
    </Tabs></section>;
    };
  }
});
