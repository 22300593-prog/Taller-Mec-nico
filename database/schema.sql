SET NAMES utf8mb4;

CREATE TABLE roles (
  id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL
);

CREATE TABLE permissions (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL
);

CREATE TABLE role_permissions (
  role_id TINYINT UNSIGNED NOT NULL,
  permission_id SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
);

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  role_id TINYINT UNSIGNED NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id)
);

CREATE TABLE password_reset_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  status ENUM('PENDING','APPROVED','REJECTED','USED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  authorized_by BIGINT UNSIGNED NULL,
  authorized_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (requested_by) REFERENCES users(id),
  FOREIGN KEY (authorized_by) REFERENCES users(id)
);

CREATE TABLE audit_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(80) NULL,
  justification VARCHAR(500) NOT NULL,
  before_data JSON NULL,
  after_data JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_id) REFERENCES users(id)
);

INSERT INTO roles (code, name, description) VALUES
('SYSTEM_ADMIN', 'Administrador del Sistema', 'Administración del sistema y registro de clientes.'),
('RECEPTIONIST', 'Recepcionista', 'Registro y consulta de clientes.'),
('SECRETARY', 'Secretaria', 'Registro y consulta de clientes por taller.'),
('MECHANIC', 'Mecánico', 'Checklist, estatus y solicitud de refacciones.'),
('CLIENT', 'Cliente', 'Consulta sus vehículos y órdenes.');

INSERT INTO permissions (code, description) VALUES
('users.manage', 'Crear, editar, desactivar y asignar roles'),
('audit.view', 'Consultar la bitácora de seguridad'),
('password_reset.authorize', 'Autorizar recuperación de empleados'),
('orders.edit', 'Editar registros de órdenes'),
('checklists.fill', 'Completar listas de revisión'),
('orders.status.change', 'Cambiar estado de una orden'),
('parts.request', 'Solicitar refacciones'),
('orders.view_own', 'Consultar órdenes propias'),
('customers.register', 'Registrar y consultar clientes'),
('customers.manage', 'Administrar clientes, asociaciones y estatus'),
('workshops.manage', 'Administrar talleres'),
('customers.self_manage', 'Completar el propio expediente de cliente');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'SYSTEM_ADMIN';
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'customers.register' WHERE r.code = 'RECEPTIONIST';
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'customers.register' WHERE r.code = 'SECRETARY';
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'customers.self_manage' WHERE r.code = 'CLIENT';
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN ('checklists.fill','orders.status.change','parts.request') WHERE r.code = 'MECHANIC';
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'orders.view_own' WHERE r.code = 'CLIENT';

CREATE TABLE workshops (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  street VARCHAR(160) NOT NULL,
  neighborhood VARCHAR(120) NOT NULL,
  postal_code CHAR(5) NOT NULL,
  state VARCHAR(120) NOT NULL,
  municipality VARCHAR(120) NOT NULL,
  locality VARCHAR(120) NOT NULL,
  legal_name VARCHAR(180) NOT NULL,
  phone CHAR(10) NOT NULL,
  rfc CHAR(13) NOT NULL UNIQUE,
  contact_email VARCHAR(180) NOT NULL,
  photo_filename VARCHAR(80) NULL,
  status ENUM('ACTIVE','SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL UNIQUE,
  full_name VARCHAR(160) NOT NULL,
  first_names VARCHAR(120) NOT NULL,
  first_last_name VARCHAR(80) NOT NULL,
  second_last_name VARCHAR(80) NOT NULL,
  curp CHAR(18) NOT NULL UNIQUE,
  rfc CHAR(13) NOT NULL UNIQUE,
  alternate_contact VARCHAR(160) NOT NULL,
  age TINYINT UNSIGNED NOT NULL,
  birth_date DATE NOT NULL,
  personal_phone CHAR(10) NOT NULL UNIQUE,
  work_phone CHAR(10) NULL,
  personal_email VARCHAR(180) NOT NULL UNIQUE,
  work_email VARCHAR(180) NULL UNIQUE,
  street VARCHAR(160) NOT NULL,
  neighborhood VARCHAR(120) NOT NULL,
  municipality VARCHAR(120) NOT NULL,
  locality VARCHAR(120) NOT NULL,
  state VARCHAR(120) NOT NULL,
  postal_code CHAR(5) NOT NULL,
  password_hash VARCHAR(255) NULL,
  photo_filename VARCHAR(80) NOT NULL,
  additional_contact_name VARCHAR(160) NOT NULL,
  additional_contact_email VARCHAR(180) NOT NULL,
  additional_contact_phone CHAR(10) NOT NULL,
  status ENUM('ACTIVE','SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_customer_age CHECK (age <= 130),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Un cliente puede asociarse con varios talleres sin cambiar su registro base.
CREATE TABLE customer_workshops (
  customer_id BIGINT UNSIGNED NOT NULL,
  workshop_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id, workshop_id),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE RESTRICT
);

CREATE TABLE user_workshops (
  user_id BIGINT UNSIGNED NOT NULL,
  workshop_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, workshop_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (workshop_id) REFERENCES workshops(id) ON DELETE CASCADE
);

CREATE TABLE actividades_clientes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id BIGINT UNSIGNED NOT NULL,
  cliente_id BIGINT UNSIGNED NULL,
  taller_id BIGINT UNSIGNED NULL,
  accion VARCHAR(60) NOT NULL,
  descripcion VARCHAR(500) NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES users(id),
  FOREIGN KEY (cliente_id) REFERENCES customers(id),
  FOREIGN KEY (taller_id) REFERENCES workshops(id)
);

-- Caché por consulta: evita depender de Internet sin replicar SEPOMEX completo.
CREATE TABLE sepomex_cache (
  cache_key VARCHAR(255) PRIMARY KEY,
  cache_kind VARCHAR(40) NOT NULL,
  payload JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sepomex_cache_kind (cache_kind)
);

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
  UNIQUE KEY uq_customer_vehicle_owner (vehicle_id)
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
