import test from 'node:test';
import assert from 'node:assert/strict';
import { VehicleFacade, positiveId } from '../src/modules/vehicles/vehicleFacade.js';
import { VehicleRepository } from '../src/modules/vehicles/vehicleRepository.js';

const facade = new VehicleFacade({});
const input = { vin: '1hgcm82633a004352', plate: ' abc-123 ', color: '  azul   marino ', mileage: '', customerId: 1, workshopId: 2, versionId: 3 };

test('búsqueda normaliza identificadores y conserva el alcance por taller', async () => {
  const calls = [];
  const repository = new VehicleRepository({ execute: async (sql, params) => {
    calls.push({ sql, params });
    return calls.length === 1 ? [[{ total: 0 }]] : [[]];
  } });
  await repository.page({ search: 'ABC - 123', page: 1, limit: 10, orderBy: 'plate', sort: 'asc' }, { roleCode: 'RECEPTIONIST', id: 7 });
  assert.match(calls[0].sql, /user_workshops/);
  assert.match(calls[0].sql, /REPLACE\(REPLACE\(v\.plate/);
  assert.deepEqual(calls[0].params, [7, '%ABC123%', '%ABC123%', '%ABC - 123%', '%ABC - 123%', '%ABC - 123%']);
});

test('normaliza VIN, placa y color; kilometraje opcional', () => {
  assert.deepEqual(facade.validate(input), { vin: '1HGCM82633A004352', plate: 'ABC123', color: 'AZUL MARINO', mileage: null, customerId: 1, workshopId: 2, versionId: 3 });
  assert.equal(facade.validate({ ...input, mileage: '0' }).mileage, 0);
});
test('rechaza VIN incorrecto e I/O/Q', () => {
  for (const vin of ['', '1234567890123456', '123456789012345678', '1HGCM82633A00435I', '1HGCM82633A00435O', '1HGCM82633A00435Q', '1HGCM82633A00435!']) {
    assert.throws(() => facade.validate({ ...input, vin }), /VIN/);
  }
});
test('rechaza placas inválidas, color vacío y kilometraje inseguro', () => {
  for (const plate of ['ABCDE', '123456', 'AB12', 'ABCDEFG123', 'ABC/123']) assert.throws(() => facade.validate({ ...input, plate }), /placa/);
  assert.throws(() => facade.validate({ ...input, color: ' ' }), /color/);
  for (const mileage of ['-1', '1.5', '1e3', 'NaN', '9007199254740992']) assert.throws(() => facade.validate({ ...input, mileage }), /kilometraje/);
});
test('IDs estrictos evitan filtros/relaciones inválidos', () => {
  for (const id of [undefined, null, '', '0', '-1', '1.5', '1 OR 1=1', '9007199254740992']) assert.throws(() => positiveId(id));
  assert.equal(positiveId('42'), 42);
});
test('cliente debe existir, pertenecer al alcance y estar ACTIVO', async () => {
  const repository = { findCustomer: async () => ({ status: 'SUSPENDED' }), customerAllowed: async () => true };
  const service = new VehicleFacade(repository);
  await assert.rejects(service.assertCustomer({}, 1, {}), /ACTIVO/);
  repository.customerAllowed = async () => false;
  await assert.rejects(service.assertCustomer({}, 1, {}), { statusCode: 403 });
  repository.findCustomer = async () => undefined;
  await assert.rejects(service.assertCustomer({}, 1, {}), { statusCode: 404 });
});

test('conflictos globales distinguen propietario y priorizan otro dueño', () => {
  assert.doesNotThrow(() => facade.rejectConflict([], 1));
  for (const rows of [[{ customerId: 1 }], [{ customerId: null }]]) {
    assert.throws(() => facade.rejectConflict(rows, 1), { statusCode: 409, message: 'Este vehículo ya se encuentra registrado' });
  }
  for (const rows of [[{ customerId: 2 }], [{ customerId: 1 }, { customerId: 2 }]]) {
    assert.throws(() => facade.rejectConflict(rows, 1), { statusCode: 409, message: 'Este vehículo ya pertenece a otro cliente' });
  }
});

test('alta traduce carrera UNIQUE usando lectura posterior al rollback', async () => {
  let readAfterRollback = false;
  const repository = {
    db: {},
    transaction: async () => { readAfterRollback = true; throw Object.assign(new Error('SQL privado'), { code: 'ER_DUP_ENTRY' }); },
    identifierConflicts: async () => { assert(readAfterRollback); return [{ customerId: 2 }]; }
  };
  await assert.rejects(new VehicleFacade(repository).create(input, {}), { statusCode: 409, message: 'Este vehículo ya pertenece a otro cliente' });
});

test('asociación traduce carrera UNIQUE sin exponer SQL', async () => {
  const repository = {
    db: {},
    transaction: async () => { throw Object.assign(new Error('SQL privado'), { code: 'ER_DUP_ENTRY' }); },
    owners: async () => [{ customerId: 1 }]
  };
  await assert.rejects(new VehicleFacade(repository).associate(5, 1, {}), { statusCode: 409, message: 'Este vehículo ya se encuentra registrado' });
});
