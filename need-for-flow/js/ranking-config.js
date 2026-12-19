/*
 * Need for Flow — configuración del ranking oficial (Supabase).
 *
 * 1) En tu proyecto de Supabase, crea la tabla `scores` con el SQL de
 *    `supabase/schema.sql` (SQL Editor → New query → pegar → Run).
 * 2) Copia la URL del proyecto y la clave pública:
 *      - Project URL:       https://<algo>.supabase.co
 *      - Publishable key:   sb_publishable_...   (o la legacy "anon public")
 *    Están en Project Settings → API (Data API / API Keys).
 *    NO uses la clave secreta / service_role en el navegador.
 * 3) Pégalas aquí abajo entre las comillas, guarda y recarga index.html.
 *
 * La clave pública está pensada para ir en el navegador: solo permite lo que
 * dejen las políticas RLS de la tabla (leer e insertar, nunca editar/borrar).
 */
window.RANKING_CONFIG = {
  url: 'https://dskpvfylummvbipfyvid.supabase.co',
  anonKey: 'sb_publishable_ayfih-utYheuHC361nbzxw_GBitnA9g',
  table: 'scores',
};
