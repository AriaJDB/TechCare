/**
 * Utilidades para construir filtros de Supabase/PostgREST con valores que vienen
 * del usuario o de un código QR, sin que esos valores puedan alterar la consulta.
 */

/**
 * Escapa los comodines de LIKE/ILIKE (`%`, `_`) y la barra invertida, para que
 * `ilike` compare el texto literal (igualdad sin distinguir mayúsculas).
 */
export function escaparPatronLike(valor: string): string {
  return valor.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Convierte un valor en un literal seguro para usarlo dentro de `.or(...)`.
 * PostgREST interpreta comas, puntos y paréntesis como sintaxis; entre comillas
 * dobles se tratan como texto, escapando `\` y `"` con barra invertida.
 */
export function valorFiltroPostgrest(valor: string): string {
  return `"${valor.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}
