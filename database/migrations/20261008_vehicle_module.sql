-- Catálogo local y vehículos; extensión incremental de Clientes y Talleres.
CREATE TABLE vehicle_brands (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE
);
CREATE TABLE vehicle_models (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  brand_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_vehicle_model (brand_id, name),
  FOREIGN KEY (brand_id) REFERENCES vehicle_brands(id)
);
CREATE TABLE vehicle_model_years (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  model_id BIGINT UNSIGNED NOT NULL,
  year SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_vehicle_year (model_id, year),
  CHECK (year BETWEEN 1886 AND 2100),
  FOREIGN KEY (model_id) REFERENCES vehicle_models(id)
);
CREATE TABLE vehicle_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  model_year_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  UNIQUE KEY uq_vehicle_version (model_year_id, name),
  FOREIGN KEY (model_year_id) REFERENCES vehicle_model_years(id)
);
CREATE TABLE vehicle_statuses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO vehicle_statuses(code,name) VALUES ('ACTIVE','ACTIVO'),('SUSPENDED','SUSPENDIDO');
CREATE TABLE vehicles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  vin VARCHAR(17) NOT NULL UNIQUE,
  plate VARCHAR(12) NOT NULL UNIQUE,
  version_id BIGINT UNSIGNED NOT NULL,
  color VARCHAR(60) NOT NULL,
  mileage BIGINT UNSIGNED NULL,
  status_id BIGINT UNSIGNED NOT NULL,
  workshop_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (version_id) REFERENCES vehicle_versions(id),
  FOREIGN KEY (status_id) REFERENCES vehicle_statuses(id),
  FOREIGN KEY (workshop_id) REFERENCES workshops(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  INDEX idx_vehicle_workshop (workshop_id)
);
CREATE TABLE customer_vehicles (
  customer_id BIGINT UNSIGNED NOT NULL,
  vehicle_id BIGINT UNSIGNED NOT NULL,
  associated_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id,vehicle_id),
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY (associated_by) REFERENCES users(id),
  INDEX idx_customer_vehicle (vehicle_id)
);
-- Se incluyen las marcas/modelos del ejemplo; años y versiones los configura el Administrador.
INSERT INTO vehicle_brands(name) VALUES ('VOLKSWAGEN'),('AUDI');
INSERT INTO vehicle_models(brand_id,name) SELECT id,'TIGUAN' FROM vehicle_brands WHERE name='VOLKSWAGEN';
INSERT INTO vehicle_models(brand_id,name) SELECT b.id,m.name FROM vehicle_brands b
JOIN (SELECT 'A3' name UNION ALL SELECT 'A4' UNION ALL SELECT 'A5' UNION ALL SELECT 'Q3' UNION ALL SELECT 'Q5') m
WHERE b.name='AUDI';
INSERT IGNORE INTO permissions(code,description) VALUES
('vehicles.view','Consultar vehículos por taller'),
('vehicles.register','Registrar vehículos de clientes activos'),
('vehicles.associate','Asociar vehículos a clientes activos'),
('vehicles.catalog.manage','Administrar catálogo de vehículos'),
('vehicles.status.manage','Administrar catálogo y estatus de vehículos'),
('customers.update','Actualizar clientes del alcance autorizado'),
('customers.workshop.associate','Asociar clientes a talleres autorizados');
INSERT IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.code='SYSTEM_ADMIN' AND p.code IN ('vehicles.view','vehicles.register','vehicles.associate','vehicles.catalog.manage','vehicles.status.manage','customers.update','customers.workshop.associate');
INSERT IGNORE INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.code='RECEPTIONIST' AND p.code IN ('vehicles.view','vehicles.register','vehicles.associate','customers.update','customers.workshop.associate');
