-- Pause PopCorn: une participation par adresse IP et réinitialisation admin.
-- Seul un hash salé est stocké; l'adresse IP brute n'est pas conservée.
create extension if not exists supabase_vault with schema vault;
alter table public.poll_votes add column if not exists ip_hash text;
alter table public.polls add column if not exists vote_epoch bigint not null default 0;
create unique index if not exists poll_votes_poll_ip_unique
 on public.poll_votes(poll_id,ip_hash) where ip_hash is not null;
do $$
begin
 if not exists(select 1 from vault.secrets where name='pause_popcorn_ip_salt') then
  perform vault.create_secret(gen_random_uuid()::text,'pause_popcorn_ip_salt','Salt to pseudonymize voter IP addresses');
 end if;
end $$;
create or replace function public.cast_poll_vote(p_option_id uuid,p_voter_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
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
$$;
revoke all on function public.cast_poll_vote(uuid,uuid) from public;
grant execute on function public.cast_poll_vote(uuid,uuid) to anon,authenticated;
create or replace function public.reset_poll_votes(p_poll_id uuid)
returns integer language plpgsql security definer set search_path=''
as $$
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
$$;
revoke all on function public.reset_poll_votes(uuid) from public;
grant execute on function public.reset_poll_votes(uuid) to authenticated;
