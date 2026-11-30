import { defineComponent, ref, computed, useId, createApp } from 'vue';
import { Repairs } from './repairs.jsx';
import { observe } from './reactivity.js';
import { Alert, Badge, Button, Card, Col, Form, Nav, Row, Spinner, Table } from "./ui.jsx";
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './styles.css';
import { VehicleAdministration, VehicleAssociation, VehicleCatalogAdministration, vehicleAccess } from './vehicles.jsx';
const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const CURP = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const api = async (route, options = {}) => {
  const token = localStorage.getItem('taller_token');
  const headers = {
    ...(token ? {
      Authorization: `Bearer ${token}`
    } : {}),
    ...options.headers
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${API}${route}`, {
    ...options,
    headers
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'No fue posible completar la operación.');
  return data;
};
const ageFrom = birthDate => {
  if (!birthDate) return '';
  const birth = new Date(`${birthDate}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) age -= 1;
  return age >= 0 ? String(age) : '';
};
const passwordMessage = (password, confirmation) => {
  if (password.length < 12) return 'La contraseña debe tener al menos 12 caracteres.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) return 'La contraseña debe incluir mayúscula, minúscula y número.';
  if (password !== confirmation) return 'La confirmación de contraseña no coincide.';
  return '';
};
const Brand = defineComponent({
  name: "Brand",
  inheritAttrs: false,
  props: [],
  setup(componentProps) {
    return () => {
      return <div class="brand"><span class="brand-mark"><i aria-hidden="true" class="bi bi-wrench-adjustable-circle" /></span><span>TALLER <b>ORO</b><small>GESTIÓN MECÁNICA</small></span></div>;
    };
  }
});
const Field = defineComponent({
  name: "Field",
  inheritAttrs: false,
  props: ["label", "value", "onChange", "type", "optional"],
  setup(componentProps, { attrs, slots }) {
    return () => {
      return <Col md={6}><Form.Group><Form.Label>{componentProps.label}{componentProps.optional && <span class="optional-label">Opcional</span>}</Form.Label><Form.Control type={componentProps.type === undefined ? 'text' : componentProps.type} value={componentProps.value ?? ''} onChange={event => componentProps.onChange(event.target.value)} {...attrs} /></Form.Group></Col>;
    };
  }
});
const ClientSignUp = defineComponent({
  name: "ClientSignUp",
  inheritAttrs: false,
  props: ["onBack"],
  setup(componentProps) {
    const form = ref({
        firstNames: '',
        firstLastName: '',
        secondLastName: '',
        email: '',
        password: '',
        confirmPassword: ''
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const change = (key, value) => setForm(current => ({
      ...current,
      [key]: value
    }));
    const submit = async event => {
      event.preventDefault();
      const error = passwordMessage(form.value.password, form.value.confirmPassword);
      if (error) return setNotice({
        variant: 'danger',
        message: error
      });
      setBusy(true);
      setNotice(null);
      try {
        const result = await api('/auth/client-register', {
          method: 'POST',
          body: JSON.stringify(form.value)
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
      } catch (requestError) {
        setNotice({
          variant: 'danger',
          message: requestError.message
        });
      } finally {
        setBusy(false);
      }
    };
    return () => {
      return <main class="login-page"><div class="login-grid" style={{
          gridTemplateColumns: '1fr'
        }}><section class="login-panel"><Card class="auth-card"><Card.Body><h2>Registro de cliente</h2>{notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}<Form onSubmit={submit}><Row class="g-3"><Field label="Nombre o nombres" value={form.value.firstNames} onChange={v => change('firstNames', v)} required /><Field label="Primer apellido" value={form.value.firstLastName} onChange={v => change('firstLastName', v)} required /><Field label="Segundo apellido" value={form.value.secondLastName} onChange={v => change('secondLastName', v)} required /><Field label="Correo electrónico" type="email" value={form.value.email} onChange={v => change('email', v)} required /><Field label="Contraseña" type="password" value={form.value.password} onChange={v => change('password', v)} required minLength="12" autoComplete="new-password" /><Field label="Confirmar contraseña" type="password" value={form.value.confirmPassword} onChange={v => change('confirmPassword', v)} required minLength="12" autoComplete="new-password" /></Row><Button class="w-100 mt-4 btn-gold" type="submit" disabled={busy.value}>{busy.value ? <Spinner size="sm" /> : 'Crear cuenta'}</Button></Form><button type="button" class="link-gold mt-3" onClick={componentProps.onBack}>Volver a Ingresar</button><p class="secure-note"><i aria-hidden="true" class="bi bi-lock-fill" /> La contraseña se almacena de forma segura.</p></Card.Body></Card></section></div></main>;
    };
  }
});
const Login = defineComponent({
  name: "Login",
  inheritAttrs: false,
  props: ["onLogin"],
  setup(componentProps) {
    const email = ref(''),
      setEmail = next => {
        email.value = typeof next === 'function' ? next(email.value) : next;
      };
    const password = ref(''),
      setPassword = next => {
        password.value = typeof next === 'function' ? next(password.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const register = ref(false),
      setRegister = next => {
        register.value = typeof next === 'function' ? next(register.value) : next;
      };
    const submit = async event => {
      event.preventDefault();
      setBusy(true);
      setNotice(null);
      try {
        const data = await api('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: email.value,
            password: password.value
          })
        });
        localStorage.setItem('taller_token', data.token);
        componentProps.onLogin(data.user);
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
      if (register.value) return <ClientSignUp onBack={() => setRegister(false)} />;
      return <main class="login-page"><div class="login-grid" style={{
          gridTemplateColumns: '1fr'
        }}><section class="login-panel"><Card class="auth-card"><Card.Body><h2>Bienvenido</h2>{notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}<Form onSubmit={submit}><Form.Group class="mb-3"><Form.Label>Correo electrónico</Form.Label><Form.Control type="email" value={email.value} onChange={event => setEmail(event.target.value)} required /></Form.Group><Form.Group class="mb-2"><Form.Label>Contraseña</Form.Label><Form.Control type="password" value={password.value} onChange={event => setPassword(event.target.value)} required /></Form.Group><button type="button" class="link-gold" onClick={async () => {
                    try {
                      await api('/auth/password-reset/request', {
                        method: 'POST',
                        body: JSON.stringify({
                          email: email.value
                        })
                      });
                      setNotice({
                        variant: 'success',
                        message: 'Solicitud registrada. El Administrador debe autorizarla.'
                      });
                    } catch (error) {
                      setNotice({
                        variant: 'danger',
                        message: error.message
                      });
                    }
                  }}>¿Olvidaste tu contraseña?</button><Button class="w-100 mt-4 btn-gold" type="submit" disabled={busy.value}>{busy.value ? <Spinner size="sm" /> : 'Ingresar'}</Button></Form><button type="button" class="link-gold mt-3" onClick={() => setRegister(true)}>Registrarme como cliente</button><p class="secure-note"><i aria-hidden="true" class="bi bi-lock-fill" /> Sesión cifrada y protegida</p></Card.Body></Card></section></div></main>;
    };
  }
});
const PostalAddressFields = defineComponent({
  name: "PostalAddressFields",
  inheritAttrs: false,
  props: ["address", "onChange"],
  setup(componentProps) {
    const states = ref([]),
      setStates = next => {
        states.value = typeof next === 'function' ? next(states.value) : next;
      };
    const municipalities = ref([]),
      setMunicipalities = next => {
        municipalities.value = typeof next === 'function' ? next(municipalities.value) : next;
      };
    const colonies = ref([]),
      setColonies = next => {
        colonies.value = typeof next === 'function' ? next(colonies.value) : next;
      };
    const stateId = ref(''),
      setStateId = next => {
        stateId.value = typeof next === 'function' ? next(stateId.value) : next;
      };
    const municipalityId = ref(''),
      setMunicipalityId = next => {
        municipalityId.value = typeof next === 'function' ? next(municipalityId.value) : next;
      };
    const codes = ref([]),
      setCodes = next => {
        codes.value = typeof next === 'function' ? next(codes.value) : next;
      };
    const loading = ref(false),
      setLoading = next => {
        loading.value = typeof next === 'function' ? next(loading.value) : next;
      };
    const message = ref(''),
      setMessage = next => {
        message.value = typeof next === 'function' ? next(message.value) : next;
      };
    const municipalitiesFor = async id => {
      const rows = await api(`/postal/states/${id}/municipalities`);
      setMunicipalities(rows);
      return rows;
    };
    const coloniesFor = async (state, municipality) => {
      const rows = await api(`/postal/colonies?state=${encodeURIComponent(state)}&municipality=${encodeURIComponent(municipality)}`);
      setColonies(rows);
      return rows;
    };
    observe(() => {
      api('/postal/states').then(setStates).catch(error => setMessage(error.message));
    }, () => []);
    observe(() => {
      const selected = states.value.find(state => state.name === componentProps.address.state);
      if (selected && String(selected.id) !== stateId.value) {
        setStateId(String(selected.id));
        municipalitiesFor(selected.id).catch(error => setMessage(error.message));
      }
    }, () => [states.value, componentProps.address.state]);
    observe(() => {
      const selected = municipalities.value.find(item => item.name === componentProps.address.municipality);
      if (selected && String(selected.id) !== municipalityId.value) {
        setMunicipalityId(String(selected.id));
        coloniesFor(componentProps.address.state, selected.name).catch(error => setMessage(error.message));
      }
    }, () => [municipalities.value, componentProps.address.municipality]);
    const selectState = async event => {
      const selected = states.value.find(item => String(item.id) === event.target.value);
      setStateId(event.target.value);
      setMunicipalityId('');
      setMunicipalities([]);
      setColonies([]);
      setCodes([]);
      componentProps.onChange({
        state: selected?.name || '',
        municipality: '',
        neighborhood: '',
        locality: '',
        postalCode: ''
      });
      if (selected) {
        setLoading(true);
        try {
          await municipalitiesFor(selected.id);
        } catch (error) {
          setMessage(error.message);
        } finally {
          setLoading(false);
        }
      }
    };
    const selectMunicipality = async event => {
      const selected = municipalities.value.find(item => String(item.id) === event.target.value);
      setMunicipalityId(event.target.value);
      setColonies([]);
      setCodes([]);
      componentProps.onChange({
        municipality: selected?.name || '',
        neighborhood: '',
        locality: '',
        postalCode: ''
      });
      if (selected) {
        setLoading(true);
        try {
          await coloniesFor(componentProps.address.state, selected.name);
        } catch (error) {
          setMessage(error.message);
        } finally {
          setLoading(false);
        }
      }
    };
    const selectColony = event => {
      const selected = colonies.value.find(item => item.name === event.target.value);
      const postalCodes = selected?.postalCodes || [];
      setCodes(postalCodes);
      componentProps.onChange({
        neighborhood: selected?.name || '',
        locality: selected?.localities?.[0] || componentProps.address.municipality,
        postalCode: postalCodes.length === 1 ? postalCodes[0] : ''
      });
    };
    const typePostalCode = async value => {
      const postalCode = value.replace(/\D/g, '').slice(0, 5);
      componentProps.onChange({
        postalCode
      });
      setCodes([]);
      if (postalCode.length !== 5) return;
      setLoading(true);
      try {
        const result = await api(`/postal/codes/${postalCode}`);
        const selectedState = states.value.find(item => item.name === result.state);
        const nextMunicipalities = selectedState ? await municipalitiesFor(selectedState.id) : [];
        const selectedMunicipality = nextMunicipalities.find(item => item.name === result.municipality);
        setStateId(selectedState ? String(selectedState.id) : '');
        setMunicipalityId(selectedMunicipality ? String(selectedMunicipality.id) : '');
        setColonies(result.colonies || []);
        componentProps.onChange({
          postalCode,
          state: result.state || '',
          municipality: result.municipality || '',
          locality: result.locality || result.municipality || '',
          neighborhood: ''
        });
        if (!result.state) setMessage('No se encontraron datos SEPOMEX para ese código postal.');
      } catch (error) {
        setMessage(error.message);
      } finally {
        setLoading(false);
      }
    };
    return () => {
      return <><Col md={6}><Form.Group><Form.Label>Estado</Form.Label><Form.Select value={stateId.value} onChange={selectState} required disabled={loading.value}><option value="">Selecciona un estado</option>{states.value.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Form.Group></Col><Col md={6}><Form.Group><Form.Label>Municipio</Form.Label><Form.Select value={municipalityId.value} onChange={selectMunicipality} required disabled={!stateId.value || loading.value}><option value="">Selecciona un municipio</option>{municipalities.value.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Form.Group></Col><Col md={6}><Form.Group><Form.Label>Colonia</Form.Label><Form.Select value={componentProps.address.neighborhood || ''} onChange={selectColony} required disabled={!municipalityId.value || loading.value}><option value="">Selecciona una colonia</option>{colonies.value.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</Form.Select></Form.Group></Col><Col md={6}><Form.Group><Form.Label>Código postal</Form.Label><Form.Control value={componentProps.address.postalCode || ''} onChange={event => typePostalCode(event.target.value)} required inputMode="numeric" pattern="[0-9]{5}" maxLength="5" disabled={loading.value} /><Form.Text>{loading.value ? 'Consultando SEPOMEX...' : 'Escribe 5 dígitos o selecciona la dirección.'}</Form.Text>{codes.value.length > 1 && <Form.Select class="mt-2" value={componentProps.address.postalCode || ''} onChange={event => componentProps.onChange({
              postalCode: event.target.value
            })} required><option value="">Selecciona un código postal</option>{codes.value.map(code => <option key={code} value={code}>{code}</option>)}</Form.Select>}{message.value && <Form.Text class="text-danger d-block">{message.value}</Form.Text>}</Form.Group></Col></>;
    };
  }
});
const customerBlank = {
  firstNames: '',
  firstLastName: '',
  secondLastName: '',
  curp: '',
  rfc: '',
  birthDate: '',
  age: '',
  personalEmail: '',
  personalPhone: '',
  workPhone: '',
  street: '',
  neighborhood: '',
  municipality: '',
  state: '',
  locality: '',
  postalCode: '',
  additionalContactName: '',
  additionalContactEmail: '',
  additionalContactPhone: ''
};
const CustomerForm = defineComponent({
  name: "CustomerForm",
  inheritAttrs: false,
  props: ["initial", "profile", "workshops", "requireWorkshop", "onDone"],
  setup(componentProps) {
    const form = ref({
        ...customerBlank,
        ...(componentProps.initial === undefined ? customerBlank : componentProps.initial),
        birthDate: (componentProps.initial === undefined ? customerBlank : componentProps.initial).birthDate?.slice(0, 10) || '',
        age: (componentProps.initial === undefined ? customerBlank : componentProps.initial).birthDate ? ageFrom((componentProps.initial === undefined ? customerBlank : componentProps.initial).birthDate.slice(0, 10)) : (componentProps.initial === undefined ? customerBlank : componentProps.initial).age || ''
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const photo = ref(null),
      setPhoto = next => {
        photo.value = typeof next === 'function' ? next(photo.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const isNew = computed(() => !(componentProps.initial === undefined ? customerBlank : componentProps.initial).id);
    const change = (key, value) => setForm(current => ({
      ...current,
      [key]: value,
      ...(key === 'birthDate' ? {
        age: ageFrom(value)
      } : {})
    }));
    const submit = async event => {
      event.preventDefault();
      if (isNew.value && (componentProps.requireWorkshop === undefined ? false : componentProps.requireWorkshop) && !form.value.workshopId) return setNotice({
        variant: 'danger',
        message: 'Selecciona un taller autorizado.'
      });
      if (!CURP.test(form.value.curp.toUpperCase())) return setNotice({
        variant: 'danger',
        message: 'La CURP no tiene formato mexicano válido.'
      });
      if (!RFC.test(form.value.rfc.toUpperCase())) return setNotice({
        variant: 'danger',
        message: 'El RFC no tiene formato mexicano válido.'
      });
      if (isNew.value && !photo.value) return setNotice({
        variant: 'danger',
        message: 'Selecciona la fotografía del cliente.'
      });
      setBusy(true);
      setNotice(null);
      try {
        const body = new FormData();
        Object.entries(form.value).forEach(([key, value]) => body.append(key, value));
        if (photo.value) body.append('photo', photo.value);
        const route = (componentProps.profile === undefined ? false : componentProps.profile) ? '/customers/me' : isNew.value ? '/customers' : `/customers/${(componentProps.initial === undefined ? customerBlank : componentProps.initial).id}`;
        const result = await api(route, {
          method: isNew.value ? 'POST' : 'PUT',
          body
        });
        componentProps.onDone(result.message);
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
      return <Form class="customer-form" onSubmit={submit}>{notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}<div class="form-section">{isNew.value && !(componentProps.profile === undefined ? false : componentProps.profile) && (componentProps.workshops === undefined ? [] : componentProps.workshops).length > 0 && <Form.Group class="mb-3" controlId="customer-initial-workshop"><Form.Label>Taller inicial</Form.Label><Form.Select value={form.value.workshopId || ''} required={componentProps.requireWorkshop === undefined ? false : componentProps.requireWorkshop} onChange={event => change('workshopId', event.target.value)}><option value="">Selecciona un taller</option>{(componentProps.workshops === undefined ? [] : componentProps.workshops).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Form.Group>}{isNew.value && (componentProps.requireWorkshop === undefined ? false : componentProps.requireWorkshop) && !(componentProps.workshops === undefined ? [] : componentProps.workshops).length && <Alert variant="warning">No tienes talleres ACTIVO asignados. Solicita la asignación al Administrador.</Alert>}<p class="eyebrow">DATOS DEL CLIENTE</p><Row class="g-3"><Field label="Nombre o nombres" value={form.value.firstNames} onChange={v => change('firstNames', v)} required /><Field label="Primer apellido" value={form.value.firstLastName} onChange={v => change('firstLastName', v)} required /><Field label="Segundo apellido" value={form.value.secondLastName} onChange={v => change('secondLastName', v)} required /><Field label="CURP" value={form.value.curp} onChange={v => change('curp', v.toUpperCase())} required maxLength="18" /><Field label="RFC" value={form.value.rfc} onChange={v => change('rfc', v.toUpperCase())} required maxLength="13" /><Field label="Fecha de nacimiento" type="date" value={form.value.birthDate} onChange={v => change('birthDate', v)} required /><Field label="Edad" type="number" value={form.value.age} onChange={() => {}} readOnly required /><Field label="Email" type="email" value={form.value.personalEmail} onChange={v => change('personalEmail', v)} required /><Field label="Teléfono personal" value={form.value.personalPhone} onChange={v => change('personalPhone', v)} required /><Field label="Teléfono de trabajo" value={form.value.workPhone} onChange={v => change('workPhone', v)} optional /><Field label="Contacto adicional" value={form.value.additionalContactName} onChange={v => change('additionalContactName', v)} required /><Field label="Email contacto adicional" type="email" value={form.value.additionalContactEmail} onChange={v => change('additionalContactEmail', v)} required /><Field label="Teléfono contacto adicional" value={form.value.additionalContactPhone} onChange={v => change('additionalContactPhone', v)} required /><Col md={6}><Form.Group><Form.Label>Fotografía</Form.Label><Form.Control type="file" accept="image/jpeg,image/png,image/webp" required={isNew.value} onChange={event => setPhoto(event.target.files[0] || null)} /><Form.Text>JPG, PNG o WEBP, máximo 15 MB.</Form.Text></Form.Group></Col></Row></div><div class="form-section"><p class="eyebrow">DIRECCIÓN</p><Row class="g-3"><Field label="Calle" value={form.value.street} onChange={v => change('street', v)} required /><PostalAddressFields address={form.value} onChange={values => setForm(current => ({
              ...current,
              ...values
            }))} /><Field label="Localidad" value={form.value.locality} onChange={() => {}} readOnly required /></Row></div><div class="customer-actions"><Button class="btn-gold" type="submit" disabled={busy.value}>{busy.value ? <Spinner size="sm" /> : 'Guardar datos'}</Button></div></Form>;
    };
  }
});
const CustomerProfile = defineComponent({
  name: "CustomerProfile",
  inheritAttrs: false,
  props: [],
  setup(componentProps) {
    const customer = ref(undefined),
      setCustomer = next => {
        customer.value = typeof next === 'function' ? next(customer.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const load = () => api('/customers/me').then(({
      customer: item
    }) => setCustomer(item)).catch(error => setNotice({
      variant: 'danger',
      message: error.message
    }));
    observe(load, () => []);
    return () => {
      if (customer.value === undefined) return <Spinner size="sm" />;
      return <section class="customers-module"><div class="section-head"><div><p class="eyebrow">CUENTA</p><h2>Mi perfil</h2></div></div>{notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}<CustomerForm initial={customer.value || customerBlank} profile onDone={message => {
          setNotice({
            variant: 'success',
            message
          });
          load();
        }} /></section>;
    };
  }
});
const CustomerAdministration = defineComponent({
  name: "CustomerAdministration",
  inheritAttrs: false,
  props: ["user"],
  setup(componentProps) {
    const canManage = computed(() => componentProps.user.roleCode === 'SYSTEM_ADMIN');
    const canEdit = computed(() => ['SYSTEM_ADMIN', 'RECEPTIONIST'].includes(componentProps.user.roleCode) && componentProps.user.permissions.includes('customers.update'));
    const canAssign = computed(() => ['SYSTEM_ADMIN', 'RECEPTIONIST'].includes(componentProps.user.roleCode) && componentProps.user.permissions.includes('customers.workshop.associate'));
    const canAssociate = computed(() => vehicleAccess(componentProps.user, 'vehicles.associate') || vehicleAccess(componentProps.user, 'vehicles.register'));
    const data = ref({
        items: [],
        pagination: {
          page: 1,
          pages: 1
        }
      }),
      setData = next => {
        data.value = typeof next === 'function' ? next(data.value) : next;
      };
    const filters = ref({
        search: '',
        status: '',
        workshopId: '',
        sort: 'asc'
      }),
      setFilters = next => {
        filters.value = typeof next === 'function' ? next(filters.value) : next;
      };
    const workshops = ref([]),
      setWorkshops = next => {
        workshops.value = typeof next === 'function' ? next(workshops.value) : next;
      };
    const mode = ref('list'),
      setMode = next => {
        mode.value = typeof next === 'function' ? next(mode.value) : next;
      };
    const selected = ref(null),
      setSelected = next => {
        selected.value = typeof next === 'function' ? next(selected.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const vehicleCustomer = ref(null),
      setVehicleCustomer = next => {
        vehicleCustomer.value = typeof next === 'function' ? next(vehicleCustomer.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const load = async (page = 1) => {
      try {
        const query = new URLSearchParams({
          page,
          limit: '10',
          sort: filters.value.sort
        });
        ['search', 'status', 'workshopId'].forEach(key => {
          if (filters.value[key]) query.set(key, filters.value[key]);
        });
        setData(await api(`/customers?${query}`));
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      }
    };
    observe(() => {
      load();
      api('/workshops/options').then(setWorkshops).catch(error => setNotice({
        variant: 'danger',
        message: error.message
      }));
    }, () => [filters.value.status, filters.value.sort, filters.value.workshopId]);
    const status = async customer => {
      setBusy(true);
      try {
        const result = await api(`/customers/${customer.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: customer.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
          })
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
        await load(data.value.pagination.page);
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      } finally {
        setBusy(false);
      }
    };
    const assign = async (customer, workshopId) => {
      setBusy(true);
      try {
        const result = await api(`/customers/${customer.id}/workshop`, {
          method: 'PUT',
          body: JSON.stringify({
            workshopId
          })
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
        await load(data.value.pagination.page);
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      } finally {
        setBusy(false);
      }
    };
    const edit = async customer => {
      setBusy(true);
      try {
        const result = await api(`/customers/${customer.id}`);
        setSelected(result.customer);
        setMode('edit');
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
      if (mode.value !== 'list') return <section class="customers-module"><div class="section-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>{mode.value === 'create' ? 'Registrar cliente' : 'Editar cliente'}</h2></div>
    <Button variant="outline-secondary" onClick={() => {
            setMode('list');
            load();
          }}>Volver al listado</Button></div>
    <CustomerForm initial={selected.value || customerBlank} workshops={componentProps.user.roleCode === 'SECRETARY' ? [] : workshops.value} requireWorkshop={componentProps.user.roleCode === 'RECEPTIONIST'} onDone={message => {
          setNotice({
            variant: 'success',
            message
          });
          setMode('list');
          load();
        }} /></section>;
      return <section class="customers-module"><div class="section-head customers-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>Clientes</h2></div>
    <Button class="btn-gold" onClick={() => {
            setSelected(null);
            setMode('create');
          }}><i aria-hidden="true" class="bi bi-person-plus me-2" />Registrar cliente</Button></div>
    {notice.value && <Alert variant={notice.value.variant} dismissible onClose={() => setNotice(null)}>{notice.value.message}</Alert>}
    <Row class="g-2 mb-3"><Col md={3}><Form.Control placeholder="Buscar por nombre, CURP o RFC" value={filters.value.search} onChange={e => setFilters({
              ...filters.value,
              search: e.target.value
            })} onKeyDown={e => e.key === 'Enter' && load()} /></Col>
      <Col md={2}><Form.Select value={filters.value.status} onChange={e => setFilters({
              ...filters.value,
              status: e.target.value
            })}><option value="">Todos los estatus</option><option value="ACTIVE">Activos</option><option value="SUSPENDED">Suspendidos</option></Form.Select></Col>
      <Col md={2}><Form.Select value={filters.value.workshopId} onChange={e => setFilters({
              ...filters.value,
              workshopId: e.target.value
            })}><option value="">Todos los talleres</option>{workshops.value.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select></Col>
      <Col md={2}><Form.Select value={filters.value.sort} onChange={e => setFilters({
              ...filters.value,
              sort: e.target.value
            })}><option value="asc">Nombre A-Z</option><option value="desc">Nombre Z-A</option></Form.Select></Col>
      <Col md={2}><Button variant="outline-secondary" class="w-100" onClick={() => load()}>Buscar</Button></Col></Row>
    <Card class="table-card"><Table responsive hover><thead><tr><th>CLIENTE</th><th>CURP / RFC</th><th>TALLER</th><th>ESTATUS</th>{(canManage.value || canEdit.value || canAssociate.value) && <th>ACCIONES</th>}</tr></thead><tbody>
      {data.value.items.length ? data.value.items.map(customer => <tr key={customer.id}><td><b>{customer.fullName}</b><small class="d-block">{customer.personalEmail}</small></td><td>{customer.curp}<small class="d-block">{customer.rfc}</small></td>
        <td>{canAssign.value ? <Form.Select size="sm" aria-label={`Taller de ${customer.fullName}`} disabled={busy.value} value={customer.workshopIds?.split(',')[0] || ''} onChange={e => e.target.value && assign(customer, e.target.value)}><option value="">Sin asignar</option>{workshops.value.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Form.Select> : customer.workshops || 'Sin asignar'}</td>
        <td>{customer.status === 'ACTIVE' ? 'ACTIVO' : 'SUSPENDIDO'}</td>
        {(canManage.value || canEdit.value || canAssociate.value) && <td><div class="d-flex flex-wrap gap-2">
          {canEdit.value && <Button size="sm" variant="outline-secondary" disabled={busy.value} title="Editar cliente" onClick={() => edit(customer)}><i aria-hidden="true" class="bi bi-pencil-square" /></Button>}
          {canManage.value && <Button size="sm" disabled={busy.value} variant={customer.status === 'ACTIVE' ? 'outline-danger' : 'outline-success'} onClick={() => status(customer)}>{customer.status === 'ACTIVE' ? 'Suspender cliente' : 'Activar cliente'}</Button>}
          {canAssociate.value && customer.status === 'ACTIVE' && <Button size="sm" variant="outline-secondary" onClick={() => setVehicleCustomer(customer.id)}><i aria-hidden="true" class="bi bi-car-front me-2" />ASOCIAR VEHÍCULO</Button>}
        </div></td>}</tr>) : <tr><td colSpan={5} class="text-center py-4">Sin clientes para los filtros seleccionados.</td></tr>}
    </tbody></Table></Card><div class="customer-actions"><Button variant="outline-secondary" disabled={data.value.pagination.page <= 1} onClick={() => load(data.value.pagination.page - 1)}>Anterior</Button><span class="align-self-center">Página {data.value.pagination.page} de {data.value.pagination.pages || 1}</span><Button variant="outline-secondary" disabled={data.value.pagination.page >= data.value.pagination.pages} onClick={() => load(data.value.pagination.page + 1)}>Siguiente</Button></div>
    {vehicleCustomer.value && <VehicleAssociation api={api} user={componentProps.user} customerId={vehicleCustomer.value} onClose={() => setVehicleCustomer(null)} onDone={message => {
          setVehicleCustomer(null);
          setNotice({
            variant: 'success',
            message
          });
        }} />}
  </section>;
    };
  }
});
const workshopBlank = {
  name: '',
  legalName: '',
  rfc: '',
  phone: '',
  contactEmail: '',
  street: '',
  neighborhood: '',
  municipality: '',
  state: '',
  locality: '',
  postalCode: '',
  status: 'ACTIVE'
};
const WorkshopForm = defineComponent({
  name: "WorkshopForm",
  inheritAttrs: false,
  props: ["initial", "onDone"],
  setup(componentProps) {
    const form = ref({
        ...workshopBlank,
        ...(componentProps.initial === undefined ? workshopBlank : componentProps.initial)
      }),
      setForm = next => {
        form.value = typeof next === 'function' ? next(form.value) : next;
      };
    const photo = ref(null),
      setPhoto = next => {
        photo.value = typeof next === 'function' ? next(photo.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const busy = ref(false),
      setBusy = next => {
        busy.value = typeof next === 'function' ? next(busy.value) : next;
      };
    const change = (key, value) => setForm(current => ({
      ...current,
      [key]: value
    }));
    const submit = async event => {
      event.preventDefault();
      if (!RFC.test(form.value.rfc.toUpperCase())) return setNotice({
        variant: 'danger',
        message: 'El RFC no tiene formato mexicano válido.'
      });
      setBusy(true);
      try {
        const body = new FormData();
        Object.entries(form.value).forEach(([key, value]) => body.append(key, value));
        if (photo.value) body.append('photo', photo.value);
        const result = await api((componentProps.initial === undefined ? workshopBlank : componentProps.initial).id ? `/workshops/${(componentProps.initial === undefined ? workshopBlank : componentProps.initial).id}` : '/workshops', {
          method: (componentProps.initial === undefined ? workshopBlank : componentProps.initial).id ? 'PUT' : 'POST',
          body
        });
        componentProps.onDone(result.message);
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
      return <Form class="customer-form" onSubmit={submit}>{notice.value && <Alert variant={notice.value.variant}>{notice.value.message}</Alert>}<div class="form-section"><p class="eyebrow">DATOS DEL TALLER</p><Row class="g-3"><Field label="Nombre del taller" value={form.value.name} onChange={v => change('name', v)} required /><Field label="Razón social" value={form.value.legalName} onChange={v => change('legalName', v)} required /><Field label="RFC" value={form.value.rfc} onChange={v => change('rfc', v.toUpperCase())} required maxLength="13" /><Field label="Teléfono" value={form.value.phone} onChange={v => change('phone', v)} required /><Field label="Email de contacto" type="email" value={form.value.contactEmail} onChange={v => change('contactEmail', v)} required /><Col md={6}><Form.Group><Form.Label>Foto del taller</Form.Label><Form.Control type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setPhoto(event.target.files[0] || null)} /><Form.Text>JPG, PNG o WEBP. Límite configurable de 15 GB.</Form.Text></Form.Group></Col></Row></div><div class="form-section"><p class="eyebrow">DIRECCIÓN</p><Row class="g-3"><Field label="Calle" value={form.value.street} onChange={v => change('street', v)} required /><PostalAddressFields address={form.value} onChange={values => setForm(current => ({
              ...current,
              ...values
            }))} /><Field label="Localidad" value={form.value.locality} onChange={() => {}} readOnly required /></Row></div><div class="customer-actions"><Button class="btn-gold" type="submit" disabled={busy.value}>{busy.value ? <Spinner size="sm" /> : 'Guardar taller'}</Button></div></Form>;
    };
  }
});
const WorkshopAdministration = defineComponent({
  name: "WorkshopAdministration",
  inheritAttrs: false,
  props: [],
  setup(componentProps) {
    const data = ref({
        items: [],
        pagination: {
          page: 1,
          pages: 1
        }
      }),
      setData = next => {
        data.value = typeof next === 'function' ? next(data.value) : next;
      };
    const filters = ref({
        search: '',
        status: ''
      }),
      setFilters = next => {
        filters.value = typeof next === 'function' ? next(filters.value) : next;
      };
    const mode = ref('list'),
      setMode = next => {
        mode.value = typeof next === 'function' ? next(mode.value) : next;
      };
    const selected = ref(null),
      setSelected = next => {
        selected.value = typeof next === 'function' ? next(selected.value) : next;
      };
    const notice = ref(null),
      setNotice = next => {
        notice.value = typeof next === 'function' ? next(notice.value) : next;
      };
    const load = async (page = 1) => {
      try {
        const query = new URLSearchParams({
          page,
          limit: '10'
        });
        if (filters.value.search) query.set('search', filters.value.search);
        if (filters.value.status) query.set('status', filters.value.status);
        setData(await api(`/workshops?${query}`));
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      }
    };
    observe(() => {
      load();
    }, () => [filters.value.status]);
    const status = async workshop => {
      const next = workshop.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
      try {
        const result = await api(`/workshops/${workshop.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: next
          })
        });
        setNotice({
          variant: 'success',
          message: result.message
        });
        load(data.value.pagination.page);
      } catch (error) {
        setNotice({
          variant: 'danger',
          message: error.message
        });
      }
    };
    return () => {
      if (mode.value !== 'list') return <section class="customers-module"><div class="section-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>{selected.value ? 'Editar taller' : 'Registrar taller'}</h2></div><Button variant="outline-secondary" onClick={() => {
            setMode('list');
            load();
          }}>Volver al listado</Button></div><WorkshopForm initial={selected.value || workshopBlank} onDone={message => {
          setNotice({
            variant: 'success',
            message
          });
          setMode('list');
          load();
        }} /></section>;
      return <section class="customers-module"><div class="section-head customers-head"><div><p class="eyebrow">ADMINISTRACIÓN</p><h2>Talleres</h2></div><Button class="btn-gold" onClick={() => {
            setSelected(null);
            setMode('create');
          }}>Registrar taller</Button></div>{notice.value && <Alert variant={notice.value.variant} dismissible onClose={() => setNotice(null)}>{notice.value.message}</Alert>}<Row class="g-2 mb-3"><Col md={5}><Form.Control placeholder="Buscar por nombre, RFC o razón social" value={filters.value.search} onChange={event => setFilters({
              ...filters.value,
              search: event.target.value
            })} onKeyDown={event => event.key === 'Enter' && load()} /></Col><Col md={3}><Form.Select value={filters.value.status} onChange={event => setFilters({
              ...filters.value,
              status: event.target.value
            })}><option value="">Todos los estatus</option><option value="ACTIVE">Activos</option><option value="SUSPENDED">Suspendidos</option></Form.Select></Col><Col md={2}><Button variant="outline-secondary" class="w-100" onClick={() => load()}>Buscar</Button></Col></Row><Card class="table-card"><Table responsive hover><thead><tr><th>TALLER</th><th>RFC / RAZÓN SOCIAL</th><th>UBICACIÓN</th><th>ESTATUS</th><th>ACCIONES</th></tr></thead><tbody>{data.value.items.length ? data.value.items.map(workshop => <tr key={workshop.id}><td><b>{workshop.name}</b><small class="d-block">{workshop.contactEmail}</small></td><td>{workshop.rfc}<small class="d-block">{workshop.legalName}</small></td><td>{workshop.municipality}, {workshop.state}<small class="d-block">C.P. {workshop.postalCode}</small></td><td>{workshop.status === 'ACTIVE' ? 'ACTIVO' : 'SUSPENDIDO'}</td><td class="d-flex gap-2"><Button size="sm" variant="outline-secondary" title="Editar taller" onClick={() => {
                    setSelected(workshop);
                    setMode('edit');
                  }}><i aria-hidden="true" class="bi bi-pencil-square" /></Button><Button size="sm" variant={workshop.status === 'ACTIVE' ? 'outline-danger' : 'outline-success'} onClick={() => status(workshop)}>{workshop.status === 'ACTIVE' ? 'Suspender' : 'Activar'}</Button></td></tr>) : <tr><td colSpan="5" class="text-center py-4">Sin talleres para los filtros seleccionados.</td></tr>}</tbody></Table></Card><div class="customer-actions"><Button variant="outline-secondary" disabled={data.value.pagination.page <= 1} onClick={() => load(data.value.pagination.page - 1)}>Anterior</Button><span class="align-self-center">Página {data.value.pagination.page} de {data.value.pagination.pages || 1}</span><Button variant="outline-secondary" disabled={data.value.pagination.page >= data.value.pagination.pages} onClick={() => load(data.value.pagination.page + 1)}>Siguiente</Button></div></section>;
    };
  }
});
const tiles = [['bi-clipboard-check', 'Órdenes activas', '12', '+3 hoy'], ['bi-car-front', 'Vehículos en taller', '08', '2 por entregar'], ['bi-box-seam', 'Solicitudes de refacciones', '04', '1 urgente']];
const Dashboard = defineComponent({
  name: "Dashboard",
  inheritAttrs: false,
  props: ["user", "logout"],
  setup(componentProps) {
    const section = ref('Inicio'),
      setSection = next => {
        section.value = typeof next === 'function' ? next(section.value) : next;
      };
    const admin = computed(() => componentProps.user.roleCode === 'SYSTEM_ADMIN');
    const staff = computed(() => ['SYSTEM_ADMIN', 'RECEPTIONIST', 'SECRETARY'].includes(componentProps.user.roleCode));
    const canInspect = computed(() => componentProps.user.permissions.includes('checklists.fill'));
    const canOrder = computed(() => componentProps.user.permissions.includes('orders.edit'));
    const showOrders = (orders) => setSection(orders ? 'Órdenes' : 'Checklists');
    const body = computed(() => section.value === 'Checklists' && canInspect.value
      ? <Repairs key="checklists" api={api} user={componentProps.user} />
      : section.value === 'Órdenes' && canOrder.value
        ? <Repairs key="orders" api={api} user={componentProps.user} orders showOrders={showOrders} />
        : section.value === 'Vehículos' && vehicleAccess(componentProps.user) ? <VehicleAdministration api={api} user={componentProps.user}
          showCatalog={admin.value && componentProps.user.permissions.includes('vehicles.catalog.manage') ? () => setSection('Catálogo de vehículos') : undefined} /> : section.value === 'Catálogo de vehículos' && admin.value ? <VehicleCatalogAdministration api={api} user={componentProps.user} /> : section.value === 'Clientes' ? <CustomerAdministration user={componentProps.user} /> : section.value === 'Mi perfil' ? <CustomerProfile /> : section.value === 'Talleres' ? <WorkshopAdministration /> : section.value === 'Inicio' ? <><section class="hero"><div><p class="eyebrow">VISTA GENERAL</p><h2>Todo bajo control.</h2><p>La operación del taller está en marcha. Revisa las prioridades del día.</p></div><div class="hero-seal"><i aria-hidden="true" class="bi bi-shield-check" /><small>OPERACIÓN<br />VERIFICADA</small></div></section><Row class="g-3 mt-1">{tiles.map(([icon, label, value, detail]) => <Col md={4} key={label}><Card class="metric"><Card.Body><div class="metric-icon"><i aria-hidden="true" class={`bi ${icon}`} /></div><p>{label}</p><h3>{value}</h3><small>{detail}</small></Card.Body></Card></Col>)}</Row></> : <div class="empty-state"><i aria-hidden="true" class="bi bi-cone-striped" /><h2>{section.value}</h2><p>Este módulo estará disponible en la siguiente fase.</p></div>);
    return () => {
      return <div class="app-shell"><aside class="side"><Brand /><Nav class="flex-column"><Nav.Link active={section.value === 'Inicio'} onClick={() => setSection('Inicio')}><i aria-hidden="true" class="bi bi-grid-1x2" />Inicio</Nav.Link>{canOrder.value && <Nav.Link active={section.value === 'Órdenes'} onClick={() => setSection('Órdenes')}><i aria-hidden="true" class="bi bi-clipboard2-pulse" />Órdenes de trabajo</Nav.Link>}{componentProps.user.roleCode === 'CLIENT' && <Nav.Link active={section.value === 'Mi perfil'} onClick={() => setSection('Mi perfil')}><i aria-hidden="true" class="bi bi-person-vcard" />Mi perfil</Nav.Link>}{vehicleAccess(componentProps.user) && <Nav.Link active={section.value === 'Vehículos'} onClick={() => setSection('Vehículos')}><i aria-hidden="true" class="bi bi-car-front" />Vehículos</Nav.Link>}{canInspect.value && <Nav.Link active={section.value === 'Checklists'} onClick={() => setSection('Checklists')}><i aria-hidden="true" class="bi bi-tools" />Checklists</Nav.Link>}<Nav.Link active={section.value === 'Refacciones'} onClick={() => setSection('Refacciones')}><i aria-hidden="true" class="bi bi-box-seam" />Refacciones <Badge>4</Badge></Nav.Link>{staff.value && <><hr /><p class="nav-title">ADMINISTRACIÓN</p><Nav.Link active={section.value === 'Clientes'} onClick={() => setSection('Clientes')}><i aria-hidden="true" class="bi bi-person-vcard" />Clientes</Nav.Link>{admin.value && <Nav.Link active={section.value === 'Talleres'} onClick={() => setSection('Talleres')}><i aria-hidden="true" class="bi bi-buildings" />Talleres</Nav.Link>}{admin.value && (componentProps.user.permissions.includes('vehicles.catalog.manage') || componentProps.user.permissions.includes('vehicles.status.manage')) && <Nav.Link active={section.value === 'Catálogo de vehículos'} onClick={() => setSection('Catálogo de vehículos')}><i aria-hidden="true" class="bi bi-list-columns-reverse" />Catálogo de vehículos</Nav.Link>}{admin.value && <Nav.Link active={section.value === 'Usuarios'} onClick={() => setSection('Usuarios')}><i aria-hidden="true" class="bi bi-people" />Usuarios y roles</Nav.Link>}</>}</Nav><div class="sidebar-user"><div class="avatar">{componentProps.user.full_name.slice(0, 1)}</div><div><b>{componentProps.user.full_name}</b><small>{componentProps.user.roleName}</small></div><button onClick={componentProps.logout} aria-label="Cerrar sesión"><i aria-hidden="true" class="bi bi-box-arrow-right me-2" />Cerrar sesión</button></div></aside><main class="content"><header><div><p class="eyebrow">GESTIÓN MECÁNICA</p><h1>{section.value === 'Inicio' ? <>Buen día, <em>{componentProps.user.full_name.split(' ')[0]}.</em></> : section.value}</h1></div></header>{body.value}</main></div>;
    };
  }
});
const App = defineComponent({
  name: "App",
  inheritAttrs: false,
  props: [],
  setup(componentProps) {
    const user = ref(null),
      setUser = next => {
        user.value = typeof next === 'function' ? next(user.value) : next;
      };
    const checking = ref(true),
      setChecking = next => {
        checking.value = typeof next === 'function' ? next(checking.value) : next;
      };
    observe(() => {
      const token = localStorage.getItem('taller_token');
      if (!token) return setChecking(false);
      api('/auth/me').then(({
        user: current
      }) => setUser(current)).catch(() => localStorage.removeItem('taller_token')).finally(() => setChecking(false));
    }, () => []);
    const logout = () => {
      localStorage.removeItem('taller_token');
      setUser(null);
    };
    return () => {
      if (checking.value) return <main class="login-page"><Spinner /></main>;
      return user.value ? <Dashboard user={user.value} logout={logout} /> : <Login onLogin={setUser} />;
    };
  }
});
createApp(App).mount('#root');
