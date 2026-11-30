import { readFile } from 'node:fs/promises';

const workshops = [
  { name: 'Servicios Rojas', code: 'DEM000000R01', email: 'servicios-rojas@example.invalid' },
  { name: 'Atocervicio', code: 'DEM000000A02', email: 'atocervicio@example.invalid' }
];
const catalog = [
  { brand: 'NISSAN', model: 'VERSA', year: 2023 },
  { brand: 'VOLKSWAGEN', model: 'TIGUAN', year: 2024 },
  { brand: 'CHEVROLET', model: 'AVEO', year: 2024 },
  { brand: 'TOYOTA', model: 'COROLLA', year: 2023 },
  { brand: 'KIA', model: 'RIO', year: 2022 }
];
const firstNames = ['Ana', 'Luis', 'María', 'Diego', 'Elena', 'Jorge', 'Sofía', 'Raúl', 'Claudia', 'Miguel'];
const surnames = ['Vega', 'Núñez', 'Flores', 'Reyes', 'Ramos'];
const secondSurnames = ['Torres', 'Santos', 'Díaz', 'Mora', 'Cruz'];
const colors = ['BLANCO', 'GRIS', 'AZUL', 'NEGRO', 'ROJO'];

async function applyMigration(connection, filename) {
  const source = await readFile(new URL(`../migrations/${filename}`, import.meta.url), 'utf8');
  const sql = source.replace(/^--.*$/gm, '');
  for (const statement of sql.split(';').map(line => line.trim()).filter(Boolean)) {
    await connection.query(statement);
  }
}

export async function prepareSchema(connection) {
  const [tables] = await connection.query(`SELECT table_name FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name IN
    ('vehicle_brands','vehicle_models','vehicle_model_years','vehicle_versions','vehicle_statuses','vehicles','customer_vehicles')`);
  if (!tables.length) await applyMigration(connection, '20261008_vehicle_module.sql');
  else if (tables.length !== 7) throw new Error('El módulo de Vehículos tiene una migración incompleta. Revisa las tablas existentes.');

  const [index] = await connection.query("SHOW INDEX FROM customer_vehicles WHERE Key_name='uq_customer_vehicle_owner'");
  if (!index.length) await applyMigration(connection, '20261103_vehicle_single_owner.sql');
  await applyMigration(connection, '20261130_repair_orders.sql');
}

export async function seedWorkshops(connection) {
  const ids = [];
  for (const workshop of workshops) {
    const [existing] = await connection.execute(
      'SELECT id FROM workshops WHERE rfc=? OR name=? ORDER BY (rfc=?) DESC,id LIMIT 1',
      [workshop.code, workshop.name, workshop.code]
    );
    if (existing.length) {
      ids.push(existing[0].id);
      continue;
    }
    const [saved] = await connection.execute(`INSERT INTO workshops
      (name,street,neighborhood,postal_code,state,municipality,locality,legal_name,phone,rfc,contact_email)
      VALUES (?,'Por completar','Por completar','00000','Por completar','Por completar','Por completar',?,'0000000000',?,?)
      ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`, [workshop.name, workshop.name, workshop.code, workshop.email]);
    ids.push(saved.insertId);
  }
  return ids;
}

export async function seedCatalog(connection) {
  const versions = [];
  for (const entry of catalog) {
    const [brand] = await connection.execute(
      'INSERT INTO vehicle_brands(name) VALUES (?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [entry.brand]);
    const [model] = await connection.execute(
      'INSERT INTO vehicle_models(brand_id,name) VALUES (?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [brand.insertId, entry.model]);
    const [year] = await connection.execute(
      'INSERT INTO vehicle_model_years(model_id,year) VALUES (?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [model.insertId, entry.year]);
    const [version] = await connection.execute(
      'INSERT INTO vehicle_versions(model_year_id,name) VALUES (?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [year.insertId, 'SIN ESPECIFICAR']);
    versions.push(version.insertId);
  }
  return versions;
}

export async function seedDemo(connection, adminId, workshopIds, versionIds) {
  const [[status]] = await connection.execute("SELECT id FROM vehicle_statuses WHERE code='ACTIVE'");
  if (!status) throw new Error('Falta el estatus ACTIVO del módulo de Vehículos.');
  for (let number = 1; number <= 50; number++) {
    const index = number - 1;
    const batch = Math.floor(index / firstNames.length);
    const suffix = String(number).padStart(3, '0');
    const names = [firstNames[index % firstNames.length], surnames[batch], secondSurnames[batch]];
    const email = `cliente${suffix}@taller-demo.example.invalid`;
    const phone = `0000000${suffix}`;
    const workshopId = workshopIds[index % workshopIds.length];
    const vin = `DEM${String(number).padStart(14, '0')}`;
    const plate = `DEMO${suffix}`;

    await connection.execute(`INSERT INTO customers
      (full_name,first_names,first_last_name,second_last_name,curp,rfc,alternate_contact,age,birth_date,
       personal_phone,personal_email,street,neighborhood,municipality,locality,state,postal_code,photo_filename,
       additional_contact_name,additional_contact_email,additional_contact_phone)
      VALUES (?,?,?,?,?,?,'Contacto de demostración',TIMESTAMPDIFF(YEAR,'1990-01-01',CURRENT_DATE),'1990-01-01',
      ?,?,'Dirección de demostración','Demo','Demo','Demo','Demo','00000','','Contacto de demostración',?,?)
      ON DUPLICATE KEY UPDATE id=id`,
    [`${names.join(' ')} (DEMO)`, ...names, `DEMO000000HDFXXX${suffix.slice(-2)}`, `DEMO000000${suffix}`, phone, email, email, phone]);
    const [[customer]] = await connection.execute('SELECT id FROM customers WHERE personal_email=?', [email]);
    if (!customer) throw new Error(`Colisión con el cliente de demostración ${suffix}.`);
    await connection.execute('INSERT IGNORE INTO customer_workshops(customer_id,workshop_id) VALUES (?,?)', [customer.id, workshopId]);

    await connection.execute(`INSERT INTO vehicles (vin,plate,version_id,color,mileage,status_id,workshop_id,created_by)
      VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,
    [vin, plate, versionIds[index % versionIds.length], colors[index % colors.length], 10000 + number * 750, status.id, workshopId, adminId]);
    const [[vehicle]] = await connection.execute('SELECT id FROM vehicles WHERE vin=? AND plate=?', [vin, plate]);
    if (!vehicle) throw new Error(`Colisión con el vehículo de demostración ${suffix}.`);
    await connection.execute(`INSERT INTO customer_vehicles(customer_id,vehicle_id,associated_by)
      VALUES (?,?,?) ON DUPLICATE KEY UPDATE vehicle_id=vehicle_id`, [customer.id, vehicle.id, adminId]);
    const [[owner]] = await connection.execute('SELECT customer_id FROM customer_vehicles WHERE vehicle_id=?', [vehicle.id]);
    if (owner?.customer_id !== customer.id) throw new Error(`El vehículo de demostración ${suffix} tiene otro propietario.`);
  }
}
