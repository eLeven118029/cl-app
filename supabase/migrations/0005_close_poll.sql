-- Host can close a poll: nobody (member or guest) can vote or unvote after that.
alter table public.polls add column if not exists closed_at timestamptz;
alter table public.teams add column if not exists avatar_path text;

drop policy if exists pv_self on public.poll_votes;
create policy pv_self on public.poll_votes for insert with check (user_id = auth.uid() and exists(
  select 1 from poll_options o join polls p on p.id = o.poll_id
  where o.id = option_id and public.is_member(p.team_id) and p.closed_at is null));

drop policy if exists pv_self_del on public.poll_votes;
create policy pv_self_del on public.poll_votes for delete using (user_id = auth.uid() and exists(
  select 1 from poll_options o join polls p on p.id = o.poll_id where o.id = option_id and p.closed_at is null));

create or replace function public.guest_vote(p_token text, p_option uuid, p_name text, p_device text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid; closed timestamptz;
begin
  select p.id, p.closed_at into pid, closed from polls p join poll_options o on o.poll_id = p.id where p.public_token = p_token and o.id = p_option;
  if pid is null then raise exception 'not_found'; end if;
  if closed is not null then raise exception 'poll_closed'; end if;
  if p_on then
    if array_length(regexp_split_to_array(trim(p_name), '\s+'), 1) < 2 then raise exception 'full_name_required'; end if;
    insert into poll_votes(option_id, guest_name, guest_device) values (p_option, trim(p_name), p_device) on conflict do nothing;
  else
    delete from poll_votes where option_id = p_option and guest_device = p_device;
  end if;
end $$;
