-- 0019 (2026-12-04): a session created from a poll day follows that day's votes until the list is locked.
-- Vote added → registered; vote removed → unregistered, but only people who got in through the vote
-- (self-registered or host-added people stay); guest renamed on the poll → renamed in the session.

alter table public.registrations add column if not exists via_vote boolean not null default false;

-- Existing open sessions: voters the host carried over when creating the session.
update public.registrations r set via_vote = true
  from public.sessions s
 where s.id = r.session_id and s.from_option is not null and s.status = 'open'
   and r.added_by = s.host_id and r.user_id is distinct from s.host_id and not r.via_vote
   and exists(select 1 from public.poll_votes v where v.option_id = s.from_option
              and ((r.user_id is not null and v.user_id = r.user_id) or (r.user_id is null and v.guest_device = r.guest_device)));

create or replace function public.vote_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare v poll_votes := coalesce(new, old); s record;
begin
  -- The whole poll day was deleted: the session keeps its list.
  if tg_op = 'DELETE' and not exists(select 1 from poll_options where id = old.option_id) then return null; end if;
  for s in select id, host_id from sessions where from_option = v.option_id and status = 'open' loop
    if tg_op = 'INSERT' then
      if new.user_id is not null then
        insert into registrations(session_id, user_id, added_by, via_vote)
        values (s.id, new.user_id, s.host_id, new.user_id <> s.host_id) on conflict do nothing;
      elsif not exists(select 1 from registrations r where r.session_id = s.id and r.user_id is null
                       and (r.guest_device = new.guest_device or lower(r.guest_name) = lower(new.guest_name))) then
        insert into registrations(session_id, guest_name, guest_device, added_by, via_vote)
        values (s.id, new.guest_name, new.guest_device, s.host_id, true) on conflict do nothing;
      end if;
    elsif tg_op = 'DELETE' then
      delete from registrations r where r.session_id = s.id and r.via_vote
        and ((old.user_id is not null and r.user_id = old.user_id) or (old.user_id is null and r.guest_device = old.guest_device));
    elsif new.guest_name is distinct from old.guest_name then
      update registrations r set guest_name = new.guest_name
       where r.session_id = s.id and r.via_vote and r.user_id is null and r.guest_device = new.guest_device;
    end if;
  end loop;
  return null;
exception when others then return null; -- never block a vote
end $$;
revoke execute on function public.vote_sync() from public, anon, authenticated;

drop trigger if exists vote_sync on public.poll_votes;
create trigger vote_sync after insert or delete or update of guest_name on public.poll_votes
  for each row execute function public.vote_sync();

