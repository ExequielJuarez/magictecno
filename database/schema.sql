-- ==========================================================
-- TIENDA — Estructura de la base de datos (MySQL 8 / MariaDB 10.5+)
--
-- Crea todas las tablas desde cero. Si ya existen, las borra antes.
-- Los datos de prueba están aparte, en datos-prueba.sql.
--
-- Uso:  npm run db:instalar      (usa los datos de conexión del .env)
--   o:  mysql -u root -p < database/schema.sql
-- ==========================================================

CREATE DATABASE IF NOT EXISTS tienda_magictecno
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE tienda_magictecno;

-- Acentos y ñ bien guardados aunque el cliente de MySQL no esté en UTF-8
SET NAMES utf8mb4;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS venta_items;
DROP TABLE IF EXISTS ventas;
DROP TABLE IF EXISTS caja_movimientos;
DROP TABLE IF EXISTS cajas;
DROP TABLE IF EXISTS contenido_inicio;
DROP TABLE IF EXISTS arrepentimientos;
DROP TABLE IF EXISTS notificaciones;
DROP TABLE IF EXISTS pedido_items;
DROP TABLE IF EXISTS pedidos;
DROP TABLE IF EXISTS favoritos;
DROP TABLE IF EXISTS especificaciones;
DROP TABLE IF EXISTS producto_imagenes;
DROP TABLE IF EXISTS producto_colores;
DROP TABLE IF EXISTS productos;
DROP TABLE IF EXISTS colores;
DROP TABLE IF EXISTS subcategorias;
DROP TABLE IF EXISTS categorias;
DROP TABLE IF EXISTS cupones;
DROP TABLE IF EXISTS usuarios;
SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------
-- usuarios: clientes, administradores y cajeros
-- password es NULL en cuentas creadas solo con Google
-- ----------------------------------------------------------
CREATE TABLE usuarios (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre          VARCHAR(40)  NOT NULL,
  apellido        VARCHAR(40)  NOT NULL DEFAULT '',
  email           VARCHAR(120) NOT NULL,
  telefono        VARCHAR(20)  NULL,
  password        CHAR(60)     NULL COMMENT 'hash bcrypt',
  google_id       VARCHAR(64)  NULL,
  rol             ENUM('cliente', 'admin', 'superadmin', 'cajero') NOT NULL DEFAULT 'cliente' COMMENT 'superadmin: además edita la página de inicio · cajero: solo cobra en la caja',
  newsletter      TINYINT(1)   NOT NULL DEFAULT 0,
  -- Datos guardados para completar el checkout (Mi cuenta → Mis datos)
  dni             VARCHAR(8)   NULL,
  calle           VARCHAR(90)  NULL,
  altura          VARCHAR(10)  NULL,
  piso            VARCHAR(20)  NULL,
  codigo_postal   CHAR(4)      NULL,
  ciudad          VARCHAR(80)  NULL,
  provincia       VARCHAR(60)  NULL,
  creado_en       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_email (email),
  UNIQUE KEY uq_usuarios_google (google_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- categorias y colores: tablas de referencia del catálogo
-- ----------------------------------------------------------
CREATE TABLE categorias (
  id      SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre  VARCHAR(60)       NOT NULL,
  slug    VARCHAR(60)       NOT NULL COMMENT 'para la URL: /categoria/bolsos-materos',
  orden   SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'orden en el menú',
  PRIMARY KEY (id),
  UNIQUE KEY uq_categorias_nombre (nombre),
  UNIQUE KEY uq_categorias_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- subcategorias: filtros propios de cada categoría (Remeras → Oversize, Boxy…)
CREATE TABLE subcategorias (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  categoria_id  SMALLINT UNSIGNED NOT NULL,
  nombre        VARCHAR(40)       NOT NULL,
  slug          VARCHAR(40)       NOT NULL,
  orden         SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_subcategorias_slug (categoria_id, slug),
  CONSTRAINT fk_subcategorias_categoria FOREIGN KEY (categoria_id) REFERENCES categorias (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE colores (
  id      SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  valor   VARCHAR(30)       NOT NULL COMMENT 'identificador usado en filtros, ej: negro',
  nombre  VARCHAR(40)       NOT NULL,
  hex     CHAR(7)           NOT NULL,
  orden   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_colores_valor (valor)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- productos: costo = lo que le cuesta a la tienda cada unidad
-- (se usa para calcular la ganancia)
-- ----------------------------------------------------------
CREATE TABLE productos (
  id              INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  nombre          VARCHAR(150)      NOT NULL,
  codigo_barras   VARCHAR(40)       NULL COMMENT 'EAN que lee el lector en la caja',
  categoria_id    SMALLINT UNSIGNED NOT NULL,
  subcategoria_id SMALLINT UNSIGNED NULL COMMENT 'opcional; si se borra la subcategoría queda en NULL',
  color_id        SMALLINT UNSIGNED NOT NULL,
  precio          DECIMAL(12, 2)    NOT NULL COMMENT 'precio minorista',
  precio_mayor    DECIMAL(12, 2)    NULL COMMENT 'precio por mayor: todo el pedido desde 3 unidades (NULL: igual al minorista)',
  costo           DECIMAL(12, 2)    NOT NULL DEFAULT 0,
  stock           INT UNSIGNED      NOT NULL DEFAULT 0,
  talles          VARCHAR(80)       NULL COMMENT 'talles en venta, ej: S,M,L,XL (NULL: sin talle)',
  etiqueta        VARCHAR(24)       NULL COMMENT 'Nuevo, Más vendido, etc.',
  resumen         VARCHAR(255)      NULL,
  descripcion     TEXT              NULL COMMENT 'párrafos separados por una línea en blanco',
  destacados      TEXT              NULL COMMENT 'un punto destacado por línea',
  creado_en       DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_productos_codigo_barras (codigo_barras),
  KEY idx_productos_categoria (categoria_id),
  KEY idx_productos_color (color_id),
  KEY idx_productos_subcategoria (subcategoria_id),
  CONSTRAINT fk_productos_categoria FOREIGN KEY (categoria_id) REFERENCES categorias (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_productos_color FOREIGN KEY (color_id) REFERENCES colores (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_productos_subcategoria FOREIGN KEY (subcategoria_id) REFERENCES subcategorias (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT ck_productos_precio CHECK (precio > 0),
  CONSTRAINT ck_productos_costo CHECK (costo >= 0 AND costo <= precio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- producto_imagenes: fotos de cada producto (hasta 8).
-- La de menor "orden" es la principal (la que sale en las tarjetas).
-- ----------------------------------------------------------
CREATE TABLE producto_imagenes (
  id           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  producto_id  INT UNSIGNED      NOT NULL,
  ruta         VARCHAR(255)      NOT NULL COMMENT 'ruta pública, ej: /img/productos/x.jpg',
  orden        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_imagenes_producto (producto_id, orden),
  CONSTRAINT fk_imagenes_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- producto_colores: colores en los que se vende cada producto
-- (el cliente elige uno en la ficha). productos.color_id guarda
-- el principal, que es el primero de esta lista.
-- ----------------------------------------------------------
CREATE TABLE producto_colores (
  producto_id  INT UNSIGNED      NOT NULL,
  color_id     SMALLINT UNSIGNED NOT NULL,
  orden        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (producto_id, color_id),
  KEY idx_producto_colores_color (color_id),
  CONSTRAINT fk_pcolores_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_pcolores_color FOREIGN KEY (color_id) REFERENCES colores (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- especificaciones: ficha técnica de cada producto (clave / valor)
-- ----------------------------------------------------------
CREATE TABLE especificaciones (
  id           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  producto_id  INT UNSIGNED      NOT NULL,
  clave        VARCHAR(60)       NOT NULL,
  valor        VARCHAR(120)      NOT NULL,
  orden        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_especificaciones_producto (producto_id),
  CONSTRAINT fk_especificaciones_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- favoritos: productos guardados por cada usuario
-- (los invitados los guardan en la sesión y pasan acá al iniciar sesión)
-- ----------------------------------------------------------
CREATE TABLE favoritos (
  usuario_id   INT UNSIGNED NOT NULL,
  producto_id  INT UNSIGNED NOT NULL,
  creado_en    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (usuario_id, producto_id),
  KEY idx_favoritos_producto (producto_id),
  CONSTRAINT fk_favoritos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_favoritos_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- cupones de descuento (porcentaje: 0.10 = 10%)
-- ----------------------------------------------------------
CREATE TABLE cupones (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  codigo          VARCHAR(30)   NOT NULL,
  descripcion     VARCHAR(120)  NOT NULL,
  porcentaje      DECIMAL(5, 4) NOT NULL,
  activo          TINYINT(1)    NOT NULL DEFAULT 1,
  vence_en        DATETIME      NULL,
  creado_en       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cupones_codigo (codigo),
  CONSTRAINT ck_cupones_porcentaje CHECK (porcentaje > 0 AND porcentaje < 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- pedidos: el id es el número de pedido (arranca en 1001)
-- Los importes se guardan al momento de la compra, así la
-- ganancia histórica no cambia si después se edita un producto.
-- ganancia = subtotal - descuento - costo (no incluye el envío)
-- ----------------------------------------------------------
CREATE TABLE pedidos (
  id              INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  usuario_id      INT UNSIGNED   NULL COMMENT 'NULL si compró como invitado',
  cliente         VARCHAR(90)    NOT NULL,
  email           VARCHAR(120)   NULL,
  telefono        VARCHAR(20)    NULL,
  dni             VARCHAR(8)     NULL,
  entrega         ENUM('domicilio', 'retiro') NOT NULL DEFAULT 'domicilio',
  calle           VARCHAR(90)    NULL,
  altura          VARCHAR(10)    NULL,
  piso            VARCHAR(20)    NULL,
  codigo_postal   CHAR(4)        NULL,
  ciudad          VARCHAR(80)    NULL,
  provincia       VARCHAR(60)    NULL,
  notas           VARCHAR(300)   NULL,
  facturacion     ENUM('consumidor', 'facturaA') NOT NULL DEFAULT 'consumidor',
  cuit            VARCHAR(13)    NULL,
  razon_social    VARCHAR(120)   NULL,
  medio_pago      ENUM('tarjeta', 'transferencia') NOT NULL DEFAULT 'tarjeta',
  cupon_codigo    VARCHAR(30)    NULL,
  estado          ENUM('pendiente', 'pagado', 'enviado', 'entregado', 'cancelado') NOT NULL DEFAULT 'pendiente',
  -- Cobro (Mercado Pago para tarjetas; transferencia la confirma el admin)
  pago_estado     ENUM('pendiente', 'aprobado', 'rechazado', 'reembolsado') NOT NULL DEFAULT 'pendiente',
  pago_id         VARCHAR(40)    NULL COMMENT 'id del pago en Mercado Pago',
  pago_detalle    VARCHAR(120)   NULL COMMENT 'ej: Visa terminada en 4242 · 3 cuotas',
  pagado_en       DATETIME       NULL,
  subtotal        DECIMAL(12, 2) NOT NULL DEFAULT 0,
  descuento       DECIMAL(12, 2) NOT NULL DEFAULT 0,
  envio           DECIMAL(12, 2) NOT NULL DEFAULT 0,
  total           DECIMAL(12, 2) NOT NULL DEFAULT 0,
  costo           DECIMAL(12, 2) NOT NULL DEFAULT 0,
  ganancia        DECIMAL(12, 2) NOT NULL DEFAULT 0,
  creado_en       DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en  DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pedidos_usuario (usuario_id),
  KEY idx_pedidos_estado (estado),
  KEY idx_pedidos_pago (pago_id),
  KEY idx_pedidos_fecha (creado_en),
  CONSTRAINT fk_pedidos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=1001 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- pedido_items: renglones de cada pedido
-- nombre/precio/costo se copian del producto al comprar;
-- si el producto se borra, producto_id queda en NULL
-- ----------------------------------------------------------
CREATE TABLE pedido_items (
  id           INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  pedido_id    INT UNSIGNED      NOT NULL,
  producto_id  INT UNSIGNED      NULL,
  nombre       VARCHAR(150)      NOT NULL,
  color        VARCHAR(40)       NULL,
  talle        VARCHAR(10)       NULL,
  precio       DECIMAL(12, 2)    NOT NULL,
  costo        DECIMAL(12, 2)    NOT NULL DEFAULT 0,
  cantidad     SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_items_pedido (pedido_id),
  KEY idx_items_producto (producto_id),
  CONSTRAINT fk_items_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_items_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT ck_items_cantidad CHECK (cantidad > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- notificaciones: avisos para los administradores
-- (compra nueva, producto con poco stock). leida es compartida
-- entre todos los admins de la tienda.
-- ----------------------------------------------------------
CREATE TABLE notificaciones (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  tipo        ENUM('pedido', 'stock') NOT NULL DEFAULT 'pedido',
  titulo      VARCHAR(120)  NOT NULL,
  mensaje     VARCHAR(255)  NULL,
  url         VARCHAR(255)  NULL COMMENT 'a dónde lleva el aviso, ej: /admin/pedidos?q=1081',
  pedido_id   INT UNSIGNED  NULL,
  producto_id INT UNSIGNED  NULL,
  leida       TINYINT(1)    NOT NULL DEFAULT 0,
  creado_en   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notificaciones_leida (leida, creado_en),
  CONSTRAINT fk_notificaciones_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_notificaciones_producto FOREIGN KEY (producto_id) REFERENCES productos (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- contenido_inicio: textos e imágenes de la página de inicio que
-- se editan desde el panel (Admin → Inicio). Una sola fila (id 1).
-- datos guarda el contenido en JSON; lo que falte se completa con
-- el original de src/data/inicioEditable.js
-- ----------------------------------------------------------
CREATE TABLE contenido_inicio (
  id             TINYINT UNSIGNED NOT NULL DEFAULT 1,
  datos          LONGTEXT     NOT NULL COMMENT 'JSON con el contenido editado',
  usuario_id     INT UNSIGNED NULL COMMENT 'último admin que lo modificó',
  actualizado_en DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_contenido_inicio_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- arrepentimientos: pedidos del "Botón de arrepentimiento"
-- (Res. 424/2020 SCI). El cliente cancela una compra dentro de
-- los 10 días y recibe un código de identificación.
-- ----------------------------------------------------------
CREATE TABLE arrepentimientos (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  codigo         VARCHAR(20)   NOT NULL COMMENT 'código que recibe el cliente, ej: ARR-7K2Q9M',
  usuario_id     INT UNSIGNED  NULL,
  pedido_id      INT UNSIGNED  NULL COMMENT 'el pedido, si el número y el email coinciden',
  numero_pedido  VARCHAR(20)   NOT NULL COMMENT 'el número que escribió el cliente',
  nombre         VARCHAR(90)   NOT NULL,
  email          VARCHAR(120)  NOT NULL,
  telefono       VARCHAR(20)   NULL,
  motivo         VARCHAR(500)  NULL,
  estado         ENUM('recibida', 'resuelta') NOT NULL DEFAULT 'recibida',
  resuelta_en    DATETIME      NULL,
  creado_en      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_arrepentimientos_codigo (codigo),
  KEY idx_arrepentimientos_estado (estado, creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- Caja (cobro en el local): turnos de cada empleado, movimientos
-- de efectivo, ventas y sus productos
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS cajas (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS caja_movimientos (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ventas (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS venta_items (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

-- Clientes (cuenta corriente a mano) y proveedores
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
