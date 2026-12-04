-- Vote lịch: an option can be a whole day, a part of the day (sang/chieu/toi) or an exact time (start_min–end_min).
alter table public.poll_options add column if not exists start_min int;
alter table public.poll_options add column if not exists end_min int;
alter table public.poll_options drop constraint if exists poll_options_time_ok;
alter table public.poll_options add constraint poll_options_time_ok check (
  (start_min is null and end_min is null)
  or (part is null and start_min between 0 and 1440 and end_min between 0 and 1440 and end_min > start_min));

-- Same as 0010, but each option carries all its columns (so start_min/end_min reach the poll page).
create or replace function public.public_poll(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('poll', to_jsonb(p) - 'public_token', 'team_name', t.name,
    'options', coalesce((select jsonb_agg((to_jsonb(o) - 'poll_id') || jsonb_build_object(
        'session_token', (select x.public_token from sessions x where x.from_option = o.id and x.status <> 'cancelled' order by x.created_at limit 1),
        'votes', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(v.guest_name, tm.nickname, pr.display_name), 'is_guest', v.user_id is null, 'device', v.guest_device is not null))
                           from poll_votes v left join profiles pr on pr.id = v.user_id
                           left join team_members tm on tm.user_id = v.user_id and tm.team_id = p.team_id
                           where v.option_id = o.id), '[]')) order by o.day, o.sort) from poll_options o where o.poll_id = p.id), '[]'))
  from polls p join teams t on t.id = p.team_id where p.public_token = public.link_tok('v', p_token)
$$;
