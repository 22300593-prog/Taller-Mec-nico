import { Router } from 'express';
import { authenticate, allow, allowRoles } from '../../auth.js';
import { normalizeText } from '../../shared/normalization.js';
import { fail } from '../../shared/customerValidation.js';
import { VehicleRepository } from './vehicleRepository.js';
import { VehicleFacade, positiveId } from './vehicleFacade.js';

/** Adaptador HTTP: valida parámetros y delega reglas/persistencia al Facade/Repository. */
export function vehicleRoutes(db) {
  const router = Router();
  const repository = new VehicleRepository(db);
  const facade = new VehicleFacade(repository);
  router.use(authenticate, allowRoles('SYSTEM_ADMIN', 'RECEPTIONIST'));
  const action = (work) => async (req, res, next) => {
    try { await work(req, res); }
    catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Ya existe ese VIN, placa, asociación o entrada de catálogo.' });
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      next(error);
    }
  };
  router.get('/', allow('vehicles.view'), action(async (req, res) => {
    const filters = { page: positiveId(req.query.page ?? 1, 'La página'), limit: Math.min(10, positiveId(req.query.limit ?? 10, 'El límite')),
      search: normalizeText(req.query.search).slice(0, 160), orderBy: req.query.orderBy ?? 'plate', sort: req.query.sort ?? 'asc' };
    if (!['plate', 'brand', 'year', 'createdAt', 'vin'].includes(filters.orderBy) || !['asc', 'desc'].includes(filters.sort)) fail('Ordenamiento no válido.');
    if (!Number.isSafeInteger((filters.page - 1) * filters.limit)) fail('La página no es válida.');
    for (const key of ['statusId', 'workshopId', 'brandId', 'customerId', 'eligibleCustomerId']) {
      if (req.query[key] !== undefined) filters[key] = positiveId(req.query[key]);
    }
    for (const id of [filters.customerId, filters.eligibleCustomerId].filter(Boolean)) {
      await repository.transaction(async (connection) => {
        const customer = await repository.findCustomer(connection, id);
        if (!customer) fail('Cliente no encontrado.', 404);
        if (!await repository.customerAllowed(connection, id, req.user)) fail('Cliente fuera de tus talleres.', 403);
        if (filters.eligibleCustomerId && customer.status !== 'ACTIVE') fail('El cliente debe estar ACTIVO.');
      });
    }
    res.json(await repository.page(filters, req.user));
  }));
  router.get('/customers/:id', allow('vehicles.view'), action(async (req, res) => {
    const id = positiveId(req.params.id, 'El cliente');
    const result = await repository.transaction(async (connection) => {
      const customer = await facade.assertCustomer(connection, id, req.user);
      const [workshops] = await connection.execute(`SELECT w.id,w.name FROM workshops w JOIN customer_workshops cw ON cw.workshop_id=w.id
        WHERE cw.customer_id=? AND w.status='ACTIVE' AND w.active=1
        AND (?='SYSTEM_ADMIN' OR EXISTS(SELECT 1 FROM user_workshops uw WHERE uw.workshop_id=w.id AND uw.user_id=?)) ORDER BY w.name`, [id, req.user.roleCode, req.user.id]);
      return { customer, workshops };
    });
    res.json(result);
  }));
  for (const [kind, parent] of [['brands'], ['models', 'brandId'], ['years', 'modelId'], ['versions', 'yearId'], ['statuses']]) {
    router.get(`/catalog/${kind}`, allow('vehicles.view'), action(async (req, res) => {
      res.json(await repository.catalog(kind, parent ? positiveId(req.query[parent]) : null));
    }));
  }
  const externalCatalog = {
    years: [], makes: ['year'], models: ['year', 'make'], submodels: ['year', 'make', 'model']
  };
  router.get('/catalog/external/:kind', allowRoles('SYSTEM_ADMIN'), allow('vehicles.catalog.manage'), action(async (req, res) => {
    const { kind } = req.params;
    if (!Object.hasOwn(externalCatalog, kind)) fail('Consulta de catálogo desconocida.', 404);
    const url = new URL(`https://open.wenmarpro.com/v1/vehicles/${kind}`);
    for (const key of externalCatalog[kind]) {
      const value = req.query[key];
      if (typeof value !== 'string' || !value.trim() || value.length > 120) fail('Parámetro de catálogo no válido.');
      url.searchParams.set(key, value);
    }
    let data;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      if (response.ok) data = await response.json();
    } catch {
      // El catálogo local sigue disponible durante interrupciones del proveedor.
    }
    if (!Array.isArray(data)) fail('El catálogo externo no está disponible. Puedes registrar la versión manualmente.', 502);
    res.json(data);
  }));
  router.post('/catalog', allowRoles('SYSTEM_ADMIN'), allow('vehicles.catalog.manage'), action(async (req, res) => {
    await facade.saveCatalog(req.body, req.user);
    res.status(201).json({ message: 'Marca, modelo, año y versión guardados en el catálogo.' });
  }));
  router.post('/catalog/statuses', allowRoles('SYSTEM_ADMIN'), allow('vehicles.status.manage'), action(async (req, res) => {
    await facade.saveStatus(null, req.body, req.user); res.status(201).json({ message: 'Estatus creado.' });
  }));
  router.put('/catalog/statuses/:id', allowRoles('SYSTEM_ADMIN'), allow('vehicles.status.manage'), action(async (req, res) => {
    await facade.saveStatus(positiveId(req.params.id), req.body, req.user); res.json({ message: 'Estatus actualizado.' });
  }));
  router.post('/', allow('vehicles.register'), action(async (req, res) => {
    const vehicle = await facade.create(req.body, req.user);
    res.status(201).json({ vehicle, message: 'Vehículo registrado y asociado exitosamente.' });
  }));
  router.post('/:id/customers', allow('vehicles.associate'), action(async (req, res) => {
    await facade.associate(positiveId(req.params.id), positiveId(req.body.customerId, 'El cliente'), req.user);
    res.status(201).json({ message: 'Vehículo asociado exitosamente.' });
  }));
  router.patch('/:id', allow('vehicles.register'), action(async (req, res) => {
    const vehicle = await facade.update(positiveId(req.params.id), req.body, req.user);
    res.json({ message: 'Vehículo actualizado correctamente.', vehicle });
  }));
  router.patch('/:id/status', allowRoles('SYSTEM_ADMIN'), allow('vehicles.status.manage'), action(async (req, res) => {
    await facade.changeStatus(positiveId(req.params.id), positiveId(req.body.statusId), req.user);
    res.json({ message: 'Estatus del vehículo actualizado.' });
  }));
  return router;
}
