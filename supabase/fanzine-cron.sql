-- Frozen Rites: manda solos los avisos de "Voy" (el día antes y el día después), a las 11:00 de Chile.
-- Correr recién cuando la función avisos-tocata esté publicada. La función revisa la hora de Chile y no repite avisos,
-- por eso se llama a las 14, 15 y 16 UTC: cubre el horario de invierno y el de verano.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('avisos-tocata', '5 14,15,16 * * *', $$
  select net.http_post(
    url := 'https://zywdrjyujyikaqkegygu.supabase.co/functions/v1/avisos-tocata',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{"action":"diario"}'::jsonb)
$$);
-- Para apagarlos: select cron.unschedule('avisos-tocata');
