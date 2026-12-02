module.exports = (sequelize, DataTypes) => {
  const Producto = sequelize.define(
    "Producto",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      nombre: { type: DataTypes.STRING(150), allowNull: false },
      // Código de barras (EAN) que lee el lector en la caja
      codigoBarras: { type: DataTypes.STRING(40), allowNull: true, unique: true, field: "codigo_barras" },
      categoriaId: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      subcategoriaId: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      colorId: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      precio: { type: DataTypes.DECIMAL(12, 2), allowNull: false, validate: { min: 0.01 } },
      // Precio por mayor: se aplica a todo el pedido desde 3 unidades (iguales o surtidas)
      precioMayor: { type: DataTypes.DECIMAL(12, 2), allowNull: true, field: "precio_mayor" },
      costo: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0, validate: { min: 0 } },
      stock: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      talles: DataTypes.STRING(80), // "S,M,L,XL" (vacío: prenda sin talle, ej. una gorra)
      etiqueta: DataTypes.STRING(24),
      resumen: DataTypes.STRING(255),
      descripcion: DataTypes.TEXT, // párrafos separados por una línea en blanco
      destacados: DataTypes.TEXT, // un punto por línea
    },
    { tableName: "productos" }
  );

  Producto.associate = (db) => {
    Producto.belongsTo(db.Categoria, { as: "categoria", foreignKey: "categoriaId" });
    Producto.belongsTo(db.Subcategoria, { as: "subcategoria", foreignKey: "subcategoriaId" });
    Producto.belongsTo(db.Color, { as: "color", foreignKey: "colorId" });
    // Todos los colores en los que se vende (el principal es colorId)
    Producto.belongsToMany(db.Color, {
      as: "colores",
      through: db.ProductoColor,
      foreignKey: "productoId",
      otherKey: "colorId",
    });
    Producto.hasMany(db.Especificacion, { as: "especificaciones", foreignKey: "productoId" });
    Producto.hasMany(db.ProductoImagen, { as: "imagenes", foreignKey: "productoId" });
    Producto.hasMany(db.PedidoItem, { as: "ventas", foreignKey: "productoId" });
    Producto.belongsToMany(db.Usuario, {
      as: "guardadoPor",
      through: db.Favorito,
      foreignKey: "productoId",
      otherKey: "usuarioId",
    });
  };

  return Producto;
};
