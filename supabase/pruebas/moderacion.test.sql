\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-0000000000ad');
insert into public.admins values ('00000000-0000-0000-0000-0000000000ad');
create function public.soy(q text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || q, false) $$;
create function public.espera(ok boolean, que text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FALLA: %', que; end if; raise notice 'ok: %', que; end $$;
-- true when the statement is rejected
create function public.rechaza(q text) returns boolean language plpgsql as $$
  begin execute q; return false; exception when insufficient_privilege or raise_exception or check_violation then return true; end $$;
set role authenticated;

select soy('0a'); insert into docs (col, id, data) values ('comentarios', 'a1', '{"txt":"Tremenda tocata, weón. Cannibal Corpse la rompió","nick":"Ana"}'), ('voy', 'v1', '{}');
select soy('0b'); insert into docs (col, id, data) values ('comentarios', 'b1', '{"txt":"hola","nick":"Beto","uid":"00000000-0000-0000-0000-00000000000a"}');
select espera((select data ->> 'uid' from docs where id = 'b1') = '00000000-0000-0000-0000-00000000000b', 'el autor no se puede falsificar');
select espera((select count(*) from docs where col = 'comentarios') = 2, 'sin bloqueo se ven los dos');

select soy('0a'); insert into bloqueos (bloqueado, nick) values ('00000000-0000-0000-0000-00000000000b', 'Beto');
select espera(not exists (select 1 from docs where id = 'b1'), 'Ana no ve a Beto');
select soy('0b');
select espera(not exists (select 1 from docs where id = 'a1'), 'Beto no ve a Ana');
select espera(exists (select 1 from docs where id = 'v1'), 'los "Voy" se siguen contando');
select espera(not exists (select 1 from bloqueos), 'Beto no sabe quién lo bloqueó');
select espera(rechaza($$insert into bloqueos (uid, bloqueado) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a')$$), 'nadie bloquea a nombre de otro');
select soy('0c'); select espera((select count(*) from docs where col = 'comentarios') = 2, 'un tercero ve a los dos');
select soy('ad'); select espera((select count(*) from docs where col = 'comentarios') = 2, 'el administrador ve todo');
select soy('0a'); delete from bloqueos; select espera(exists (select 1 from docs where id = 'b1'), 'al desbloquear vuelve');

select espera(rechaza(format('insert into docs (col, id, data) values (''comentarios'', ''x'', %L)', jsonb_build_object('txt', t))), 'filtra: ' || t)
from unnest(array['Maricón', 'm4ric0n', 'negros de mierda', 'te voy a matar', 'mi rut es 12.345.678-5', 'llámame al +56 9 8765 4321', '912345678']) t;
select espera(rechaza($$insert into docs (col, id, data) values ('perfiles', 'p', '{"nick":"sieg heil"}')$$), 'filtra apodos');
select espera(rechaza($$update docs set data = data || '{"txt":"te voy a matar"}' where id = 'a1'$$), 'filtra también al editar');
insert into docs (col, id, data) select 'comentarios', 'ok' || n, jsonb_build_object('txt', t) from unnest(array[
  'Negro como el black metal', 'El Kike tocó la raja', 'La entrada salió $45.000 y partió a las 21:00', 'Vendo pack de vinilos',
  'Rotting Christ el 17-04-2027', 'Qué wea más buena, me mató el sonido']) with ordinality x(t, n);
select espera((select count(*) from docs where id like 'ok%') = 6, 'no molesta a los comentarios normales');

select espera(rechaza($$insert into suspendidos values ('00000000-0000-0000-0000-00000000000b')$$), 'una persona cualquiera no puede suspender');
select soy('ad'); insert into suspendidos values ('00000000-0000-0000-0000-00000000000b');
select soy('0b');
select espera(rechaza($$insert into docs (col, id, data) values ('historias', 's1', '{"txt":"hola"}')$$), 'suspendido no publica');
select espera(rechaza($$insert into storage.objects (bucket_id, name) values ('fotos', '00000000-0000-0000-0000-00000000000b/f.jpg')$$), 'suspendido no sube fotos');
with u as (update docs set data = '{"txt":"cambio"}' where id = 'b1' returning 1) select espera((select count(*) from u) = 0, 'suspendido no edita');
select soy('0a'); insert into storage.objects (bucket_id, name) values ('fotos', '00000000-0000-0000-0000-00000000000a/f.jpg');
select espera(rechaza('select public.texto_prohibido(''x'')'), 'la lista no se puede sondear');
select espera(rechaza('select * from public.filtro_palabras'), 'la lista no se puede leer');
