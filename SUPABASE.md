# Activar la comunidad (comentarios, fotos, votos, opiniones)

1. Crea una cuenta gratis en https://supabase.com con el correo de Frozen Rites y crea un proyecto
   (nombre: frozen-rites, región: South America (São Paulo)). Guarda la contraseña de la base de datos.
2. Authentication > Sign In / Providers: activa **Allow anonymous sign-ins** y deja activado **Email**.
3. Authentication > URL Configuration: en Site URL pon `https://frozenritescl.github.io/frozen-rites/`.
4. SQL Editor > New query: pega todo `supabase.sql` y toca **Run**.
5. Project Settings > API: copia **Project URL** y la clave **anon public** y pégalas en `config.js`.
   (La clave anon es pública por diseño; las reglas de supabase.sql protegen los datos.)
6. Para ser administrador: en la app, pestaña Concursos > "Acceso Frozen Rites", pon tu correo y abre el enlace
   que te llega. Después, en SQL Editor corre (con tu correo):
   `insert into public.admins select id from auth.users where email = 'TU_CORREO';`

## Último setlist (setlist.fm)

1. Correr `supabase/setlist.sql` y publicar la función `supabase/functions/setlist` (sin verificación de JWT: solo entrega datos públicos).
2. Guardar la clave de la API en Edge Functions > Secrets con el nombre `SETLISTFM_KEY`. Nunca en el código ni en un chat.
3. Condiciones: uso no comercial, crédito visible con el enlace que entrega la API (sin nofollow) y copias breves.
   Si algún día la app cobra o vende publicidad, pedirles permiso antes en https://www.setlist.fm/contact.
4. Banda nueva: agregar su id de MusicBrainz en `bandas.ts`, revisando país y estilo.
