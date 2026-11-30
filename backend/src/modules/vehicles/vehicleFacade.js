import { normalizeText } from '../../shared/normalization.js';
import { fail, requiredText } from '../../shared/customerValidation.js';

export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
// Formato sintáctico genérico mexicano: 5-8 alfanuméricos con al menos una letra y un número.
export const PLATE_PATTERN = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{5,8}$/;
export const positiveId = (value, label = 'El identificador') => {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) fail(`${label} no es válido.`);
  return Number(value);
};

export class VehicleFacade {
  constructor(repository) { this.repository = repository; }

  validate(input) {
    const vin = normalizeText(input.vin);
    const plate = normalizeText(input.plate).replace(/[ -]/g, '');
    if (!VIN_PATTERN.test(vin)) fail('El VIN debe tener 17 caracteres; no admite I, O ni Q.');
    if (!PLATE_PATTERN.test(plate)) fail('La placa debe contener de 5 a 8 letras y números.');
    const mileage = input.mileage === '' || input.mileage === undefined || input.mileage === null ? null : Number(input.mileage);
    if (mileage !== null && (!/^\d+$/.test(String(input.mileage)) || !Number.isSafeInteger(mileage) || mileage < 0)) fail('El kilometraje debe ser un entero no negativo.');
    return { vin, plate, color: requiredText(input.color, 'El color', 60), mileage,
      customerId: positiveId(input.customerId, 'El cliente'), workshopId: positiveId(input.workshopId, 'El taller'), versionId: positiveId(input.versionId, 'La versión') };
  }

  async assertCustomer(connection, id, user) {
    const customer = await this.repository.findCustomer(connection, id);
    if (!customer) fail('Cliente no encontrado.', 404);
    if (!await this.repository.customerAllowed(connection, id, user)) fail('El cliente no pertenece a tus talleres.', 403);
    if (customer.status !== 'ACTIVE') fail('Solo se pueden asociar vehículos a clientes ACTIVO.');
    return customer;
  }

  rejectConflict(rows, customerId) {
    if (rows.some((row) => row.customerId !== null && Number(row.customerId) !== customerId)) {
      fail('Este vehículo ya pertenece a otro cliente', 409);
    }
    if (rows.length) fail('Este vehículo ya se encuentra registrado', 409);
  }

