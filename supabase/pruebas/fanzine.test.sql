-- Prueba las reglas de fanzine.sql en un Postgres desechable (nunca en producción).
-- Antes: base mínima de Supabase, supabase.sql, moderación y fanzine.sql.
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b'), ('00000000-0000-4000-8000-0000000000ad');
insert into public.admins values ('00000000-0000-4000-8000-0000000000ad');
create function public.yo(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000' || u, false) $$;
create function public.hoy(n int) returns text language sql as $$ select 'c-' || ((now() at time zone 'America/Santiago')::date + n) || '-necrosis' $$;
create function public.parte(c text, u text, extra jsonb default '{}') returns void language sql as $$
  insert into public.docs (col, id, data) values ('fanzine', c || '_00000000-0000-4000-8000-0000000000' || u,
    jsonb_build_object('conc', c, 'parte', 'show', 'txt', 'Sonó tremendo', 'nick', 'A', 'ok', true) || extra) $$;
create function public.voto(c text, u text, p text) returns void language sql as $$
  insert into public.docs (col, id, data) values ('fanvotos', c || '_00000000-0000-4000-8000-0000000000' || u,
    jsonb_build_object('conc', c, 'post', c || '_00000000-0000-4000-8000-0000000000' || p)) $$;
create function public.falla(q text, patron text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm !~ patron then raise exception 'falló por otra cosa: % (%)', sqlerrm, q; end if; return; end;
  raise exception 'debía fallar: %', q;
end $$;
set role authenticated;
select yo('0a');
select parte(hoy(-1), '0a', '{"uid":"otro"}');
do $$ begin assert (select data ->> 'uid' from docs where col = 'fanzine') = '00000000-0000-4000-8000-00000000000a', 'autor falso'; end $$;
select falla($$select parte(hoy(1), '0a')$$, 'ya no se reciben');
select falla($$select parte(hoy(-4), '0a')$$, 'ya no se reciben');
select parte(hoy(-3), '0a'); select parte(hoy(0), '0a');
select falla($$select parte(hoy(-2), '0b')$$, 'no es válida');
select falla($$select parte(hoy(-2), '0a', '{"ok":false}')$$, 'falta aceptar');
select falla($$select parte(hoy(-2), '0a', '{"txt":" "}')$$, 'agrega una foto');
select falla($$select parte(hoy(-2), '0a', '{"foto":"00000000-0000-4000-8000-00000000000b/x.jpg"}')$$, 'no es tuya');
select falla($$select parte(hoy(-2), '0a', '{"ig":"a b"}')$$, 'revisa');
select falla($$select parte(hoy(-2), '0a', '{"txt":"llámame al 9 8765 4321"}')$$, 'no se permiten');
select falla($$select voto(hoy(-1), '0a', '0a')$$, 'no es válido');
select yo('0b');
select voto(hoy(-1), '0b', '0a');
select falla($$select voto(hoy(-1), '0b', '0a')$$, 'duplicate');
select falla($$insert into docs (col, id, data) values ('fanzines', hoy(-1), '{}')$$, 'row-level security');
do $$ declare n int; begin update docs set data = data || '{"txt":"x"}' where col = 'fanzine'; get diagnostics n = row_count; assert n = 0, 'editó lo ajeno';
  delete from docs where col = 'fanzine'; get diagnostics n = row_count; assert n = 0, 'borró lo ajeno'; end $$;
insert into bloqueos (bloqueado) values ('00000000-0000-4000-8000-00000000000a');
do $$ begin assert (select count(*) from docs where col = 'fanzine') = 0, 've a quien bloqueó'; end $$;
select falla($$select * from tocata_avisos$$, 'permission denied');
select yo('ad');
insert into docs (col, id, data) values ('fanzines', hoy(-1), '{"n":1}');
do $$ begin assert (select count(*) from docs where col = 'fanzine') = 3, 'el administrador no ve todo'; end $$;
select yo('0a');
do $$ declare n int; begin update docs set data = '{"n":9}' where col = 'fanzines'; get diagnostics n = row_count; assert n = 0, 'editó un número';
  update docs set uid = '00000000-0000-4000-8000-00000000000b' where col = 'fanzine' and id like hoy(-1) || '%';
  assert (select count(*) from docs where col = 'fanzine' and uid = auth.uid()) = 3, 'cambió el autor';
  delete from docs where col = 'fanzine' and id like hoy(-1) || '%'; get diagnostics n = row_count; assert n = 1, 'no pudo sacar lo suyo'; end $$;
insert into docs (col, id, data) values ('voy', 'x_a', '{"item":"x"}');
\echo fanzine: todo bien
