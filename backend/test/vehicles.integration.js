import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';

/** Prueba opt-in: crea y elimina únicamente una BD con prefijo de QA; nunca usa taller_oro. */
test('Vehículos: MySQL, API, permisos, auditoría y vistas', { skip: !process.env.VEHICLE_TEST_DB_PASSWORD, timeout: 180000 }, async (t) => {
  const database = `taller_oro_vehicles_qa_${process.pid}`;
  const connection = await mysql.createConnection({ host: '127.0.0.1', user: 'root', password: process.env.VEHICLE_TEST_DB_PASSWORD, multipleStatements: true });
  const testPassword = 'Qa9!' + randomBytes(24).toString('hex');
  let child; let browser; let logs = '';
  try {
    await connection.query(`CREATE DATABASE ${database} CHARACTER SET utf8mb4`);
    await connection.query(`USE ${database}`);
    await connection.query(await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
    const users = {};
    for (const role of ['SYSTEM_ADMIN', 'RECEPTIONIST', 'SECRETARY', 'CLIENT', 'MECHANIC']) {
      const [result] = await connection.execute('INSERT INTO users(full_name,email,password_hash,role_id) SELECT ?,?,?,id FROM roles WHERE code=?', [`QA ${role}`, `${role}@qa.local`, await bcrypt.hash(testPassword, 4), role]);
      users[role] = result.insertId;
    }
    const workshop = async (name, rfc) => {
      const [result] = await connection.execute(`INSERT INTO workshops(name,street,neighborhood,postal_code,state,municipality,locality,legal_name,phone,rfc,contact_email) VALUES(?,'CALLE','CENTRO','42800','HIDALGO','TULA','TULA',?,'7711234567',?,'Taller@QA.local')`, [name, name, rfc]); return result.insertId;
    };
    const firstWorkshop = await workshop('TALLER QA UNO', 'AAA010101AAA'); const otherWorkshop = await workshop('TALLER QA DOS', 'BBB010101BBB');
    await connection.execute('INSERT INTO user_workshops(user_id,workshop_id) VALUES(?,?)', [users.RECEPTIONIST, firstWorkshop]);
    const customer = async (number, workshopId, status = 'ACTIVE') => {
      const [result] = await connection.execute(`INSERT INTO customers(full_name,first_names,first_last_name,second_last_name,curp,rfc,alternate_contact,age,birth_date,personal_phone,personal_email,street,neighborhood,municipality,locality,state,postal_code,photo_filename,additional_contact_name,additional_contact_email,additional_contact_phone,status)
        VALUES(?,'JUAN','PEREZ','LOPEZ',?,?,'CONTACTO',26,'2000-01-01',?,?,'CALLE','CENTRO','TULA','TULA','HIDALGO','42800','qa.jpg','CONTACTO','Contacto@QA.local','7719876543',?)`,
      [`CLIENTE QA ${number}`, `PELJ000101HHGRPN0${number}`, `PELJ000101AA${number}`, `771123450${number}`, `Cliente${number}@QA.local`, status]);
      await connection.execute('INSERT INTO customer_workshops(customer_id,workshop_id) VALUES(?,?)', [result.insertId, workshopId]); return result.insertId;
    };
    const firstCustomer = await customer(1, firstWorkshop); const secondCustomer = await customer(2, firstWorkshop);
    const suspendedCustomer = await customer(3, firstWorkshop, 'SUSPENDED'); const otherCustomer = await customer(4, otherWorkshop);
    const socket = createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening'); const port = socket.address().port; await new Promise((resolve) => socket.close(resolve));
    const secret = randomBytes(32).toString('hex');
    child = spawn(process.execPath, ['src/server.js'], { cwd: path.resolve('backend'), env: { ...process.env, PORT: String(port), DB_HOST: '127.0.0.1', DB_USER: 'root', DB_PASSWORD: process.env.VEHICLE_TEST_DB_PASSWORD, DB_NAME: database, JWT_SECRET: secret } });
    child.stdout.on('data', (data) => { logs += data; }); child.stderr.on('data', (data) => { logs += data; });
    const base = `http://127.0.0.1:${port}/api`;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(logs);
      try { await fetch(`${base}/auth/me`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
    const tokens = Object.fromEntries(Object.entries(users).map(([role, id]) => [role, jwt.sign({ sub: id }, secret)]));
    const request = async (role, route, method = 'GET', body, expected = 200) => {
      const response = await fetch(`${base}${route}`, { method, headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${tokens[role]}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const data = await response.json(); assert.equal(response.status, expected, `${method} ${route}: ${JSON.stringify(data)}\n${logs}`); return data;
    };
    await t.test('JWT/roles: 401 sin sesión, 403 CLIENTE/SECRETARIA/MECÁNICO', async () => {
      await request(null, '/vehicles', 'GET', undefined, 401);
      for (const role of ['CLIENT', 'SECRETARY', 'MECHANIC']) {
        await request(role, '/vehicles', 'GET', undefined, 403);
        await request(role, '/vehicles', 'POST', {}, 403);
        await request(role, `/vehicles/1/customers`, 'POST', { customerId: firstCustomer }, 403);
      }
      await request('RECEPTIONIST', '/vehicles/catalog', 'POST', {}, 403);
      await request('RECEPTIONIST', '/vehicles/catalog/statuses', 'POST', {}, 403);
    });
    await request('SYSTEM_ADMIN', '/vehicles/catalog', 'POST', { brand: '  volkswagen ', model: 'tiguan', year: 2024, version: 'QA  prueba' }, 201);
    const [versions] = await connection.query('SELECT id FROM vehicle_versions'); const versionId = versions[0].id;
    const valid = { vin: '1hgcm82633a004352', plate: ' abc-123 ', color: ' azul  marino ', mileage: '', customerId: firstCustomer, workshopId: firstWorkshop, versionId, statusId: 2 };
    let vehicleId;
    await t.test('registro, normalización, cliente activo, catálogos y duplicados', async () => {
      await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, customerId: suspendedCustomer }, 400);
      await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, customerId: 9999 }, 404);
      await request('RECEPTIONIST', '/vehicles', 'POST', { ...valid, customerId: otherCustomer, workshopId: otherWorkshop }, 403);
      for (const invalid of [{ vin: '1HGCM82633A00435I' }, { plate: 'ABCDE' }, { color: ' ' }, { mileage: -1 }, { versionId: 9999 }, { workshopId: otherWorkshop }]) await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, ...invalid }, 400);
      const created = await request('RECEPTIONIST', '/vehicles', 'POST', valid, 201); vehicleId = created.vehicle.id;
      const [rows] = await connection.execute('SELECT v.*,s.code FROM vehicles v JOIN vehicle_statuses s ON s.id=v.status_id WHERE v.id=?', [vehicleId]);
      assert.equal(rows[0].vin, '1HGCM82633A004352'); assert.equal(rows[0].plate, 'ABC123'); assert.equal(rows[0].color, 'AZUL MARINO'); assert.equal(rows[0].mileage, null); assert.equal(rows[0].code, 'ACTIVE');
      assert.equal((await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, plate: 'XYZ999' }, 409)).message, 'Este vehículo ya se encuentra registrado');
      assert.equal((await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, customerId: secondCustomer }, 409)).message, 'Este vehículo ya pertenece a otro cliente');
      await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, vin: '1HGCM82633A004353' }, 409);
      const races = await Promise.all([1, 2].map(async () => {
        const response = await fetch(`${base}/vehicles`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.SYSTEM_ADMIN}` }, body: JSON.stringify({ ...valid, vin: '1HGCM82633A004399', plate: 'RAC999' }) }); return response.status;
      }));
      assert.deepEqual(races.sort(), [201, 409]);
      const crossWorkshop = await Promise.all([
        { customerId: firstCustomer, workshopId: firstWorkshop },
        { customerId: otherCustomer, workshopId: otherWorkshop }
      ].map(async (scope) => {
        const response = await fetch(`${base}/vehicles`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.SYSTEM_ADMIN}` }, body: JSON.stringify({ ...valid, ...scope, vin: '1HGCM82633A004388', plate: 'CON888' }) });
        return { status: response.status, data: await response.json() };
      }));
      assert.deepEqual(crossWorkshop.map((r) => r.status).sort(), [201, 409]);
      assert.equal(crossWorkshop.find((r) => r.status === 409).data.message, 'Este vehículo ya pertenece a otro cliente');
    });
    await t.test('Checklist y orden conservan el vehículo y el alcance del taller', async () => {
      const options = await request('RECEPTIONIST', '/repairs/options');
      assert(options.vehicles.some((vehicle) => vehicle.id === vehicleId));
      const payload = {
        vehicleId, complaint: 'Ruido al frenar', notes: 'Revisar balatas.',
        findings: Object.fromEntries(options.inspectionItems.map((item) => [item, options.outcomes[0]]))
      };
      await request('CLIENT', '/repairs/checklists', 'POST', payload, 403);
      await request('MECHANIC', '/repairs/checklists', 'POST', payload, 404);
      await request('RECEPTIONIST', '/repairs/checklists', 'POST', { ...payload, findings: {} }, 400);
      const checklist = await request('RECEPTIONIST', '/repairs/checklists', 'POST', payload, 201);
      const route = `/repairs/checklists/${checklist.id}/order`;
      await request('MECHANIC', route, 'POST', {}, 403);
      const orders = await Promise.all([
        request('RECEPTIONIST', route, 'POST', {}),
        request('SYSTEM_ADMIN', route, 'POST', {})
      ]);
      assert(orders.every((order) => order.id === checklist.id));
      const pending = await request('RECEPTIONIST', '/repairs/checklists');
      assert(!pending.items.some((item) => item.id === checklist.id));
      const result = await request('RECEPTIONIST', '/repairs/orders');
      const order = result.items.find((item) => item.id === checklist.id);
      assert.equal(order.plate, 'ABC123');
      assert.equal(order.complaint, payload.complaint);
      assert.equal(order.findings.length, options.inspectionItems.length);
    });
    await t.test('asociación duplicada, alcance y estatus', async () => {
      assert.equal((await request('RECEPTIONIST', `/vehicles/${vehicleId}/customers`, 'POST', { customerId: secondCustomer }, 409)).message, 'Este vehículo ya pertenece a otro cliente');
      assert.equal((await request('RECEPTIONIST', `/vehicles/${vehicleId}/customers`, 'POST', { customerId: firstCustomer }, 409)).message, 'Este vehículo ya se encuentra registrado');
      const [unchanged] = await connection.execute('SELECT customer_id FROM customer_vehicles WHERE vehicle_id=?', [vehicleId]);
      assert.deepEqual(unchanged.map((row) => row.customer_id), [firstCustomer]);
      const [associationLogs] = await connection.execute("SELECT id FROM audit_log WHERE entity_id=? AND action='VEHICULO_ASOCIADO'", [String(vehicleId)]);
      assert.equal(associationLogs.length, 1);
      const eligible = await request('RECEPTIONIST', `/vehicles?eligibleCustomerId=${secondCustomer}`);
      assert(!eligible.items.some((vehicle) => vehicle.id === vehicleId));
      await request('RECEPTIONIST', `/vehicles/${vehicleId}/customers`, 'POST', { customerId: otherCustomer }, 403);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/customers`, 'POST', { customerId: suspendedCustomer }, 400);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 2 }, 403);
      await request(null, `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 2 }, 401);
      await request('CLIENT', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 2 }, 403);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 99999 }, 400);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 2 });
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 2 }, 409);
      const [suspended] = await connection.execute('SELECT status_id,vin,plate FROM vehicles WHERE id=?', [vehicleId]);
      assert.deepEqual({ ...suspended[0] }, { status_id: 2, vin: '1HGCM82633A004352', plate: 'ABC123' });
      const [preserved] = await connection.execute('SELECT customer_id FROM customer_vehicles WHERE vehicle_id=?', [vehicleId]);
      assert.deepEqual(preserved.map(row => row.customer_id), [firstCustomer]);
      const [statusLogs] = await connection.execute(`SELECT actor_id,JSON_UNQUOTE(JSON_EXTRACT(before_data,'$.code')) oldStatus,JSON_UNQUOTE(JSON_EXTRACT(after_data,'$.code')) newStatus FROM audit_log WHERE entity_id=? AND action='VEHICULO_ESTATUS_CAMBIADO'`, [String(vehicleId)]);
      assert.equal(statusLogs.length, 1);
      assert.equal(statusLogs[0].actor_id, users.SYSTEM_ADMIN);
      assert.equal(statusLogs[0].oldStatus, 'ACTIVE'); assert.equal(statusLogs[0].newStatus, 'SUSPENDED');
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/customers`, 'POST', { customerId: firstCustomer }, 400);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}/status`, 'PATCH', { statusId: 1 });
      const [afterReactivate] = await connection.execute("SELECT COUNT(*) total FROM audit_log WHERE entity_id=? AND action='VEHICULO_ESTATUS_CAMBIADO'", [String(vehicleId)]);
      assert.equal(afterReactivate[0].total, 2);
      await request('SYSTEM_ADMIN', '/vehicles/catalog/statuses/1', 'PUT', { code: 'ACTIVE', name: 'ACTIVO', enabled: false }, 400);
    });
    await t.test('edición de vehículo y nombre de cliente: validación, permisos y auditoría', async () => {
      const body = { plate: ' abc-456 ', color: ' rojo ', mileage: '12000', versionId, customerName: { firstNames: 'juan carlos', firstLastName: 'perez', secondLastName: 'lopez' } };
      await request(null, `/vehicles/${vehicleId}`, 'PATCH', body, 401);
      await request('CLIENT', `/vehicles/${vehicleId}`, 'PATCH', body, 403);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, vin: '1HGCM82633A004353' }, 400);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, mileage: -1 }, 400);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, versionId: 99999 }, 400);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, plate: 'RAC999' }, 409);
      const [unchangedCustomer] = await connection.execute('SELECT full_name FROM customers WHERE id=?', [firstCustomer]);
      assert.equal(unchangedCustomer[0].full_name, 'CLIENTE QA 1');
      const [rejectedLogs] = await connection.execute("SELECT id FROM audit_log WHERE action IN ('VEHICULO_ACTUALIZADO','CLIENTE_NOMBRE_ACTUALIZADO')");
      assert.equal(rejectedLogs.length, 0);
      const saved = await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', body);
      assert.equal(saved.vehicle.plate, 'ABC456');
      assert.equal(saved.vehicle.customers, 'JUAN CARLOS PEREZ LOPEZ');
      const [rows] = await connection.execute(`SELECT v.vin,v.plate,v.color,v.mileage,c.full_name FROM vehicles v JOIN customer_vehicles cv ON cv.vehicle_id=v.id JOIN customers c ON c.id=cv.customer_id WHERE v.id=?`, [vehicleId]);
      assert.deepEqual({ ...rows[0] }, { vin: '1HGCM82633A004352', plate: 'ABC456', color: 'ROJO', mileage: 12000, full_name: 'JUAN CARLOS PEREZ LOPEZ' });
      const [logs] = await connection.execute(`SELECT action,actor_id,before_data,after_data FROM audit_log WHERE (entity_id=? AND action='VEHICULO_ACTUALIZADO') OR (entity_id=? AND action='CLIENTE_NOMBRE_ACTUALIZADO')`, [String(vehicleId), String(firstCustomer)]);
      assert.equal(logs.length, 2); assert(logs.every(log => log.actor_id === users.RECEPTIONIST && log.before_data && log.after_data));
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, workshopId: otherWorkshop }, 403);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}`, 'PATCH', { ...body, workshopId: otherWorkshop }, 403);
      await connection.execute('INSERT INTO customer_workshops(customer_id,workshop_id) VALUES(?,?)', [firstCustomer, otherWorkshop]);
      const moved = await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}`, 'PATCH', { ...body, workshopId: otherWorkshop });
      assert.equal(moved.vehicle.workshop, 'TALLER QA DOS');
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, workshopId: firstWorkshop }, 404);
      await request('SYSTEM_ADMIN', `/vehicles/${vehicleId}`, 'PATCH', { ...body, workshopId: firstWorkshop });
      await connection.execute('DELETE FROM customer_workshops WHERE customer_id=? AND workshop_id=?', [firstCustomer, otherWorkshop]);
      await request('RECEPTIONIST', `/vehicles/${vehicleId}`, 'PATCH', { ...body, plate: 'ABC123', color: 'AZUL MARINO', mileage: '', customerName: { firstNames: 'JUAN', firstLastName: 'PEREZ', secondLastName: 'LOPEZ' } });
    });
    await t.test('vehículo sin dueño: asociación concurrente conserva un único propietario', async () => {
      const [orphan] = await connection.execute(`INSERT INTO vehicles(vin,plate,version_id,color,status_id,workshop_id,created_by)
        VALUES('1HGCM82633A007777','LIB777',?,'AZUL',1,?,?)`, [versionId, firstWorkshop, users.SYSTEM_ADMIN]);
      const results = await Promise.all([firstCustomer, secondCustomer].map(async (customerId) => {
        const response = await fetch(`${base}/vehicles/${orphan.insertId}/customers`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.SYSTEM_ADMIN}` }, body: JSON.stringify({ customerId }) });
        return { status: response.status, data: await response.json() };
      }));
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert.equal(results.find((r) => r.status === 409).data.message, 'Este vehículo ya pertenece a otro cliente');
      const [owners] = await connection.execute('SELECT customer_id FROM customer_vehicles WHERE vehicle_id=?', [orphan.insertId]);
      assert.equal(owners.length, 1);
      await assert.rejects(connection.execute('INSERT INTO customer_vehicles(customer_id,vehicle_id,associated_by) VALUES(?,?,?)', [owners[0].customer_id === firstCustomer ? secondCustomer : firstCustomer, orphan.insertId, users.SYSTEM_ADMIN]), { code: 'ER_DUP_ENTRY' });
    });
    await t.test('migración rechaza legacy sin borrar y aplica con propietario único', async () => {
      await connection.query('ALTER TABLE customer_vehicles ADD INDEX idx_customer_vehicle (vehicle_id)');
      await connection.query('ALTER TABLE customer_vehicles DROP INDEX uq_customer_vehicle_owner');
      await connection.execute('INSERT INTO customer_vehicles(customer_id,vehicle_id,associated_by) VALUES(?,?,?)', [secondCustomer, vehicleId, users.SYSTEM_ADMIN]);
      const migration = await readFile(new URL('../../database/migrations/20261103_vehicle_single_owner.sql', import.meta.url), 'utf8');
      await assert.rejects(connection.query(migration), { code: 'ER_DUP_ENTRY' });
      const [legacy] = await connection.execute('SELECT customer_id FROM customer_vehicles WHERE vehicle_id=?', [vehicleId]);
      assert.equal(legacy.length, 2);
      const [indices] = await connection.query("SHOW INDEX FROM customer_vehicles WHERE Key_name='uq_customer_vehicle_owner'");
      assert.equal(indices.length, 0);
      // Se retira únicamente el fixture legacy artificial de esta base QA temporal.
      await connection.execute('DELETE FROM customer_vehicles WHERE vehicle_id=? AND customer_id=?', [vehicleId, secondCustomer]);
      await connection.query(migration);
      await assert.rejects(connection.execute('INSERT INTO customer_vehicles(customer_id,vehicle_id,associated_by) VALUES(?,?,?)', [secondCustomer, vehicleId, users.SYSTEM_ADMIN]), { code: 'ER_DUP_ENTRY' });
    });
    await t.test('paginación 10, filtros, orden, aislamiento y auditoría', async () => {
      for (let i = 0; i < 11; i++) await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, vin: `1HGCM82633A05${String(i).padStart(4, '0')}`, plate: `QA${String(i).padStart(4, '0')}` }, 201);
      await request('SYSTEM_ADMIN', '/vehicles', 'POST', { ...valid, vin: '1HGCM82633A006000', plate: 'OTR123', customerId: otherCustomer, workshopId: otherWorkshop }, 201);
      const outsider = (await request('SYSTEM_ADMIN', '/vehicles?search=OTR123')).items[0];
      await request('RECEPTIONIST', `/vehicles/${outsider.id}`, 'PATCH', { plate: 'OTR123', color: 'AZUL', mileage: '', versionId }, 404);
      const page1 = await request('RECEPTIONIST', '/vehicles?limit=100&page=1'); const page2 = await request('RECEPTIONIST', '/vehicles?page=2');
      assert.equal(page1.items.length, 10); assert.equal(page1.pagination.limit, 10); assert(page2.items.length > 0);
      assert(page1.items.every((v) => v.workshopId === firstWorkshop)); assert(!page1.items.some((v) => v.plate === 'OTR123'));
      assert(!page2.items.some((v) => page1.items.some((x) => x.id === v.id)));
      const filtered = await request('SYSTEM_ADMIN', `/vehicles?workshopId=${otherWorkshop}&search=OTR`); assert.equal(filtered.items.length, 1);
      for (const search of [' abc - 123 ', '1hgcm-82633 a004352']) {
        const found = await request('RECEPTIONIST', `/vehicles?search=${encodeURIComponent(search)}`);
        assert.equal(found.items.length, 1);
        assert.equal(found.items[0].id, vehicleId);
        assert.equal(found.items[0].workshop, 'TALLER QA UNO');
        assert.equal(found.items[0].customers, 'JUAN PEREZ LOPEZ');
      }
      assert.equal((await request('RECEPTIONIST', `/vehicles?search=${encodeURIComponent('otr - 123')}`)).items.length, 0);
      assert.equal((await request('SYSTEM_ADMIN', '/vehicles?search=---')).items.length, 0);
      const descending = await request('SYSTEM_ADMIN', '/vehicles?orderBy=plate&sort=desc'); assert.equal(descending.items[0].plate, 'RAC999');
      await request('RECEPTIONIST', `/vehicles?eligibleCustomerId=${otherCustomer}`, 'GET', undefined, 403);
      await request('SYSTEM_ADMIN', '/vehicles?page=1.5', 'GET', undefined, 400); await request('SYSTEM_ADMIN', '/vehicles?orderBy=unknown', 'GET', undefined, 400);
      const [activities] = await connection.query("SELECT action,actor_id FROM audit_log WHERE action IN ('VEHICULO_CREADO','VEHICULO_ASOCIADO','VEHICULO_ESTATUS_CAMBIADO','CATALOGO_VEHICULO_CREADO')");
      for (const action of ['VEHICULO_CREADO','VEHICULO_ASOCIADO','VEHICULO_ESTATUS_CAMBIADO','CATALOGO_VEHICULO_CREADO']) assert(activities.some((row) => row.action === action && row.actor_id));
    });
    await t.test('clientes: edición/asignación recepcionista sin suspensión ni acceso ajeno', async () => {
      const current = await request('RECEPTIONIST', `/customers/${firstCustomer}`);
      await request('RECEPTIONIST', `/customers/${firstCustomer}`, 'PUT', { ...current.customer, birthDate: '2000-01-01', firstNames: 'juan carlos' });
      await request('RECEPTIONIST', `/customers/${firstCustomer}/workshop`, 'PUT', { workshopId: firstWorkshop });
      await request('RECEPTIONIST', `/customers/${otherCustomer}`, 'GET', undefined, 403);
      await request('RECEPTIONIST', `/customers/${otherCustomer}`, 'PUT', {}, 403);
      await request('RECEPTIONIST', `/customers/${firstCustomer}/workshop`, 'PUT', { workshopId: otherWorkshop }, 403);
      await request('RECEPTIONIST', `/customers/${firstCustomer}/status`, 'PATCH', { status: 'SUSPENDED' }, 403);
      const options = await request('RECEPTIONIST', '/workshops/options'); assert.deepEqual(options.map((w) => w.id), [firstWorkshop]);
    });
    if (process.env.VEHICLE_UI_TEST) {
      await t.test('UI desktop/móvil: catálogo, nuevo/existente, listado y roles', async () => {
        const { chromium } = await import(process.env.VEHICLE_PLAYWRIGHT_MODULE);
        browser = await chromium.launch({ headless: true, ...(process.env.VEHICLE_BROWSER_CHANNEL ? { channel: process.env.VEHICLE_BROWSER_CHANNEL } : {}) });
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.route('**/api/**', async (route) => {
          const url = new URL(route.request().url()); const response = await route.fetch({ url: `${base}${url.pathname.replace(/^\/api/, '')}${url.search}` }); await route.fulfill({ response });
        });
        await page.addInitScript((token) => { if (!localStorage.getItem('taller_token')) localStorage.setItem('taller_token', token); }, tokens.SYSTEM_ADMIN);
        await page.goto('http://localhost:5173');
        await page.locator('.side').getByText('Catálogo de vehículos', { exact: true }).click();
        await page.getByLabel('Nombre de la marca').fill('AUDI'); await page.getByLabel('Nombre del modelo').fill('A3');
        await page.getByLabel('Año del modelo').fill('2025'); await page.getByLabel('Nombre de la versión').fill('QA VISUAL');
        await page.getByRole('button', { name: 'Guardar versión' }).click(); await page.getByText('Marca, modelo, año y versión guardados en el catálogo.').waitFor();
        await page.getByRole('tab', { name: 'Estatus', exact: true }).click(); await page.getByLabel('Código del estatus').fill('QA'); await page.getByLabel('Nombre del estatus').fill('PRUEBA');
        await page.getByRole('button', { name: 'Guardar estatus' }).click(); await page.getByText('Estatus creado.').waitFor();
        await page.locator('.side').getByText('Clientes', { exact: true }).click();
        const row = page.getByRole('row').filter({ hasText: 'JUAN CARLOS' }); await row.getByRole('button', { name: 'ASOCIAR VEHÍCULO' }).click();
        await page.getByLabel('VIN / Número de serie').fill('1HGCM82633A008000'); await page.getByLabel('Placa', { exact: true }).fill('VIS123');
        await page.getByLabel('Marca', { exact: true }).selectOption({ label: 'AUDI' });
        await page.getByLabel('Modelo', { exact: true }).selectOption({ label: 'A3' }); await page.getByLabel('Año', { exact: true }).selectOption({ label: '2025' });
        await page.getByLabel('Versión', { exact: true }).selectOption({ label: 'QA VISUAL' }); await page.getByLabel('Color', { exact: true }).fill('rojo');
        await mkdir('/tmp/taller-vehicles-qa', { recursive: true }); await page.screenshot({ path: '/tmp/taller-vehicles-qa/registro-desktop.png' });
        await page.getByRole('button', { name: 'Registrar y asociar' }).click(); await page.getByText('Vehículo registrado y asociado exitosamente.').waitFor();
        await page.locator('.side').getByText('Vehículos', { exact: true }).click(); await page.getByRole('cell', { name: 'ABC123', exact: true }).waitFor();
        await page.screenshot({ path: '/tmp/taller-vehicles-qa/listado-desktop.png' });
        await page.getByLabel('Buscar vehículos').fill('VIS123'); await page.getByRole('button', { name: 'Buscar', exact: true }).click(); await page.getByRole('cell', { name: 'VIS123', exact: true }).waitFor();
        const visibleVehicle = page.getByRole('row').filter({ hasText: 'VIS123' });
        await visibleVehicle.getByRole('button', { name: 'Desactivar vehículo VIS123' }).click();
        await page.getByText('¿Estás seguro de desactivar el vehículo con placa', { exact: false }).waitFor();
        await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
        assert.equal(await page.getByLabel('Estatus de VIS123').inputValue(), '1');
        await page.getByLabel('Estatus de VIS123').selectOption('2');
        await page.getByRole('button', { name: 'Sí, desactivar' }).click();
        await page.getByText('Estatus del vehículo actualizado.').waitFor();
        assert.equal(await page.getByLabel('Estatus de VIS123').inputValue(), '2');
        await page.getByLabel('Estatus de VIS123').selectOption('1');
        await page.waitForFunction(() => document.querySelector('[aria-label="Estatus de VIS123"]')?.value === '1');
        await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: '/tmp/taller-vehicles-qa/listado-movil.png' });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.evaluate((token) => localStorage.setItem('taller_token', token), tokens.RECEPTIONIST); await page.reload();
        await page.locator('.side').getByText('Vehículos', { exact: true }).waitFor(); assert.equal(await page.locator('.side').getByText('Catálogo de vehículos', { exact: true }).count(), 0);
        await page.locator('.side').getByText('Clientes', { exact: true }).click();
        assert.equal(await page.getByRole('button', { name: 'Suspender cliente', exact: true }).count(), 0);
        await page.getByRole('row').filter({ hasText: 'CLIENTE QA 2' }).getByRole('button', { name: 'ASOCIAR VEHÍCULO' }).click();
        await page.getByRole('tab', { name: 'Vehículo existente' }).click();
        await page.getByLabel('Buscar vehículo existente').fill('VIS123'); await page.getByRole('button', { name: 'Buscar vehículo', exact: true }).click();
        assert.equal(await page.getByRole('button', { name: 'Asociar', exact: true }).count(), 0);
        await page.evaluate((token) => localStorage.setItem('taller_token', token), tokens.CLIENT); await page.reload();
        await page.locator('.side').getByText('Mi perfil', { exact: true }).waitFor();
        for (const name of ['Vehículos', 'Clientes', 'Catálogo de vehículos']) assert.equal(await page.locator('.side').getByText(name, { exact: true }).count(), 0);
        assert.deepEqual(errors, []); await browser.close(); browser = null;
      });
    }
  } finally {
    if (browser) { await mkdir('/tmp/taller-vehicles-qa', { recursive: true }); for (const page of browser.contexts().flatMap((context) => context.pages())) { await page.screenshot({ path: '/tmp/taller-vehicles-qa/ultimo-estado.png' }).catch(() => {}); } await browser.close(); }
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); }
    await connection.query(`DROP DATABASE IF EXISTS ${database}`); await connection.end();
  }
});
