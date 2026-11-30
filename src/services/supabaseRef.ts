/**
 * Referencia al cliente de Supabase compartida por los servicios.
 *
 * Antes el cliente se publicaba en `window.__techcare_supabase`, lo que lo dejaba al
 * alcance de cualquier script o de la consola del navegador. Ahora vive en este módulo:
 * `supabaseClient.ts` lo registra al iniciar la app y las pruebas registran un simulado.
 * Los servicios no importan `supabaseClient.ts` directamente porque usa `import.meta.env`,
 * que no existe en Jest.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

let cliente: SupabaseClient | null = null;

export function registrarClienteSupabase(nuevoCliente: unknown): void {
  cliente = nuevoCliente as SupabaseClient;
}

export function obtenerClienteSupabase(): SupabaseClient | null {
  return cliente;
}
