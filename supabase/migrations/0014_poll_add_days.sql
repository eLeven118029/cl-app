-- Vote lịch: the host adds days to an open poll; with "Cho thành viên thêm ngày" on, members add up to 2 options each.
alter table public.polls add column if not exists allow_add boolean not null default false;
alter table public.poll_options add column if not exists added_by uuid references public.profiles on delete set null;

-- Host adds (added_by null) or a member proposes (added_by = them, and they are counted as voting for it).
-- Options already in the poll are skipped. Returns how many were added.
create or replace function public.poll_add_options(p_poll uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare tid uuid; closed timestamptz; allow boolean; host boolean; me uuid := auth.uid(); n int := 0;
  it jsonb; oid uuid; d date; pt text; s int; e int;
begin
  select team_id, closed_at, allow_add into tid, closed, allow from polls where id = p_poll;
  if tid is null or me is null or not public.is_member(tid) then raise exception 'forbidden'; end if;
  if closed is not null then raise exception 'poll_closed'; end if;
  host := public.can_host(tid);
  if not host and not allow then raise exception 'forbidden'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    d := (it->>'day')::date; pt := nullif(it->>'part', ''); s := (it->>'start_min')::int; e := (it->>'end_min')::int;
    if d < current_date then continue; end if;
    if exists(select 1 from poll_options o where o.poll_id = p_poll and o.day = d and o.part is not distinct from pt
              and o.start_min is not distinct from s and o.end_min is not distinct from e) then continue; end if;
    if not host and (select count(*) from poll_options o where o.poll_id = p_poll and o.added_by = me) >= 2 then
      raise exception 'add_limit';
    end if;
    insert into poll_options(poll_id, day, part, start_min, end_min, sort, added_by)
      values (p_poll, d, pt, s, e, 0, case when host then null else me end) returning id into oid;
    if not host then insert into poll_votes(option_id, user_id) values (oid, me) on conflict do nothing; end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.poll_add_options(uuid, jsonb) from public, anon;
grant execute on function public.poll_add_options(uuid, jsonb) to authenticated;

-- Whoever proposed an option can take it back (the host already can delete any option).
drop policy if exists pop_own_del on public.poll_options;
create policy pop_own_del on public.poll_options for delete using (added_by = auth.uid());

-- Same as 0013, plus who proposed each option, and options in time order within a day
-- (whole day first, then parts/exact times by their start).
create or replace function public.public_poll(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('poll', to_jsonb(p) - 'public_token', 'team_name', t.name,
    'options', coalesce((select jsonb_agg((to_jsonb(o) - 'poll_id') || jsonb_build_object(
        'added_name', (select coalesce(tm.nickname, pr.display_name) from profiles pr
                       left join team_members tm on tm.user_id = pr.id and tm.team_id = p.team_id where pr.id = o.added_by),
        'session_token', (select x.public_token from sessions x where x.from_option = o.id and x.status <> 'cancelled' order by x.created_at limit 1),
        'votes', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(v.guest_name, tm.nickname, pr.display_name), 'is_guest', v.user_id is null, 'device', v.guest_device is not null))
                           from poll_votes v left join profiles pr on pr.id = v.user_id
                           left join team_members tm on tm.user_id = v.user_id and tm.team_id = p.team_id
                           where v.option_id = o.id), '[]'))
        order by o.day, coalesce(o.start_min, case o.part when 'sang' then 360 when 'chieu' then 840 when 'toi' then 1140 else -1 end), o.sort)
      from poll_options o where o.poll_id = p.id), '[]'))
  from polls p join teams t on t.id = p.team_id where p.public_token = public.link_tok('v', p_token)
$$;
