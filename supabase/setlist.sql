-- Short-lived cache for the "Último setlist" block. Only the edge function (service role) can touch it:
-- RLS is on and there are no policies. setlist.fm allows copies only "for short periods", so the
-- function refreshes rows after 6 hours and deletes anything older than 24.
create table if not exists public.setlist_cache (
  mbid uuid primary key,
  data jsonb,
  visto timestamptz not null default now()
);
alter table public.setlist_cache enable row level security;
revoke all on public.setlist_cache from anon, authenticated;
