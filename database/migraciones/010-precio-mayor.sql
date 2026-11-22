-- 010 — Precio por mayor (Magic Tecno)
-- Agrega productos.precio_mayor: desde 3 unidades (iguales o surtidas)
-- todo el pedido se cobra a este precio. NULL = igual al minorista.
-- La app también la agrega sola al arrancar.
USE tienda_magictecno;
ALTER TABLE productos
  ADD COLUMN precio_mayor DECIMAL(12, 2) NULL COMMENT 'precio por mayor desde 3 unidades' AFTER precio,
  MODIFY nombre VARCHAR(150) NOT NULL;
ALTER TABLE pedido_items MODIFY nombre VARCHAR(150) NOT NULL;
