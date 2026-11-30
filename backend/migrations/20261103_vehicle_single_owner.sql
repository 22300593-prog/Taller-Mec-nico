-- Aplicar una vez. No elimina ni reasigna asociaciones existentes.
-- Preflight informativo: cualquier fila requiere revisión manual antes de aplicar.
SELECT vehicle_id, COUNT(*) AS owner_count
FROM customer_vehicles GROUP BY vehicle_id HAVING COUNT(*) > 1;
-- MySQL valida todos los registros antes de publicar este ALTER atómico.
-- Si hay varios propietarios, falla con ER_DUP_ENTRY y conserva tabla y datos.
-- No usar IGNORE ni borrar asociaciones para resolver el conflicto.
ALTER TABLE customer_vehicles ADD UNIQUE KEY uq_customer_vehicle_owner (vehicle_id);
