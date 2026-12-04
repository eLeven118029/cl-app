-- 0020 (2026-12-04): changes that follow the poll (0019) show up in the session's Nhật ký.
-- Actor: whoever changed the vote (signed in), else the guest's name.

create or replace function public.vote_log(p_team uuid, p_session uuid, p_action text, p_detail jsonb) returns void
language sql security definer set search_path = public as $$
  insert into audit_log(team_id, session_id, actor_id, actor_guest, action, detail)
  values (p_team, p_session, auth.uid(), case when auth.uid() is null then p_detail->>'name' end, p_action, p_detail);
$$;
revoke execute on function public.vote_log(uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.vote_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare v poll_votes := coalesce(new, old); s record; n int; who text;
begin
  -- The whole poll day was deleted: the session keeps its list.
  if tg_op = 'DELETE' and not exists(select 1 from poll_options where id = old.option_id) then return null; end if;
  who := coalesce(v.guest_name, (select coalesce(tm.nickname, pr.display_name) from profiles pr
    left join team_members tm on tm.user_id = pr.id and tm.team_id = (select p.team_id from poll_options o join polls p on p.id = o.poll_id where o.id = v.option_id)
    where pr.id = v.user_id));
  for s in select id, host_id, team_id from sessions where from_option = v.option_id and status = 'open' loop
    n := 0;
    if tg_op = 'INSERT' then
      if new.user_id is not null then
        insert into registrations(session_id, user_id, added_by, via_vote)
        values (s.id, new.user_id, s.host_id, new.user_id <> s.host_id) on conflict do nothing;
        get diagnostics n = row_count;
      elsif not exists(select 1 from registrations r where r.session_id = s.id and r.user_id is null
                       and (r.guest_device = new.guest_device or lower(r.guest_name) = lower(new.guest_name))) then
        insert into registrations(session_id, guest_name, guest_device, added_by, via_vote)
        values (s.id, new.guest_name, new.guest_device, s.host_id, true) on conflict do nothing;
        get diagnostics n = row_count;
      end if;
      if n > 0 then perform vote_log(s.team_id, s.id, 'vote_join', jsonb_build_object('name', who)); end if;
    elsif tg_op = 'DELETE' then
      delete from registrations r where r.session_id = s.id and r.via_vote
        and ((old.user_id is not null and r.user_id = old.user_id) or (old.user_id is null and r.guest_device = old.guest_device));
      get diagnostics n = row_count;
      if n > 0 then perform vote_log(s.team_id, s.id, 'vote_leave', jsonb_build_object('name', who)); end if;
    elsif new.guest_name is distinct from old.guest_name then
      update registrations r set guest_name = new.guest_name
       where r.session_id = s.id and r.via_vote and r.user_id is null and r.guest_device = new.guest_device;
      get diagnostics n = row_count;
      if n > 0 then perform vote_log(s.team_id, s.id, 'rename', jsonb_build_object('name', new.guest_name, 'from', old.guest_name, 'to', new.guest_name)); end if;
    end if;
  end loop;
  return null;
exception when others then return null; -- never block a vote
end $$;
