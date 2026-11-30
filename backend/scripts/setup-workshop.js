import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { db } from '../src/db.js';

import { prepareSchema, seedWorkshops, seedCatalog, seedDemo } from '../src/workshopSetup.js';

const schemaOnly = process.argv.includes('--schema-only');
const railway = process.argv.includes('--railway');
const resetAdmin = process.argv.includes('--update-admin');
const includeDemo = process.argv.includes('--demo');
const email = process.env.INITIAL_SYSTEM_ADMIN_EMAIL || process.env.INITIAL_BOSS_EMAIL || 'jefe@talleroro.local';
const password = process.env.INITIAL_BOSS_PASSWORD;
let connection;
let pool = db;

try {
  if (schemaOnly && (resetAdmin || includeDemo)) throw new Error('Usa --schema-only sin opciones de datos o contraseña.');
  if (railway) {
    const url = process.env.MYSQL_PUBLIC_URL;
    if (!url) throw new Error('Falta MYSQL_PUBLIC_URL del servicio MySQL de Railway.');
    const endpoint = new URL(url);
    if (endpoint.protocol !== 'mysql:' || !endpoint.hostname || endpoint.pathname.length <= 1) {
      throw new Error('MYSQL_PUBLIC_URL debe identificar el servidor MySQL y su base de datos.');
    }
    pool = mysql.createPool(url);
  }
  if (resetAdmin && (!password || Buffer.byteLength(password, 'utf8') < 12 || Buffer.byteLength(password, 'utf8') > 72)) {
    throw new Error('Define INITIAL_BOSS_PASSWORD con entre 12 y 72 bytes.');
  }
  connection = await pool.getConnection();
  await prepareSchema(connection);
  if (schemaOnly) {
    console.log('Esquema de Vehículos y Órdenes actualizado.');
  } else {
    await connection.beginTransaction();
    if (resetAdmin) {
      const hash = await bcrypt.hash(password, 12);
      const [[existingAdmin]] = await connection.execute(`SELECT u.id,r.code FROM users u JOIN roles r ON r.id=u.role_id
        WHERE u.email=? FOR UPDATE`, [email]);
      if (existingAdmin && existingAdmin.code !== 'SYSTEM_ADMIN') throw new Error('El correo indicado pertenece a un usuario que no es administrador.');
      if (existingAdmin) {
        await connection.execute('UPDATE users SET password_hash=? WHERE id=?', [hash, existingAdmin.id]);
      } else {
        await connection.execute(`INSERT INTO users(full_name,email,password_hash,role_id)
          SELECT 'Administrador del Sistema',?,?,id FROM roles WHERE code='SYSTEM_ADMIN'`, [email, hash]);
      }
    }
    const workshopIds = await seedWorkshops(connection);
    const versionIds = await seedCatalog(connection);
    if (includeDemo) {
      const [[admin]] = await connection.execute(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
        WHERE u.email=? AND u.active=1 AND r.code='SYSTEM_ADMIN'`, [email]);
      if (!admin) throw new Error('Primero crea o configura la cuenta de administración.');
      await seedDemo(connection, admin.id, workshopIds, versionIds);
    }
    await connection.commit();
    console.log(includeDemo ? 'Catálogo, dos talleres y 50 pares cliente–vehículo listos.' : 'Catálogo y dos talleres listos.');
  }
} catch (error) {
  if (connection) await connection.rollback();
  console.error('No se pudo completar la configuración:', error.code || error.message);
  process.exitCode = 1;
} finally {
  connection?.release();
  if (pool !== db) await pool.end();
  await db.end();
}
