-- Move stored comments and "Voy" from position ids (c0, c1...) to stable ids (c-<date>-<band>).
-- The concert each record belongs to was worked out from the version of the app
-- that was online when the record was created (git history of index.html).
-- Run ONCE, right after merging the PR that switches the app to stable ids. Not applied yet.
begin;

-- Comments by ReveN on 15 Dec
update docs set data = jsonb_set(data,'{item}','"c-2027-01-30-clouds-mar-de-grises"')
 where col='comentarios' and id='mxox1aoma7ms87' and data->>'item'='c13';   -- now shown under Warlock Corpse
update docs set data = jsonb_set(data,'{item}','"c-2027-02-15-alcest"')
 where col='comentarios' and id='mxox2apltq94op' and data->>'item'='c21';   -- now shown under Saor

-- "Voy": the doc id is <item>_<uid>, so the row is re-created with the new id
insert into docs (col,id,data,uid)
select col,
       replace(id,'c12_','c-2027-01-30-warlock-corpse_'),
       jsonb_set(data,'{item}','"c-2027-01-30-warlock-corpse"'), uid
  from docs where col='voy' and id='c12_05ed253c-868a-4636-97a9-3b4a33b34b63';  -- now shown under Clouds
delete from docs where col='voy' and id='c12_05ed253c-868a-4636-97a9-3b4a33b34b63';

insert into docs (col,id,data,uid)
select col,
       'c-2026-12-17-ellende-thyrfing_'||substr(id,4),
       jsonb_set(data,'{item}','"c-2026-12-17-ellende-thyrfing"'), uid
  from docs where col='voy' and data->>'item'='c0' and id like 'c0\_%';      -- Ellende + Thyrfing (already played)
delete from docs where col='voy' and data->>'item'='c0' and id like 'c0\_%';

commit;
