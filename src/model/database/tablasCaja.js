// Tablas del punto de venta (cobro en el local).
// Las usa actualizar.js para crearlas en bases existentes; database/schema.sql
// y database/migraciones/011-caja.sql tienen el mismo SQL.
//
//   cajas             una por turno de cada empleado (se abre con un monto inicial y se cierra con el arqueo)
//   caja_movimientos  ingresos y retiros de efectivo durante el turno
//   ventas            cada cobro hecho en la caja
//   venta_items       los productos de cada venta (con el precio y el costo de ese momento)

module.exports = {
  cajas: `CREATE TABLE IF NOT EXISTS cajas (
  id                 INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  usuario_id         INT UNSIGNED   NOT NULL COMMENT 'empleado que abrió la caja',
  estado             ENUM('abierta', 'cerrada') NOT NULL DEFAULT 'abierta',
  monto_inicial      DECIMAL(12, 2) NOT NULL DEFAULT 0 COMMENT 'efectivo con el que arranca el turno',
  efectivo_esperado  DECIMAL(12, 2) NULL COMMENT 'al cerrar: inicial + ventas en efectivo + ingresos - retiros',
  efectivo_contado   DECIMAL(12, 2) NULL COMMENT 'al cerrar: lo que contó el empleado',
  diferencia         DECIMAL(12, 2) NULL COMMENT 'contado - esperado (negativo: falta plata)',
  nota_cierre        VARCHAR(255)   NULL,
  abierta_en         DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cerrada_en         DATETIME       NULL,
  PRIMARY KEY (id),
  KEY idx_cajas_usuario (usuario_id, estado),
  KEY idx_cajas_fecha (abierta_en),
  CONSTRAINT fk_cajas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  caja_movimientos: `CREATE TABLE IF NOT EXISTS caja_movimientos (
  id         INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  caja_id    INT UNSIGNED   NOT NULL,
  tipo       ENUM('ingreso', 'retiro') NOT NULL,
  monto      DECIMAL(12, 2) NOT NULL,
  motivo     VARCHAR(120)   NOT NULL,
  creado_en  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_movimientos_caja (caja_id),
  CONSTRAINT fk_movimientos_caja FOREIGN KEY (caja_id) REFERENCES cajas (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  ventas: `CREATE TABLE IF NOT EXISTS ventas (
  id                  INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  caja_id             INT UNSIGNED      NOT NULL,
  usuario_id          INT UNSIGNED      NOT NULL COMMENT 'empleado que cobró',
  estado              ENUM('completada', 'anulada') NOT NULL DEFAULT 'completada',
  medio_pago          ENUM('efectivo', 'debito', 'credito', 'transferencia', 'qr') NOT NULL,
  unidades            SMALLINT UNSIGNED NOT NULL,
  mayorista           TINYINT(1)        NOT NULL DEFAULT 0 COMMENT '1: se cobró a precio por mayor (3 o más unidades)',
  subtotal_minorista  DECIMAL(12, 2)    NOT NULL COMMENT 'lo que hubiera salido a precio minorista',
  total               DECIMAL(12, 2)    NOT NULL,
  paga_con            DECIMAL(12, 2)    NULL COMMENT 'efectivo: con cuánto pagó el cliente',
  vuelto              DECIMAL(12, 2)    NULL,
  anulada_en          DATETIME          NULL,
  creado_en           DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ventas_caja (caja_id, estado),
  KEY idx_ventas_fecha (creado_en),
  CONSTRAINT fk_ventas_caja FOREIGN KEY (caja_id) REFERENCES cajas (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ventas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  venta_items: `CREATE TABLE IF NOT EXISTS venta_items (
  id               INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  venta_id         INT UNSIGNED      NOT NULL,
  producto_id      INT UNSIGNED      NULL COMMENT 'NULL si después se borró el producto',
  nombre           VARCHAR(150)      NOT NULL,
  codigo           VARCHAR(40)       NULL,
  cantidad         SMALLINT UNSIGNED NOT NULL,
  precio_unitario  DECIMAL(12, 2)    NOT NULL,
  costo_unitario   DECIMAL(12, 2)    NOT NULL DEFAULT 0 COMMENT 'solo lo ve el admin (ganancia)',
  subtotal         DECIMAL(12, 2)    NOT NULL,
  PRIMARY KEY (id),
  KEY idx_venta_items_venta (venta_id),
  KEY idx_venta_items_producto (producto_id),
  CONSTRAINT fk_venta_items_venta FOREIGN KEY (venta_id) REFERENCES ventas (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_venta_items_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};
