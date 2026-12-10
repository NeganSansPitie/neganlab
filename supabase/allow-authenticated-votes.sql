-- Permet de voter même si le navigateur a déjà une session Supabase ouverte (ex. panneau admin).
-- L'unicité reste garantie en base par unique(poll_id, voter_id).
create or replace function public.cast_poll_vote(p_option_id uuid,p_voter_id uuid)
returns void language plpgsql security definer set search_path=''
as $$ declare target_poll uuid; begin
 select o.poll_id into target_poll
 from public.poll_options o join public.polls p on p.id=o.poll_id
 where o.id=p_option_id and p.status='published';
 if target_poll is null then raise exception 'Poll is not open'; end if;
 insert into public.poll_votes(poll_id,option_id,voter_id)
 values(target_poll,p_option_id,p_voter_id);
end; $$;
revoke all on function public.cast_poll_vote(uuid,uuid) from public;
grant execute on function public.cast_poll_vote(uuid,uuid) to anon,authenticated;
