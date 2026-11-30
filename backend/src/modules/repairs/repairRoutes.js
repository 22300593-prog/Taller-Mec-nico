import { Router } from 'express';
import { authenticate, allow, allowRoles } from '../../auth.js';
import { fail } from '../../shared/customerValidation.js';
import { positiveId } from '../vehicles/vehicleFacade.js';

const inspectionItems = ['Cambio de balatas', 'Discos y líquido de frenos', 'Cambio de aceite y filtro', 'Llantas y alineación', 'Luces', 'Batería', 'Suspensión'];
const outcomes = ['Sin trabajo necesario', 'Requiere atención', 'Trabajo realizado', 'No revisado'];
const workshopScope = (alias) => `(?='SYSTEM_ADMIN' OR EXISTS (
  SELECT 1 FROM user_workshops uw WHERE uw.workshop_id=${alias}.workshop_id AND uw.user_id=?
))`;
const scopeValues = (user) => [user.roleCode, user.id];

export function repairRoutes(db) {
  const router = Router();
  router.use(authenticate, allowRoles('SYSTEM_ADMIN', 'RECEPTIONIST', 'MECHANIC'));
  const handle = (work) => async (req, res, next) => {
    try { await work(req, res); }
    catch (error) {
      if (error.statusCode) return res.status(error.statusCode).json({ message: error.message });
      next(error);
    }
  };

  router.get('/options', allow('checklists.fill'), handle(async (req, res) => {
    const search = String(req.query.search ?? '').trim().slice(0, 100);
    const [vehicles] = await db.execute(`SELECT v.id,v.plate,v.vin,c.full_name customer,w.name workshop
      FROM vehicles v JOIN vehicle_statuses s ON s.id=v.status_id
      JOIN customer_vehicles cv ON cv.vehicle_id=v.id JOIN customers c ON c.id=cv.customer_id
      JOIN workshops w ON w.id=v.workshop_id
      JOIN customer_workshops cw ON cw.customer_id=c.id AND cw.workshop_id=w.id
      WHERE s.code='ACTIVE' AND c.status='ACTIVE' AND w.active=1 AND w.status='ACTIVE'
        AND ${workshopScope('v')} AND (v.plate LIKE ? OR v.vin LIKE ? OR c.full_name LIKE ?)
      ORDER BY v.plate LIMIT 50`, [...scopeValues(req.user), ...Array(3).fill(`%${search}%`)]);
    res.json({ vehicles, inspectionItems, outcomes });
  }));

  for (const [route, permission, generated] of [
    ['/checklists', 'checklists.fill', false],
    ['/orders', 'orders.edit', true]
  ]) {
    router.get(route, allow(permission), handle(async (req, res) => {
      const before = positiveId(req.query.before ?? Number.MAX_SAFE_INTEGER, 'El folio');
      const [rows] = await db.execute(`SELECT i.id,i.findings,i.complaint,i.notes,i.created_at createdAt,
        i.order_created_at orderCreatedAt,v.plate,c.full_name customer,w.name workshop
        FROM repair_inspections i JOIN vehicles v ON v.id=i.vehicle_id
        JOIN customers c ON c.id=i.customer_id JOIN workshops w ON w.id=i.workshop_id
        WHERE i.order_created_at IS ${generated ? 'NOT NULL' : 'NULL'}
          AND i.id<? AND ${workshopScope('i')} ORDER BY i.id DESC LIMIT 26`, [before, ...scopeValues(req.user)]);
      const items = rows.slice(0, 25);
      res.json({ items, next: rows.length > items.length ? items.at(-1).id : null });
    }));
  }

  router.post('/checklists', allow('checklists.fill'), handle(async (req, res) => {
    const vehicleId = positiveId(req.body.vehicleId, 'El vehículo');
    const complaint = typeof req.body.complaint === 'string' ? req.body.complaint.trim() : '';
    if (!complaint || complaint.length > 500) fail('El motivo de ingreso es obligatorio y admite hasta 500 caracteres.');
    if (req.body.notes != null && typeof req.body.notes !== 'string') fail('Las observaciones deben ser texto.');
    const notes = req.body.notes?.trim() ?? '';
    if (notes.length > 1000) fail('Las observaciones exceden 1000 caracteres.');
    const findings = inspectionItems.map((item) => {
      const outcome = req.body.findings?.[item];
      if (!outcomes.includes(outcome)) fail(`Selecciona un resultado para ${item}.`);
      return { item, outcome };
    });
    const [result] = await db.execute(`INSERT INTO repair_inspections
      (vehicle_id,customer_id,workshop_id,created_by,findings,complaint,notes)
      SELECT v.id,c.id,w.id,?,?,?,? FROM vehicles v
      JOIN customer_vehicles cv ON cv.vehicle_id=v.id JOIN customers c ON c.id=cv.customer_id
      JOIN workshops w ON w.id=v.workshop_id JOIN vehicle_statuses s ON s.id=v.status_id
      JOIN customer_workshops cw ON cw.customer_id=c.id AND cw.workshop_id=w.id
      WHERE v.id=? AND s.code='ACTIVE' AND c.status='ACTIVE' AND w.active=1 AND w.status='ACTIVE'
        AND ${workshopScope('v')}`, [req.user.id, JSON.stringify(findings), complaint, notes, vehicleId, ...scopeValues(req.user)]);
    if (!result.affectedRows) fail('Vehículo no disponible para este taller.', 404);
    res.status(201).json({ id: result.insertId, message: 'Checklist guardado.' });
  }));

  router.post('/checklists/:id/order', allow('orders.edit'), handle(async (req, res) => {
    const id = positiveId(req.params.id, 'El checklist');
    await db.execute(`UPDATE repair_inspections i SET order_created_at=NOW(),ordered_by=?
      WHERE i.id=? AND i.order_created_at IS NULL AND ${workshopScope('i')}`, [req.user.id, id, ...scopeValues(req.user)]);
    const [[order]] = await db.execute(`SELECT i.id FROM repair_inspections i
      WHERE i.id=? AND i.order_created_at IS NOT NULL AND ${workshopScope('i')}`, [id, ...scopeValues(req.user)]);
    if (!order) fail('Checklist no disponible en tus talleres.', 404);
    res.json({ id: order.id, message: `Orden de reparación #${order.id} generada.` });
  }));

  return router;
}
