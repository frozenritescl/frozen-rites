-- Frozen Rites: base de datos de la comunidad.
-- Pegar completo en Supabase > SQL Editor > New query > Run.

create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  uid uuid not null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (col, id)
);

create table if not exists public.admins (uid uuid primary key);

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.admins where uid = auth.uid()) $$;

alter table public.docs enable row level security;
alter table public.admins enable row level security;

drop policy if exists docs_leer on public.docs;
drop policy if exists docs_crear on public.docs;
drop policy if exists docs_editar on public.docs;
drop policy if exists docs_borrar on public.docs;
drop policy if exists admins_leer on public.admins;

-- Todos leen, salvo las opiniones (solo quien la escribió y el administrador).
create policy docs_leer on public.docs for select
  using (col <> 'opiniones' or uid = auth.uid() or public.is_admin());
-- Cada persona crea lo suyo. Afiches, lugares y aliados: solo el administrador.
create policy docs_crear on public.docs for insert
  with check (auth.uid() is not null and uid = auth.uid()
              and (col not in ('afiches','lugares','aliados') or public.is_admin()));
create policy docs_editar on public.docs for update
  using (uid = auth.uid() or public.is_admin())
  with check (col not in ('afiches','lugares','aliados') or public.is_admin());
create policy docs_borrar on public.docs for delete
  using (uid = auth.uid() or public.is_admin());
create policy admins_leer on public.admins for select using (uid = auth.uid());

-- Avisos en vivo (comentarios y votos se actualizan solos).
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Fotos de la comunidad y afiches.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists fotos_subir on storage.objects;
drop policy if exists fotos_borrar on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (owner = auth.uid() or public.is_admin()));
