-- Frozen Rites: moderación de la comunidad (App Store 1.2 y contenido de usuarios de Google Play).
-- SIN APLICAR en producción. Se pega en Supabase > SQL Editor después de supabase.sql.
-- Se puede correr más de una vez. Las reglas nuevas son RESTRICTIVE: se suman a las que ya existen, no las reemplazan.

-- 1. Bloquear a una persona: se guarda en la cuenta y corta en los dos sentidos.
create table if not exists public.bloqueos (
  uid uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bloqueado uuid not null references auth.users (id) on delete cascade,
  nick text not null default 'Anónimo' check (char_length(nick) <= 60),
  creado timestamptz not null default now(),
  primary key (uid, bloqueado),
  check (uid <> bloqueado)
);
create index if not exists bloqueos_bloqueado on public.bloqueos (bloqueado);
alter table public.bloqueos enable row level security;
revoke all on public.bloqueos from anon, authenticated;
grant select, insert, delete on public.bloqueos to authenticated;
drop policy if exists bloqueos_mios on public.bloqueos;
create policy bloqueos_mios on public.bloqueos for all to authenticated
  using (uid = (select auth.uid())) with check (uid = (select auth.uid()));

create or replace function public.hay_bloqueo(otro uuid) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.bloqueos b
    where (b.uid = auth.uid() and b.bloqueado = otro) or (b.uid = otro and b.bloqueado = auth.uid()))
$$;

drop policy if exists docs_sin_bloqueados on public.docs;
create policy docs_sin_bloqueados on public.docs as restrictive for select
  using (col not in ('comentarios', 'historias') or (select public.is_admin()) or not public.hay_bloqueo(uid));

-- 2. Suspender a alguien que abusa: sigue leyendo, pero no publica más. Solo el administrador.
create table if not exists public.suspendidos (
  uid uuid primary key references auth.users (id) on delete cascade,
  creado timestamptz not null default now()
);
alter table public.suspendidos enable row level security;
revoke all on public.suspendidos from anon, authenticated;
grant select, insert, delete on public.suspendidos to authenticated;
drop policy if exists suspendidos_admin on public.suspendidos;
create policy suspendidos_admin on public.suspendidos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.estoy_suspendido() returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from public.suspendidos s where s.uid = auth.uid())
$$;

drop policy if exists docs_crear_no_suspendido on public.docs;
create policy docs_crear_no_suspendido on public.docs as restrictive for insert
  with check (not (select public.estoy_suspendido()));
drop policy if exists docs_editar_no_suspendido on public.docs;
create policy docs_editar_no_suspendido on public.docs as restrictive for update
  using (not (select public.estoy_suspendido()));
drop policy if exists fotos_subir_no_suspendido on storage.objects;
create policy fotos_subir_no_suspendido on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'fotos' or not (select public.estoy_suspendido()));

-- 3. Filtro de texto antes de publicar. La lista se edita en Table Editor > filtro_palabras.
-- Cada fila es una expresión regular sobre el texto en minúsculas, sin tildes y con 4->a, 3->e, 1->i, 0->o, 5->s.
create table if not exists public.filtro_palabras (patron text primary key);
alter table public.filtro_palabras enable row level security;
revoke all on public.filtro_palabras from anon, authenticated;
insert into public.filtro_palabras (patron) values
  -- odio
  ('maric(on|ones|as?)'), ('sudacas?'), ('nigg(er|ers|a|as)'), ('faggots?'),
  ('(negr[oa]s?|indi[oa]s?|judi[oa]s?|haitian[oa]s?|venezolan[oa]s?|peruan[oa]s?|bolivian[oa]s?) (de mierda|culia[os]*|qlia[os]*|asqueros[oa]s?)'),
  ('(sieg heil|heil hitler)'),
  -- amenazas y acoso
  ('(te|los|las) (voy|vamos) a (matar|violar|quemar)'), ('ojala te (mueras|maten|violen)'), ('(matate|suicidate)'),
  -- contenido sexual
  ('(porno|xvideos|onlyfans|nudes)')
on conflict do nothing;

create or replace function public.texto_prohibido(t text) returns boolean
language plpgsql security definer stable set search_path = '' as $$
declare
  bajo text := translate(lower(coalesce(t, '')), 'áàäâéèëêíìïîóòöôúùüûñ', 'aaaaeeeeiiiioooouuuun');
  limpio text;
begin
  -- RUT y teléfonos chilenos: datos personales que no van en público.
  if bajo ~ '\m[0-9]{1,2}\.?[0-9]{3}\.?[0-9]{3}-[0-9k]\M' then return true; end if;
  if bajo ~ '(\+?56[ -]?)?\m9[ -]?[0-9]{4}[ -]?[0-9]{4}\M' then return true; end if;
  limpio := regexp_replace(translate(bajo, '43105@$', 'aeiosas'), '[^a-z0-9]+', ' ', 'g');
  return exists (select 1 from public.filtro_palabras p where limpio ~ ('\m(' || p.patron || ')\M'));
end $$;

create or replace function public.docs_moderar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.col in ('comentarios', 'historias') and tg_op = 'INSERT' then
    -- The app reads the author from data.uid: always the real one, so nobody can post as someone else.
    new.data := jsonb_set(new.data, '{uid}', to_jsonb(new.uid::text));
  end if;
  if new.col in ('comentarios', 'historias', 'perfiles', 'concurso')
     and (public.texto_prohibido(new.data ->> 'txt') or public.texto_prohibido(new.data ->> 'nick')
          or public.texto_prohibido(new.data ->> 'resp')) then
    raise exception 'el texto tiene palabras o datos personales que no se permiten en la comunidad. Cámbialo y prueba de nuevo.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists docs_moderar on public.docs;
create trigger docs_moderar before insert or update on public.docs
  for each row execute function public.docs_moderar();

-- Only the trigger needs the filter; nobody should be able to probe the list from outside.
revoke execute on function public.texto_prohibido(text) from public, anon, authenticated;
grant execute on function public.hay_bloqueo(uuid), public.estoy_suspendido() to anon, authenticated;
