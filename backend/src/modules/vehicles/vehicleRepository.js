const columns = `v.id,v.vin,v.plate,b.id brandId,m.id modelId,my.id yearId,ver.id versionId,b.name brand,m.name model,my.year,
  ver.name version,v.color,v.mileage,s.code status,s.name statusName,v.status_id statusId,
  v.workshop_id workshopId,w.name workshop, v.created_at createdAt`;
const joins = `FROM vehicles v JOIN vehicle_versions ver ON ver.id=v.version_id
  JOIN vehicle_model_years my ON my.id=ver.model_year_id JOIN vehicle_models m ON m.id=my.model_id
  JOIN vehicle_brands b ON b.id=m.brand_id JOIN vehicle_statuses s ON s.id=v.status_id
  JOIN workshops w ON w.id=v.workshop_id`;

/** Persistencia parametrizada; la autorización y reglas de alta viven en VehicleFacade. */
export class VehicleRepository {
  constructor(db) { this.db = db; }

  async transaction(work) {
    const connection = await this.db.getConnection();
    try { await connection.beginTransaction(); const result = await work(connection); await connection.commit(); return result; }
    catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }

  async catalog(kind, parentId) {
    const queries = {
      brands: ['SELECT id,name FROM vehicle_brands ORDER BY name', []],
      models: ['SELECT id,name FROM vehicle_models WHERE brand_id=? ORDER BY name', [parentId]],
      years: ['SELECT id,year FROM vehicle_model_years WHERE model_id=? ORDER BY year DESC', [parentId]],
      versions: ['SELECT id,name FROM vehicle_versions WHERE model_year_id=? ORDER BY name', [parentId]],
      statuses: ['SELECT id,code,name,enabled FROM vehicle_statuses ORDER BY name', []]
    };
    const [rows] = await this.db.execute(...queries[kind]);
    return rows;
  }

  async page(filters, user) {
    const clauses = ['1=1']; const params = [];
    if (user.roleCode !== 'SYSTEM_ADMIN') {
      clauses.push('EXISTS(SELECT 1 FROM user_workshops uw WHERE uw.workshop_id=v.workshop_id AND uw.user_id=?)'); params.push(user.id);
    }
    const customerScope = user.roleCode === 'SYSTEM_ADMIN' ? '' : ' AND EXISTS(SELECT 1 FROM customer_workshops pcw WHERE pcw.customer_id=c.id AND pcw.workshop_id=v.workshop_id)';
    if (filters.search) {
      const identifier = filters.search.replace(/[\s-]/g, '');
      const identifierClause = identifier ? `(UPPER(REPLACE(REPLACE(v.vin,' ',''),'-','')) LIKE ? OR UPPER(REPLACE(REPLACE(v.plate,' ',''),'-','')) LIKE ?) OR ` : '';
      clauses.push(`(${identifierClause}b.name LIKE ? OR m.name LIKE ? OR EXISTS(
        SELECT 1 FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope} AND c.full_name LIKE ?))`);
      if (identifier) params.push(...Array(2).fill(`%${identifier}%`));
      params.push(...Array(3).fill(`%${filters.search}%`));
    }
    for (const [key, column] of [['statusId', 'v.status_id'], ['workshopId', 'v.workshop_id'], ['brandId', 'b.id']]) {
      if (filters[key]) { clauses.push(`${column}=?`); params.push(filters[key]); }
    }
    if (filters.customerId) { clauses.push('EXISTS(SELECT 1 FROM customer_vehicles cv WHERE cv.vehicle_id=v.id AND cv.customer_id=?)'); params.push(filters.customerId); }
    // Las opciones existentes solo se ofrecen si comparten taller y no tienen propietario.
    if (filters.eligibleCustomerId) {
      clauses.push(`s.code='ACTIVE' AND w.status='ACTIVE' AND w.active=1 AND EXISTS(SELECT 1 FROM customer_workshops cw WHERE cw.customer_id=? AND cw.workshop_id=v.workshop_id)
        AND NOT EXISTS(SELECT 1 FROM customer_vehicles cv WHERE cv.vehicle_id=v.id)`);
      params.push(filters.eligibleCustomerId);
    }
    const where = clauses.join(' AND ');
    const [count] = await this.db.execute(`SELECT COUNT(*) total ${joins} WHERE ${where}`, params);
    const orders = { plate: 'v.plate', brand: 'b.name', year: 'my.year', createdAt: 'v.created_at', vin: 'v.vin' };
    const direction = filters.sort === 'desc' ? 'DESC' : 'ASC';
    const [items] = await this.db.execute(`SELECT ${columns},
      (SELECT GROUP_CONCAT(c.full_name ORDER BY c.full_name SEPARATOR ', ') FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope}) customers,
      (SELECT c.id FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope} LIMIT 1) customerId,
      (SELECT c.first_names FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope} LIMIT 1) customerFirstNames,
      (SELECT c.first_last_name FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope} LIMIT 1) customerFirstLastName,
      (SELECT c.second_last_name FROM customer_vehicles cv JOIN customers c ON c.id=cv.customer_id WHERE cv.vehicle_id=v.id${customerScope} LIMIT 1) customerSecondLastName
      ${joins} WHERE ${where} ORDER BY ${orders[filters.orderBy]} ${direction},v.id ${direction} LIMIT ? OFFSET ?`,
    [...params, filters.limit, (filters.page - 1) * filters.limit]);
    return { items, pagination: { page: filters.page, limit: filters.limit, total: count[0].total, pages: Math.ceil(count[0].total / filters.limit) } };
  }

