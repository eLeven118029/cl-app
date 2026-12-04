-- 0016 (2026-12-04): rename or remove a poll voter.
-- Voters are known by the name the poll shows: a guest's typed name, else the member's nickname / account name.

-- The host (can_host in the poll's team): p_new null removes every vote of that voter in this poll;
-- otherwise renames a guest (members keep their account name).
create or replace function public.poll_voter_edit(p_poll uuid, p_name text, p_new text default null) returns void
language plpgsql security definer set search_path = public as $$
declare tid uuid; n text := left(regexp_replace(trim(coalesce(p_new, '')), '\s+', ' ', 'g'), 60);
begin
  select team_id into tid from polls where id = p_poll;
  if tid is null or not public.can_host(tid) then raise exception 'forbidden'; end if;
  if p_new is null then
    delete from poll_votes v where v.option_id in (select id from poll_options where poll_id = p_poll)
      and lower(coalesce(v.guest_name, (select coalesce(tm.nickname, pr.display_name) from profiles pr
            left join team_members tm on tm.user_id = pr.id and tm.team_id = tid where pr.id = v.user_id))) = lower(trim(p_name));
    return;
  end if;
  if n = '' then raise exception 'name_required'; end if;
  if lower(n) <> lower(trim(p_name)) and exists(select 1 from poll_votes v join poll_options o on o.id = v.option_id
      left join profiles pr on pr.id = v.user_id left join team_members tm on tm.user_id = v.user_id and tm.team_id = tid
      where o.poll_id = p_poll and lower(coalesce(v.guest_name, tm.nickname, pr.display_name)) = lower(n)) then
    raise exception 'name_taken';
  end if;
  update poll_votes v set guest_name = n from poll_options o
   where o.id = v.option_id and o.poll_id = p_poll and v.user_id is null and lower(v.guest_name) = lower(trim(p_name));
end $$;
revoke execute on function public.poll_voter_edit(uuid, text, text) from public, anon;
grant execute on function public.poll_voter_edit(uuid, text, text) to authenticated;

-- A guest renames their own votes in a poll (found by this browser's id).
create or replace function public.guest_rename(p_token text, p_device text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid; tid uuid; closed timestamptz; n text := left(regexp_replace(trim(p_name), '\s+', ' ', 'g'), 60);
begin
  select id, team_id, closed_at into pid, tid, closed from polls where public_token = public.link_tok('v', p_token);
  if pid is null then raise exception 'not_found'; end if;
  if closed is not null then raise exception 'poll_closed'; end if;
  if n = '' then raise exception 'name_required'; end if;
  if coalesce(length(p_device), 0) < 8 then raise exception 'forbidden'; end if;
  if exists(select 1 from poll_votes v join poll_options o on o.id = v.option_id
            left join profiles pr on pr.id = v.user_id left join team_members tm on tm.user_id = v.user_id and tm.team_id = tid
            where o.poll_id = pid and v.guest_device is distinct from p_device
              and lower(coalesce(v.guest_name, tm.nickname, pr.display_name)) = lower(n)) then
    raise exception 'name_taken';
  end if;
  update poll_votes set guest_name = n
   where guest_device = p_device and user_id is null and option_id in (select id from poll_options where poll_id = pid);
end $$;
grant execute on function public.guest_rename(text, text, text) to anon, authenticated;
