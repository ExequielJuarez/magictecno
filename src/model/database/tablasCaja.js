// Tablas del punto de venta (cobro en el local).
// Las usa actualizar.js para crearlas en bases existentes; database/schema.sql
// y database/migraciones/011-caja.sql tienen el mismo SQL.
//
//   cajas             una por turno de cada empleado (se abre con un monto inicial y se cierra con el arqueo)
//   caja_movimientos  ingresos y retiros de efectivo durante el turno
//   ventas            cada cobro hecho en la caja
//   venta_items       los productos de cada venta (con el precio y el costo de ese momento)
//   tarjetas          tarjetas de crédito / financieras con las que se cobra en cuotas
//   tarjeta_cuotas    el recargo (%) de cada cantidad de cuotas de cada tarjeta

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
  mayorista           TINYINT(1)        NOT NULL DEFAULT 0 COMMENT '1: el cajero cobró a precio por mayor',
  subtotal_minorista  DECIMAL(12, 2)    NOT NULL COMMENT 'lo que hubiera salido a precio minorista',
  descuento_pct       DECIMAL(5, 2)     NOT NULL DEFAULT 0,
  descuento           DECIMAL(12, 2)    NOT NULL DEFAULT 0 COMMENT 'importe descontado',
  tarjeta             VARCHAR(60)       NULL COMMENT 'crédito: tarjeta con la que pagó',
  cuotas              TINYINT UNSIGNED  NULL,
  recargo_pct         DECIMAL(6, 2)     NOT NULL DEFAULT 0,
  recargo             DECIMAL(12, 2)    NOT NULL DEFAULT 0 COMMENT 'importe del recargo por cuotas',
  comprobante         ENUM('recibo', 'factura') NOT NULL DEFAULT 'recibo',
  total               DECIMAL(12, 2)    NOT NULL COMMENT 'subtotal - descuento + recargo',
  paga_con            DECIMAL(12, 2)    NULL COMMENT 'efectivo: con cuánto pagó el cliente',
  vuelto              DECIMAL(12, 2)    NULL,
  anulada_en          DATETIME          NULL,
  editada_en          DATETIME          NULL COMMENT 'última vez que se cambió la forma de pago',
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
  producto_id      INT UNSIGNED      NULL COMMENT 'NULL: artículo genérico o producto borrado',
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

  tarjetas: `CREATE TABLE IF NOT EXISTS tarjetas (
  id         SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre     VARCHAR(60)       NOT NULL,
  activa     TINYINT(1)        NOT NULL DEFAULT 1,
  orden      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tarjetas_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  tarjeta_cuotas: `CREATE TABLE IF NOT EXISTS tarjeta_cuotas (
  tarjeta_id  SMALLINT UNSIGNED NOT NULL,
  cuotas      TINYINT UNSIGNED  NOT NULL,
  recargo     DECIMAL(6, 2)     NOT NULL DEFAULT 0 COMMENT 'porcentaje que se suma al total',
  PRIMARY KEY (tarjeta_id, cuotas),
  CONSTRAINT fk_tarjeta_cuotas_tarjeta FOREIGN KEY (tarjeta_id) REFERENCES tarjetas (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  clientes: `CREATE TABLE IF NOT EXISTS clientes (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  cliente_movimientos: `CREATE TABLE IF NOT EXISTS cliente_movimientos (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  proveedores: `CREATE TABLE IF NOT EXISTS proveedores (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};

// Columnas que se agregaron a ventas después (para bases que ya tenían la tabla)
Object.defineProperty(module.exports, "columnasVentas", {
  enumerable: false,
  value: {
    descuento_pct: "DECIMAL(5, 2) NOT NULL DEFAULT 0 AFTER subtotal_minorista",
    descuento: "DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER descuento_pct",
    tarjeta: "VARCHAR(60) NULL AFTER descuento",
    cuotas: "TINYINT UNSIGNED NULL AFTER tarjeta",
    recargo_pct: "DECIMAL(6, 2) NOT NULL DEFAULT 0 AFTER cuotas",
    recargo: "DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER recargo_pct",
    comprobante: "ENUM('recibo', 'factura') NOT NULL DEFAULT 'recibo' AFTER recargo",
    editada_en: "DATETIME NULL AFTER anulada_en",
  },
});

// Tarjetas con las que arranca el sistema (después se editan desde el panel).
// Recargo por cuotas: 1-2 sin recargo, 3-4 +10%, 5-8 +20%, 9-10 +30%, 11-12 +40%
Object.defineProperty(module.exports, "tarjetasIniciales", {
  enumerable: false,
  value: {
    nombres: ["Visa", "Mastercard", "Naranja", "Sol", "Única", "Sucrédito"],
    recargos: { 1: 0, 2: 0, 3: 10, 4: 10, 5: 20, 6: 20, 7: 20, 8: 20, 9: 30, 10: 30, 11: 40, 12: 40 },
  },
});
