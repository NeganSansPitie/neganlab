-- Exécuter dans Supabase SQL Editor. Les votes sont anonymes mais uniques par navigateur et sondage.
create extension if not exists pgcrypto;
create extension if not exists supabase_vault with schema vault;
create table if not exists public.polls (
 id uuid primary key default gen_random_uuid(),
 question text not null check (char_length(question) between 3 and 140),
 status text not null default 'draft' check (status in ('draft','published','closed')),
 vote_epoch bigint not null default 0,
 created_at timestamptz not null default now()
);
create table if not exists public.poll_options (
 id uuid primary key default gen_random_uuid(),
 poll_id uuid not null references public.polls(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 100),
 release_year integer,
 genre text not null default '',
 synopsis text not null default '',
 ambiance text not null default '',
 image_url text not null,
 aspect_ratio text not null check (aspect_ratio in ('1:1','9:16')),
 created_at timestamptz not null default now()
);
create table if not exists public.poll_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.poll_votes (
 id bigint generated always as identity primary key,
 poll_id uuid not null references public.polls(id) on delete cascade,
 option_id uuid not null references public.poll_options(id) on delete cascade,
 voter_id uuid not null,
 ip_hash text,
 created_at timestamptz not null default now(),
 unique(poll_id,voter_id)
);
create unique index if not exists poll_votes_poll_ip_unique on public.poll_votes(poll_id,ip_hash) where ip_hash is not null;
do $ begin if not exists(select 1 from vault.secrets where name='pause_popcorn_ip_salt') then perform vault.create_secret(gen_random_uuid()::text,'pause_popcorn_ip_salt','Salt to pseudonymize voter IP addresses'); end if; end $;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_admins enable row level security;
alter table public.poll_votes enable row level security;
grant select on public.polls,public.poll_options to anon,authenticated;
grant insert,update,delete on public.polls,public.poll_options to authenticated;
grant select,insert,update,delete on public.poll_admins to authenticated;
grant select,insert on public.poll_votes to anon,authenticated;
create policy polls_public_read on public.polls for select to anon,authenticated using(status='published');
create policy polls_admin_all on public.polls for all to authenticated using(exists(select 1 from public.poll_admins a where a.user_id=auth.uid())) with check(exists(select 1 from public.poll_admins a where a.user_id=auth.uid()));
create policy options_public_read on public.poll_options for select to anon,authenticated using(exists(select 1 from public.polls p where p.id=poll_id and p.status='published'));
create policy options_admin_all on public.poll_options for all to authenticated using(exists(select 1 from public.poll_admins a where a.user_id=auth.uid())) with check(exists(select 1 from public.poll_admins a where a.user_id=auth.uid()));
create policy admins_self_read on public.poll_admins for select to authenticated using(user_id=auth.uid());
-- Aucune lecture directe des votes; seuls les RPC agrégés sont exposés.
revoke all on public.poll_votes from anon,authenticated;
create or replace function public.poll_results(p_poll_id uuid)
returns table(option_id uuid,vote_count bigint,total_votes bigint)
language sql stable security definer set search_path=''
as $$ select o.id,count(v.id),sum(count(v.id)) over()::bigint from public.poll_options o join public.polls p on p.id=o.poll_id and p.status='published' left join public.poll_votes v on v.option_id=o.id and v.poll_id=p.id where p.id=p_poll_id group by o.id; $$;
create or replace function public.cast_poll_vote(p_option_id uuid,p_voter_id uuid)
returns void language plpgsql security definer set search_path=''
as $
declare target_poll uuid; headers jsonb; client_ip text; ip_salt text; hashed_ip text;
begin
 headers:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}'::jsonb);
 client_ip:=coalesce(nullif(btrim(headers->>'cf-connecting-ip'),''),nullif(btrim(headers->>'x-real-ip'),''));
 if client_ip is null then raise exception 'Could not determine client IP'; end if;
 select decrypted_secret into ip_salt from vault.decrypted_secrets where name='pause_popcorn_ip_salt' limit 1;
 if ip_salt is null then raise exception 'IP hash salt is not configured'; end if;
 hashed_ip:=md5(ip_salt||':'||client_ip);
 select o.poll_id into target_poll
 from public.poll_options o join public.polls p on p.id=o.poll_id
 where o.id=p_option_id and p.status='published';
 if target_poll is null then raise exception 'Poll is not open'; end if;
 insert into public.poll_votes(poll_id,option_id,voter_id,ip_hash)
 values(target_poll,p_option_id,p_voter_id,hashed_ip);
end;
$;
revoke all on function public.cast_poll_vote(uuid,uuid) from public;
grant execute on function public.cast_poll_vote(uuid,uuid) to anon,authenticated;

revoke all on function public.poll_results(uuid) from public;
grant execute on function public.poll_results(uuid) to anon,authenticated;
create or replace function public.reset_poll_votes(p_poll_id uuid)
returns integer language plpgsql security definer set search_path=''
as $
declare removed_count integer;
begin
 if auth.uid() is null or not exists(select 1 from public.poll_admins a where a.user_id=auth.uid()) then
  raise exception 'Admin access required';
 end if;
 if not exists(select 1 from public.polls p where p.id=p_poll_id) then
  raise exception 'Poll not found';
 end if;
 delete from public.poll_votes where poll_id=p_poll_id;
 get diagnostics removed_count=row_count;
 update public.polls set vote_epoch=vote_epoch+1 where id=p_poll_id;
 return removed_count;
end;
$;
revoke all on function public.reset_poll_votes(uuid) from public;
grant execute on function public.reset_poll_votes(uuid) to authenticated;

insert into storage.buckets(id,name,public) values('movie-posters','movie-posters',true) on conflict(id) do nothing;
create policy poster_admin_upload on storage.objects for insert to authenticated with check(bucket_id='movie-posters' and exists(select 1 from public.poll_admins a where a.user_id=auth.uid()));
create policy poster_admin_update on storage.objects for update to authenticated using(bucket_id='movie-posters' and exists(select 1 from public.poll_admins a where a.user_id=auth.uid()));
create policy poster_admin_delete on storage.objects for delete to authenticated using(bucket_id='movie-posters' and exists(select 1 from public.poll_admins a where a.user_id=auth.uid()));
-- Après création du compte Auth, autoriser uniquement ton compte :
-- insert into public.poll_admins(user_id) values ('UUID_DE_TON_COMPTE_AUTH');
