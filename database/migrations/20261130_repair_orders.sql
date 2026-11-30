CREATE TABLE IF NOT EXISTS repair_inspections (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  workshop_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  findings JSON NOT NULL,
  complaint VARCHAR(500) NOT NULL,
  notes VARCHAR(1000) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  order_created_at DATETIME NULL,
  ordered_by BIGINT UNSIGNED NULL,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (workshop_id) REFERENCES workshops(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (ordered_by) REFERENCES users(id),
  INDEX idx_repair_workshop (workshop_id, id)
);

INSERT IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code IN ('checklists.fill','orders.edit')
WHERE r.code IN ('SYSTEM_ADMIN','RECEPTIONIST');
