-- Frozen Rites: fanzine de la tocata. Va después de supabase.sql y de la moderación (bloqueos, filtro de texto).
-- Se puede correr más de una vez. No cambia ni borra nada de lo que ya existe.
--   fanzine/<concierto>_<uid>   la parte de cada persona (foto, relato y crédito)
--   fanvotos/<concierto>_<uid>  un voto por persona para la portada
--   fanzines/<concierto>        el número publicado: lo escribe solo el administrador

create or replace function public.docs_fanzine() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  conc text := coalesce(new.data ->> 'conc', '');
  hoy date := (now() at time zone 'America/Santiago')::date;
  dia date;
begin
  if new.col not in ('fanzine', 'fanvotos') then return new; end if;
  -- The author never changes, and is always the real one.
  if tg_op = 'UPDATE' then new.uid := old.uid; end if;
  new.data := jsonb_set(new.data, '{uid}', to_jsonb(new.uid::text));

  if conc !~ '^c-[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]{1,60}$' or new.id <> conc || '_' || new.uid::text then
    raise exception 'esa tocata no es válida.' using errcode = 'P0001';
  end if;
  -- Received from the day of the concert until 3 days later (FZ_DIAS in index.html).
  dia := substr(conc, 3, 10)::date;
  if hoy < dia or hoy > dia + 3 then
    raise exception 'ya no se reciben partes ni votos de esa tocata.' using errcode = 'P0001';
  end if;

  if new.col = 'fanvotos' then
    if new.data ->> 'post' = new.id or not exists (
      select 1 from public.docs d where d.col = 'fanzine' and d.id = new.data ->> 'post' and d.data ->> 'conc' = conc) then
      raise exception 'ese voto no es válido.' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.data ->> 'ok' is distinct from 'true' then
    raise exception 'falta aceptar que tu parte salga en el fanzine.' using errcode = 'P0001';
  end if;
  if coalesce(new.data ->> 'foto', '') = '' and btrim(coalesce(new.data ->> 'txt', '')) = '' then
    raise exception 'agrega una foto o escribe algo.' using errcode = 'P0001';
  end if;
  if coalesce(new.data ->> 'foto', '') <> '' and new.data ->> 'foto' !~ ('^' || new.uid::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'esa foto no es tuya.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(new.data ->> 'txt', '')) > 600 or char_length(coalesce(new.data ->> 'nick', '')) > 30
     or coalesce(new.data ->> 'ig', '') !~ '^[A-Za-z0-9._]{0,30}$'
     or coalesce(new.data ->> 'parte', '') not in ('previa', 'show', 'mejor', 'salida') then
    raise exception 'revisa el texto y el crédito.' using errcode = 'P0001';
  end if;
  if public.texto_prohibido(new.data ->> 'txt') or public.texto_prohibido(new.data ->> 'nick') or public.texto_prohibido(new.data ->> 'ig') then
    raise exception 'el texto tiene palabras o datos personales que no se permiten en la comunidad. Cámbialo y prueba de nuevo.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.docs_fanzine() from public, anon, authenticated;
drop trigger if exists docs_fanzine on public.docs;
create trigger docs_fanzine before insert or update on public.docs
  for each row execute function public.docs_fanzine();

drop policy if exists docs_fanzines_crear on public.docs;
create policy docs_fanzines_crear on public.docs as restrictive for insert
  with check (col <> 'fanzines' or (select public.is_admin()));
drop policy if exists docs_fanzines_editar on public.docs;
create policy docs_fanzines_editar on public.docs as restrictive for update
  using (col <> 'fanzines' or (select public.is_admin()))
  with check (col <> 'fanzines' or (select public.is_admin()));
drop policy if exists docs_fanzine_sin_bloqueados on public.docs;
create policy docs_fanzine_sin_bloqueados on public.docs as restrictive for select
  using (col <> 'fanzine' or (select public.is_admin()) or not public.hay_bloqueo(uid));

-- Avisos ya mandados, para no repetirlos. Solo la usa la función avisos-tocata.
create table if not exists public.tocata_avisos (
  conc text not null,
  tipo text not null check (tipo in ('antes', 'despues', 'salio')),
  t timestamptz not null default now(),
  enviados int,
  primary key (conc, tipo)
);
alter table public.tocata_avisos enable row level security;
revoke all on public.tocata_avisos from anon, authenticated;
