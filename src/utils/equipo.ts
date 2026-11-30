/**
 * La llave primaria de la tabla `equipo` aparece como `id` en la app y las migraciones,
 * y como `id_equipo` en pruebas anteriores (hallazgo R-04). Mientras se confirma el
 * esquema real, las operaciones usan la columna que traiga la propia fila.
 */
export function llaveEquipo(equipo: { id?: string; id_equipo?: string }): {
  columna: 'id' | 'id_equipo';
  valor: string;
} {
  if (equipo.id !== undefined && equipo.id !== null) return { columna: 'id', valor: String(equipo.id) };
  return { columna: 'id_equipo', valor: String(equipo.id_equipo ?? '') };
}