  async findCustomer(connection, id) {
    const [rows] = await connection.execute('SELECT id,full_name fullName,status,personal_email personalEmail,personal_phone personalPhone FROM customers WHERE id=? FOR UPDATE', [id]);
    return rows[0];
  }

  async customerAllowed(connection, id, user) {
    if (user.roleCode === 'SYSTEM_ADMIN') return true;
    const [rows] = await connection.execute(`SELECT 1 FROM customer_workshops cw JOIN user_workshops uw ON uw.workshop_id=cw.workshop_id WHERE cw.customer_id=? AND uw.user_id=? LIMIT 1`, [id, user.id]);
    return rows.length > 0;
  }

  async workshopAllowed(connection, customerId, workshopId, user) {
    const [rows] = await connection.execute(`SELECT w.id FROM workshops w JOIN customer_workshops cw ON cw.workshop_id=w.id
      WHERE cw.customer_id=? AND w.id=? AND w.status='ACTIVE' AND w.active=1
      AND (?='SYSTEM_ADMIN' OR EXISTS(SELECT 1 FROM user_workshops uw WHERE uw.workshop_id=w.id AND uw.user_id=?)) FOR UPDATE`,
    [customerId, workshopId, user.roleCode, user.id]);
    return rows.length > 0;
  }

  async identifierConflicts(connection, vehicle) {
    const [rows] = await connection.execute(`SELECT v.id,cv.customer_id customerId FROM vehicles v
      LEFT JOIN customer_vehicles cv ON cv.vehicle_id=v.id WHERE v.vin=? OR v.plate=?`, [vehicle.vin, vehicle.plate]);
    return rows;
  }

  async owners(connection, vehicleId) {
    const [rows] = await connection.execute('SELECT customer_id customerId FROM customer_vehicles WHERE vehicle_id=? FOR UPDATE', [vehicleId]);
    return rows;
  }

  async insert(connection, vehicle, user) {
    const [result] = await connection.execute(`INSERT INTO vehicles(vin,plate,version_id,color,mileage,status_id,workshop_id,created_by)
      SELECT ?,?,?,?,?,s.id,?,? FROM vehicle_statuses s WHERE s.code='ACTIVE' AND s.enabled=1`,
    [vehicle.vin, vehicle.plate, vehicle.versionId, vehicle.color, vehicle.mileage, vehicle.workshopId, user.id]);
    return result.insertId;
  }

  async associate(connection, vehicleId, customerId, user) {
    await connection.execute('INSERT INTO customer_vehicles(customer_id,vehicle_id,associated_by) VALUES(?,?,?)', [customerId, vehicleId, user.id]);
  }

  async log(connection, user, action, vehicleId, customerId, workshopId, description, entityType = 'VEHICLE') {
    await connection.execute(`INSERT INTO audit_log(actor_id,action,entity_type,entity_id,justification,after_data) VALUES(?,?,?,?,?,?)`,
    [user.id, action, entityType, String(vehicleId), description, JSON.stringify({ entityId: vehicleId, customerId, workshopId })]);
  }
}
