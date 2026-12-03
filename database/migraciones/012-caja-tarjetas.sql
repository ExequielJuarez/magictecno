-- Caja: cobro con tarjeta en cuotas (con recargo), descuento, comprobante y artículos genéricos.
-- (La app lo hace sola al arrancar: este archivo es para aplicarlo a mano.)
ALTER TABLE ventas
  ADD COLUMN descuento_pct DECIMAL(5, 2) NOT NULL DEFAULT 0 AFTER subtotal_minorista,
  ADD COLUMN descuento DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER descuento_pct,
  ADD COLUMN tarjeta VARCHAR(60) NULL AFTER descuento,
  ADD COLUMN cuotas TINYINT UNSIGNED NULL AFTER tarjeta,
  ADD COLUMN recargo_pct DECIMAL(6, 2) NOT NULL DEFAULT 0 AFTER cuotas,
  ADD COLUMN recargo DECIMAL(12, 2) NOT NULL DEFAULT 0 AFTER recargo_pct,
  ADD COLUMN comprobante ENUM('recibo', 'factura') NOT NULL DEFAULT 'recibo' AFTER recargo,
  ADD COLUMN editada_en DATETIME NULL AFTER anulada_en;

CREATE TABLE IF NOT EXISTS tarjetas (
  id         SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre     VARCHAR(60)       NOT NULL,
  activa     TINYINT(1)        NOT NULL DEFAULT 1,
  orden      SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tarjetas_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tarjeta_cuotas (
  tarjeta_id  SMALLINT UNSIGNED NOT NULL,
  cuotas      TINYINT UNSIGNED  NOT NULL,
  recargo     DECIMAL(6, 2)     NOT NULL DEFAULT 0 COMMENT 'porcentaje que se suma al total',
  PRIMARY KEY (tarjeta_id, cuotas),
  CONSTRAINT fk_tarjeta_cuotas_tarjeta FOREIGN KEY (tarjeta_id) REFERENCES tarjetas (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tarjetas de crédito con el recargo de cada cantidad de cuotas (se editan en Panel → Cajas → Tarjetas y cuotas)
INSERT INTO tarjetas (id, nombre, orden) VALUES
  (1, 'Visa', 0),
  (2, 'Mastercard', 1),
  (3, 'Naranja', 2),
  (4, 'Sol', 3),
  (5, 'Única', 4),
  (6, 'Sucrédito', 5);
INSERT INTO tarjeta_cuotas (tarjeta_id, cuotas, recargo) VALUES
  (1, 1, 0), (1, 2, 0), (1, 3, 10), (1, 4, 10), (1, 5, 20), (1, 6, 20), (1, 7, 20), (1, 8, 20), (1, 9, 30), (1, 10, 30), (1, 11, 40), (1, 12, 40),
  (2, 1, 0), (2, 2, 0), (2, 3, 10), (2, 4, 10), (2, 5, 20), (2, 6, 20), (2, 7, 20), (2, 8, 20), (2, 9, 30), (2, 10, 30), (2, 11, 40), (2, 12, 40),
  (3, 1, 0), (3, 2, 0), (3, 3, 10), (3, 4, 10), (3, 5, 20), (3, 6, 20), (3, 7, 20), (3, 8, 20), (3, 9, 30), (3, 10, 30), (3, 11, 40), (3, 12, 40),
  (4, 1, 0), (4, 2, 0), (4, 3, 10), (4, 4, 10), (4, 5, 20), (4, 6, 20), (4, 7, 20), (4, 8, 20), (4, 9, 30), (4, 10, 30), (4, 11, 40), (4, 12, 40),
  (5, 1, 0), (5, 2, 0), (5, 3, 10), (5, 4, 10), (5, 5, 20), (5, 6, 20), (5, 7, 20), (5, 8, 20), (5, 9, 30), (5, 10, 30), (5, 11, 40), (5, 12, 40),
  (6, 1, 0), (6, 2, 0), (6, 3, 10), (6, 4, 10), (6, 5, 20), (6, 6, 20), (6, 7, 20), (6, 8, 20), (6, 9, 30), (6, 10, 30), (6, 11, 40), (6, 12, 40);
