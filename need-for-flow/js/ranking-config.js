/*
 * Need for Flow — configuración del ranking oficial (Supabase).
 *
 * 1) En tu proyecto de Supabase, crea las tablas con el SQL de
 *    `supabase/schema.sql` (SQL Editor → New query → pegar → Run).
 *    Es un script NO destructivo: crea lo que falte (la tabla `scores` de las
 *    pantallas de hielo y la tabla `jump_scores` de SALTOS) y NO borra ni toca
 *    los rankings que ya tengas guardados. Se puede ejecutar varias veces.
 * 2) Copia la URL del proyecto y la clave pública:
 *      - Project URL:       https://<algo>.supabase.co
 *      - Publishable key:   sb_publishable_...   (o la legacy "anon public")
 *    Están en Project Settings → API (Data API / API Keys).
 *    NO uses la clave secreta / service_role en el navegador.
 * 3) Pégalas aquí abajo entre las comillas, guarda y recarga index.html.
 *
 * La clave pública está pensada para ir en el navegador: solo permite lo que
 * dejen las políticas RLS de las tablas (leer e insertar, nunca editar/borrar).
 *
 *   table:        'scores'       → POOLS DE HIELO y EVERGREEN FLOW (tiempo)
 *   jumpTable:    'jump_scores'  → SALTOS (distancia)
 *   suggestTable: 'suggestions'  → buzón de sugerencias (solo inserción: se lee
 *                                   únicamente desde el panel de Supabase)
 */
window.RANKING_CONFIG = {
  url: 'https://dskpvfylummvbipfyvid.supabase.co',
  anonKey: 'sb_publishable_ayfih-utYheuHC361nbzxw_GBitnA9g',
  table: 'scores',
  jumpTable: 'jump_scores',
  suggestTable: 'suggestions',
};
