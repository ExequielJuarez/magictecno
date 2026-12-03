-- Clientes (con cuenta corriente anotada a mano) y proveedores de la caja.
-- El servidor las crea solo al arrancar (actualizar.js); esto es por si se hace a mano.

CREATE TABLE IF NOT EXISTS clientes (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  nombre         VARCHAR(120)  NOT NULL,
  documento      VARCHAR(20)   NULL COMMENT 'DNI o CUIT',
  calle          VARCHAR(120)  NULL,
  numero         VARCHAR(10)   NULL,
  localidad      VARCHAR(80)   NULL,
  provincia      VARCHAR(80)   NULL,
  codigo_postal  VARCHAR(10)   NULL,
  celular        VARCHAR(30)   NULL,
  telefono       VARCHAR(30)   NULL,
  email          VARCHAR(120)  NULL,
  nota           VARCHAR(500)  NULL,
  creado_en      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_clientes_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cliente_movimientos (
  id          INT UNSIGNED          NOT NULL AUTO_INCREMENT,
  cliente_id  INT UNSIGNED          NOT NULL,
  tipo        ENUM('deuda', 'pago') NOT NULL COMMENT 'deuda: lo que se lleva sin pagar · pago: lo que va pagando',
  monto       DECIMAL(12, 2)        NOT NULL,
  detalle     VARCHAR(200)          NULL,
  usuario_id  INT UNSIGNED          NULL,
  creado_en   DATETIME              NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cliente_mov_cliente (cliente_id, creado_en),
  CONSTRAINT fk_cliente_mov_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_cliente_mov_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proveedores (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  nombre         VARCHAR(120)  NOT NULL,
  documento      VARCHAR(20)   NULL COMMENT 'CUIT',
  calle          VARCHAR(120)  NULL,
  numero         VARCHAR(10)   NULL,
  localidad      VARCHAR(80)   NULL,
  provincia      VARCHAR(80)   NULL,
  codigo_postal  VARCHAR(10)   NULL,
  celular        VARCHAR(30)   NULL,
  telefono       VARCHAR(30)   NULL,
  email          VARCHAR(120)  NULL,
  nota           VARCHAR(500)  NULL,
  creado_en      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_proveedores_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