  async create(input, user) {
    const vehicle = this.validate(input);
    try { return await this.repository.transaction(async (connection) => {
      await this.assertCustomer(connection, vehicle.customerId, user);
      if (!await this.repository.workshopAllowed(connection, vehicle.customerId, vehicle.workshopId, user)) fail('Selecciona un taller ACTIVO asociado al cliente y autorizado para tu usuario.');
      const [versions] = await connection.execute('SELECT id FROM vehicle_versions WHERE id=?', [vehicle.versionId]);
      if (!versions.length) fail('La versión seleccionada no existe en el catálogo.');
      this.rejectConflict(await this.repository.identifierConflicts(connection, vehicle), vehicle.customerId);
      const id = await this.repository.insert(connection, vehicle, user);
      if (!id) fail('El estatus inicial ACTIVO no está disponible.');
      await this.repository.associate(connection, id, vehicle.customerId, user);
      await this.repository.log(connection, user, 'VEHICULO_CREADO', id, vehicle.customerId, vehicle.workshopId, 'Registro de vehículo ACTIVO');
      await this.repository.log(connection, user, 'VEHICULO_ASOCIADO', id, vehicle.customerId, vehicle.workshopId, 'Asociación inicial con cliente');
      return { id };
    }); } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      // La transacción fallida ya terminó: una lectura nueva ve al ganador de la carrera.
      const rows = await this.repository.identifierConflicts(this.repository.db, vehicle);
      this.rejectConflict(rows, vehicle.customerId);
      fail('Este vehículo ya se encuentra registrado', 409);
    }
  }

  async associate(vehicleId, customerId, user) {
    try { return await this.repository.transaction(async (connection) => {
      await this.assertCustomer(connection, customerId, user);
      const [rows] = await connection.execute(`SELECT v.id,v.workshop_id workshopId,s.code status FROM vehicles v JOIN vehicle_statuses s ON s.id=v.status_id WHERE v.id=? FOR UPDATE`, [vehicleId]);
      const vehicle = rows[0];
      if (!vehicle) fail('Vehículo no encontrado.', 404);
      if (vehicle.status !== 'ACTIVE') fail('El vehículo debe estar ACTIVO para asociarlo.');
      if (!await this.repository.workshopAllowed(connection, customerId, vehicle.workshopId, user)) fail('El cliente y el vehículo deben compartir un taller ACTIVO autorizado.', 403);
      this.rejectConflict(await this.repository.owners(connection, vehicleId), customerId);
      await this.repository.associate(connection, vehicleId, customerId, user);
      await this.repository.log(connection, user, 'VEHICULO_ASOCIADO', vehicleId, customerId, vehicle.workshopId, 'Asociación con cliente del mismo taller');
    }); } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      const rows = await this.repository.owners(this.repository.db, vehicleId);
      this.rejectConflict(rows, customerId);
      fail('Este vehículo ya se encuentra registrado', 409);
    }
  }

  async update(id, input, user) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Datos de actualización no válidos.');
    const required = ['plate', 'color', 'mileage', 'versionId'];
    const allowed = [...required, 'customerName', 'workshopId'];
    if (Object.keys(input).some(key => !allowed.includes(key)) || required.some(key => !(key in input))) fail('Solo se pueden actualizar los campos permitidos.');
    const plate = normalizeText(input.plate).replace(/[ -]/g, '');
    if (!PLATE_PATTERN.test(plate)) fail('La placa debe contener de 5 a 8 letras y números.');
    const color = requiredText(input.color, 'El color', 60);
    const versionId = positiveId(input.versionId, 'La versión');
    const requestedWorkshop = input.workshopId === undefined ? null : positiveId(input.workshopId, 'El taller');
    const mileage = input.mileage === '' || input.mileage === null ? null : Number(input.mileage);
    if (mileage !== null && (!/^\d+$/.test(String(input.mileage)) || !Number.isSafeInteger(mileage) || mileage < 0)) fail('El kilometraje debe ser un entero no negativo.');
    let customerName = null;
    if (input.customerName !== undefined) {
      if (!user.permissions?.includes('customers.update')) fail('No tienes permiso para editar al cliente.', 403);
      if (!input.customerName || typeof input.customerName !== 'object' || Array.isArray(input.customerName) || Object.keys(input.customerName).some(key => !['firstNames', 'firstLastName', 'secondLastName'].includes(key))) fail('Nombre del cliente no válido.');
      customerName = { firstNames: requiredText(input.customerName.firstNames, 'El nombre o nombres', 120), firstLastName: requiredText(input.customerName.firstLastName, 'El primer apellido', 80), secondLastName: requiredText(input.customerName.secondLastName, 'El segundo apellido', 80) };
      if (`${customerName.firstNames} ${customerName.firstLastName} ${customerName.secondLastName}`.length > 160) fail('El nombre completo del cliente excede 160 caracteres.');
    }
    return this.repository.transaction(async connection => {
      const [rows] = await connection.execute(`SELECT v.id,v.plate,v.color,v.mileage,v.version_id versionId,v.workshop_id workshopId
        FROM vehicles v WHERE v.id=? AND (?='SYSTEM_ADMIN' OR EXISTS(SELECT 1 FROM user_workshops uw WHERE uw.workshop_id=v.workshop_id AND uw.user_id=?)) FOR UPDATE`, [id, user.roleCode, user.id]);
      if (!rows.length) fail('Vehículo no encontrado o fuera de tu alcance.', 404);
      const [versions] = await connection.execute('SELECT id FROM vehicle_versions WHERE id=?', [versionId]);
      if (!versions.length) fail('La versión seleccionada no existe en el catálogo.');
      const workshopId = requestedWorkshop ?? rows[0].workshopId;
      if (Number(workshopId) !== Number(rows[0].workshopId)) {
        const owners = await this.repository.owners(connection, id);
        if (owners.length !== 1 || !await this.repository.workshopAllowed(connection, owners[0].customerId, workshopId, user)) fail('El nuevo taller debe estar activo, autorizado y asociado al propietario.', 403);
      }
      const before = { plate: rows[0].plate, color: rows[0].color, mileage: rows[0].mileage, versionId: rows[0].versionId, workshopId: rows[0].workshopId };
      const after = { plate, color, mileage, versionId, workshopId };
      if (customerName) {
        const [owners] = await connection.execute(`SELECT c.id,c.first_names firstNames,c.first_last_name firstLastName,c.second_last_name secondLastName FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id
          WHERE cv.vehicle_id=? AND (?='SYSTEM_ADMIN' OR EXISTS(SELECT 1 FROM customer_workshops cw WHERE cw.customer_id=c.id AND cw.workshop_id=?)) FOR UPDATE`, [id, user.roleCode, rows[0].workshopId]);
        if (owners.length !== 1) fail('No hay un único cliente visible para editar.', 403);
        const owner = owners[0];
        const oldName = { firstNames: owner.firstNames, firstLastName: owner.firstLastName, secondLastName: owner.secondLastName };
        if (JSON.stringify(oldName) !== JSON.stringify(customerName)) {
          await connection.execute('UPDATE customers SET full_name=?,first_names=?,first_last_name=?,second_last_name=? WHERE id=?', [`${customerName.firstNames} ${customerName.firstLastName} ${customerName.secondLastName}`, customerName.firstNames, customerName.firstLastName, customerName.secondLastName, owner.id]);
          await connection.execute('INSERT INTO audit_log(actor_id,action,entity_type,entity_id,justification,before_data,after_data) VALUES(?,?,?,?,?,?,?)', [user.id, 'CLIENTE_NOMBRE_ACTUALIZADO', 'CUSTOMER', String(owner.id), 'Actualización desde ficha de vehículo', JSON.stringify(oldName), JSON.stringify(customerName)]);
        }
      }
      await connection.execute('UPDATE vehicles SET plate=?,color=?,mileage=?,version_id=?,workshop_id=? WHERE id=?', [plate, color, mileage, versionId, workshopId, id]);
      await connection.execute(`INSERT INTO audit_log(actor_id,action,entity_type,entity_id,justification,before_data,after_data) VALUES(?,?,?,?,?,?,?)`,
        [user.id, 'VEHICULO_ACTUALIZADO', 'VEHICLE', String(id), 'Actualización de vehículo', JSON.stringify(before), JSON.stringify(after)]);
      const [updated] = await connection.execute(`SELECT v.id,v.vin,v.plate,v.color,v.mileage,w.name workshop,b.name brand,m.name model,my.year,ver.name version,
        (SELECT GROUP_CONCAT(c.full_name ORDER BY c.full_name SEPARATOR ', ') FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id AND (?='SYSTEM_ADMIN' OR EXISTS(SELECT 1 FROM customer_workshops cw WHERE cw.customer_id=c.id AND cw.workshop_id=v.workshop_id))) customers
        FROM vehicles v JOIN workshops w ON w.id=v.workshop_id JOIN vehicle_versions ver ON ver.id=v.version_id JOIN vehicle_model_years my ON my.id=ver.model_year_id JOIN vehicle_models m ON m.id=my.model_id JOIN vehicle_brands b ON b.id=m.brand_id WHERE v.id=?`, [user.roleCode, id]);
      return updated[0];
    });
  }

  async saveCatalog(input, user) {
    const brand = requiredText(input.brand, 'La marca', 80);
    const model = requiredText(input.model, 'El modelo', 100);
    const version = requiredText(input.version, 'La versión', 120);
    const year = Number(input.year);
    if (!Number.isInteger(year) || year < 1886 || year > Math.min(2100, new Date().getFullYear() + 1)) fail('El año no es válido.');
    return this.repository.transaction(async (connection) => {
      await connection.execute('INSERT INTO vehicle_brands(name) VALUES(?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [brand]);
      const [brands] = await connection.execute('SELECT id FROM vehicle_brands WHERE name=?', [brand]);
      await connection.execute('INSERT INTO vehicle_models(brand_id,name) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [brands[0].id, model]);
      const [models] = await connection.execute('SELECT id FROM vehicle_models WHERE brand_id=? AND name=?', [brands[0].id, model]);
      await connection.execute('INSERT INTO vehicle_model_years(model_id,year) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [models[0].id, year]);
      const [years] = await connection.execute('SELECT id FROM vehicle_model_years WHERE model_id=? AND year=?', [models[0].id, year]);
      await connection.execute('INSERT INTO vehicle_versions(model_year_id,name) VALUES(?,?)', [years[0].id, version]);
      await this.repository.log(connection, user, 'CATALOGO_VEHICULO_CREADO', years[0].id, null, null, `${brand} ${model} ${year} ${version}`, 'VEHICLE_CATALOG');
    });
  }

  async saveStatus(id, input, user) {
    const code = requiredText(input.code, 'El código', 40);
    const name = requiredText(input.name, 'El nombre', 80);
    if (!/^[A-Z][A-Z0-9_]{1,39}$/.test(code)) fail('El código del estatus debe usar letras, números o guion bajo.');
    if (typeof input.enabled !== 'boolean') fail('La disponibilidad del estatus no es válida.');
    return this.repository.transaction(async (connection) => {
      if (id) {
        const [rows] = await connection.execute('SELECT code FROM vehicle_statuses WHERE id=? FOR UPDATE', [id]);
        if (!rows.length) fail('Estatus no encontrado.', 404);
        if (rows[0].code === 'ACTIVE' && (code !== 'ACTIVE' || name !== 'ACTIVO' || !input.enabled)) fail('ACTIVO es el estatus inicial y debe conservarse disponible.');
        await connection.execute('UPDATE vehicle_statuses SET code=?,name=?,enabled=? WHERE id=?', [code, name, input.enabled, id]);
      } else {
        const [result] = await connection.execute('INSERT INTO vehicle_statuses(code,name,enabled) VALUES(?,?,?)', [code, name, input.enabled]); id = result.insertId;
      }
      await this.repository.log(connection, user, 'ESTATUS_VEHICULO_GUARDADO', id, null, null, `Catálogo de estatus: ${name}`, 'VEHICLE_STATUS');
    });
  }

  async changeStatus(id, statusId, user) {
    return this.repository.transaction(async (connection) => {
      const [vehicles] = await connection.execute(`SELECT v.id,v.workshop_id workshopId,v.status_id statusId,s.code statusCode,s.name statusName
        FROM vehicles v JOIN vehicle_statuses s ON s.id=v.status_id WHERE v.id=? FOR UPDATE`, [id]);
      if (!vehicles.length) fail('Vehículo no encontrado.', 404);
      const [statuses] = await connection.execute('SELECT id,code,name FROM vehicle_statuses WHERE id=? AND enabled=1', [statusId]);
      if (!statuses.length) fail('El estatus no está disponible.');
      if (Number(vehicles[0].statusId) === statusId) fail('El vehículo ya tiene ese estatus.', 409);
      await connection.execute('UPDATE vehicles SET status_id=? WHERE id=?', [statusId, id]);
      const before = { statusId: vehicles[0].statusId, code: vehicles[0].statusCode, name: vehicles[0].statusName, workshopId: vehicles[0].workshopId };
      const after = { statusId: statuses[0].id, code: statuses[0].code, name: statuses[0].name, workshopId: vehicles[0].workshopId };
      await connection.execute('INSERT INTO audit_log(actor_id,action,entity_type,entity_id,justification,before_data,after_data) VALUES(?,?,?,?,?,?,?)',
        [user.id, 'VEHICULO_ESTATUS_CAMBIADO', 'VEHICLE', String(id), `Estatus: ${statuses[0].name}`, JSON.stringify(before), JSON.stringify(after)]);
    });
  }
}
