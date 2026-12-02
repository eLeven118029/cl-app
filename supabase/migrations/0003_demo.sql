-- Demo mode: /demo signs in anonymously and calls demo_seed(), which builds a private
-- sample team (fake members, venue, shuttles, a poll and sessions in every state).
-- Requires "Allow anonymous sign-ins" in Supabase Auth settings.

-- Anonymous users have no name/email; the old trigger produced NULL and failed the signup.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name',
                   split_part(new.email,'@',1), ''),
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

-- Eight fixed fake people (no password, cannot sign in). Shared by every demo team.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select ('00000000-0000-4000-8000-00000000000' || n)::uuid, '00000000-0000-0000-0000-000000000000',
       'authenticated', 'authenticated', 'demo' || n || '@demo.invalid', '',
       '{"provider":"demo"}', jsonb_build_object('full_name', name), now(), now()
from (values (1,'Minh Nguyễn'),(2,'Hùng Trần'),(3,'Lan Phạm'),(4,'Tuấn Lê'),
             (5,'Hà Vũ'),(6,'Phong Đỗ'),(7,'Linh Bùi'),(8,'Quân Hoàng')) v(n, name)
on conflict (id) do nothing;

-- Minh hosts one of the sample sessions, so give him a (fake) account for the QR.
update public.profiles set bank_bin = '970436', bank_acc = '0123456789', bank_holder = 'NGUYEN VAN MINH'
where id = '00000000-0000-4000-8000-000000000001';

-- "Tối thứ 5" style title that matches the actual weekday of a date.
create or replace function public.demo_title(d date) returns text language sql immutable as $$
  select 'Tối ' || case extract(isodow from d) when 7 then 'Chủ nhật' else 'thứ ' || (extract(isodow from d)::int + 1) end
$$;

create or replace function public.demo_seed() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  f uuid[] := array(select ('00000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1,8) n);
  tid uuid; vid uuid; vb uuid; px uuid; pid uuid; o1 uuid; o2 uuid; o3 uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; r uuid; i int;
begin
  if me is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is not true then
    raise exception 'demo_only';
  end if;
  -- Idempotent: reopening /demo on the same device reuses the team.
  select team_id into tid from team_members where user_id = me limit 1;
  if tid is not null then return tid; end if;

  update profiles set display_name = 'Bạn', bank_bin = '970422', bank_acc = '0987654321', bank_holder = 'NGUYEN VAN BAN'
  where id = me;

  insert into teams(name, created_by) values ('Cầu lông thứ 3-5 (demo)', me) returning id into tid;
  insert into team_members(team_id, user_id, role) values (tid, me, 'admin');
  insert into team_members(team_id, user_id, role, nickname) values
    (tid, f[1], 'host', null), (tid, f[2], 'member', 'Hùng béo'), (tid, f[3], 'member', null),
    (tid, f[4], 'member', null), (tid, f[5], 'member', null), (tid, f[6], 'member', null),
    (tid, f[7], 'member', null), (tid, f[8], 'member', null);

  insert into venues(team_id, name, address, maps_url)
  values (tid, 'Sân Cầu Giấy', '123 Trần Duy Hưng, Cầu Giấy, Hà Nội', 'https://maps.google.com/?q=Trần+Duy+Hưng+Hà+Nội')
  returning id into vid;
  insert into venue_prices(venue_id, start_min, end_min, price_per_hour) values
    (vid, 300, 1020, 80000), (vid, 1020, 1320, 120000);
  insert into shuttles(team_id, name, tube_price) values (tid, 'VB', 200000) returning id into vb;
  insert into shuttles(team_id, name, tube_price) values (tid, 'Pro X', 240000) returning id into px;

  -- Poll for next week, half the team has voted.
  insert into polls(team_id, title, created_by) values (tid, 'Tuần sau đánh hôm nào?', me) returning id into pid;
  insert into poll_options(poll_id, day, part, sort) values (pid, current_date + 5, 'toi', 0) returning id into o1;
  insert into poll_options(poll_id, day, part, sort) values (pid, current_date + 7, 'toi', 1) returning id into o2;
  insert into poll_options(poll_id, day, part, sort) values (pid, current_date + 8, 'sang', 2) returning id into o3;
  insert into poll_votes(option_id, user_id) values (o1, f[1]), (o1, f[2]), (o1, f[3]), (o1, f[5]), (o2, f[1]), (o2, f[4]), (o3, f[6]);
  insert into poll_votes(option_id, guest_name, guest_device) values (o1, 'Khánh (bạn Lan)', 'demo-guest-1');

  -- 1) Tomorrow, still open for signups.
  insert into sessions(team_id, title, play_date, venue_id, host_id, status)
  values (tid, demo_title(current_date + 1), current_date + 1, vid, me, 'open') returning id into s1;
  insert into session_courts(session_id, label, start_min, end_min, est_price) values (s1, 'Sân 3', 1140, 1260, 240000);
  insert into registrations(session_id, user_id, created_at) values
    (s1, me, now() - interval '5 hours'), (s1, f[1], now() - interval '4 hours'), (s1, f[3], now() - interval '3 hours'),
    (s1, f[4], now() - interval '2 hours'), (s1, f[7], now() - interval '1 hour');
  insert into registrations(session_id, guest_name, guest_device, device_label, created_at)
  values (s1, 'Khánh Đặng', 'demo-guest-1', 'iPhone', now() - interval '30 minutes');

  -- 2) Tonight, list locked: ready for you to close (enter shuttles, court price).
  insert into sessions(team_id, title, play_date, venue_id, host_id, status)
  values (tid, demo_title(current_date), current_date, vid, me, 'locked') returning id into s2;
  insert into session_cohosts(session_id, user_id) values (s2, f[1]);
  insert into session_courts(session_id, label, start_min, end_min, est_price) values
    (s2, 'Sân 1', 1140, 1260, 240000), (s2, 'Sân 2', 1140, 1260, 240000);
  insert into registrations(session_id, user_id, created_at)
  select s2, x, now() - ((9 - n) || ' hours')::interval from unnest(array[me, f[1], f[2], f[3], f[5], f[6], f[8]]) with ordinality u(x, n);
  insert into registrations(session_id, guest_name, is_walkin, added_by) values (s2, 'Anh Dũng', true, me);

  -- 3) Last week, hosted by Minh: closed, you still owe him.
  insert into sessions(team_id, title, play_date, venue_id, host_id, status, closed_at)
  values (tid, demo_title(current_date - 5), current_date - 5, vid, f[1], 'closed', now() - interval '5 days') returning id into s3;
  insert into session_courts(session_id, label, start_min, end_min, est_price, actual_price) values (s3, 'Sân 2', 1140, 1260, 240000, 240000);
  insert into session_shuttles(session_id, shuttle_id, name, tube_price, qty) values (s3, vb, 'VB', 200000, 8);
  insert into registrations(session_id, user_id, created_at) select s3, x, now() - interval '7 days' from unnest(array[me, f[1], f[2], f[4], f[6], f[7]]) x;

  -- 4) Two weeks ago, hosted by you: closed, some paid, one claim waiting for you to confirm.
  insert into sessions(team_id, title, play_date, venue_id, host_id, status, closed_at)
  values (tid, demo_title(current_date - 8), current_date - 8, vid, me, 'closed', now() - interval '8 days') returning id into s4;
  insert into session_courts(session_id, label, start_min, end_min, est_price, actual_price) values
    (s4, 'Sân 1', 1140, 1260, 240000, 240000), (s4, 'Sân 4', 1140, 1260, 240000, 260000);
  insert into session_shuttles(session_id, shuttle_id, name, tube_price, qty) values
    (s4, vb, 'VB', 200000, 10), (s4, px, 'Pro X', 240000, 3);
  insert into registrations(session_id, user_id, created_at) select s4, x, now() - interval '10 days' from unnest(array[me, f[1], f[2], f[3], f[4], f[5], f[8]]) x;
  insert into registrations(session_id, guest_name, guest_device, device_label, created_at) values (s4, 'Khánh Đặng', 'demo-guest-1', 'iPhone', now() - interval '9 days 20 hours');

  -- Charges for the closed sessions, same rule as the app: shuttles and courts split evenly, each rounded up to 500đ.
  insert into charges(registration_id, session_id, shuttle_amt, court_amt, total)
  select g.id, g.session_id, sh, ct, sh + ct
  from registrations g
  cross join lateral (select count(*) n from registrations x where x.session_id = g.session_id) c
  cross join lateral (select ceil(coalesce(sum(tube_price / 12.0 * qty), 0) / c.n / 500) * 500 sh from session_shuttles where session_id = g.session_id) a
  cross join lateral (select ceil(sum(actual_price)::numeric / c.n / 500) * 500 ct from session_courts where session_id = g.session_id) b
  where g.session_id in (s3, s4);

  -- Hosts' own share counts as paid.
  insert into payments(session_id, registration_id, amount, kind, method, status)
  select g.session_id, g.id, c.total, 'pay', 'self', 'confirmed'
  from registrations g join charges c on c.registration_id = g.id
  join sessions s on s.id = g.session_id and s.host_id = g.user_id
  where g.session_id in (s3, s4);

  -- Session 3: Hùng and Phong paid Minh; you have not.
  insert into payments(session_id, registration_id, amount, kind, method, status, confirmed_by)
  select g.session_id, g.id, c.total, 'pay', 'transfer', 'confirmed', f[1]
  from registrations g join charges c on c.registration_id = g.id
  where g.session_id = s3 and g.user_id in (f[2], f[6]);

  -- Session 4: three confirmed, Lan says she transferred (waiting for you), the rest unpaid.
  insert into payments(session_id, registration_id, amount, kind, method, status, confirmed_by)
  select g.session_id, g.id, c.total, 'pay', case when g.user_id = f[2] then 'cash' else 'transfer' end, 'confirmed', me
  from registrations g join charges c on c.registration_id = g.id
  where g.session_id = s4 and g.user_id in (f[1], f[2], f[5]);
  insert into payments(session_id, registration_id, amount, kind, method, status)
  select g.session_id, g.id, c.total, 'pay', 'transfer', 'claimed'
  from registrations g join charges c on c.registration_id = g.id
  where g.session_id = s4 and g.user_id = f[3];

  insert into audit_log(team_id, session_id, actor_id, action, detail, created_at) values
    (tid, s4, me, 'session_create', jsonb_build_object('title', demo_title(current_date - 8)), now() - interval '10 days'),
    (tid, s4, me, 'lock', null, now() - interval '8 days 3 hours'),
    (tid, s4, me, 'session_close', jsonb_build_object('people', 8, 'per_person', (select total from charges where session_id = s4 limit 1)), now() - interval '8 days'),
    (tid, s4, f[3], 'claim_paid', jsonb_build_object('amount', (select total from charges where session_id = s4 limit 1)), now() - interval '7 days'),
    (tid, s2, me, 'session_create', jsonb_build_object('title', demo_title(current_date)), now() - interval '3 days'),
    (tid, s2, me, 'add_person', jsonb_build_object('name', 'Anh Dũng'), now() - interval '2 hours'),
    (tid, s2, me, 'lock', null, now() - interval '1 hour');

  return tid;
end $$;

revoke all on function public.demo_seed() from public, anon;
grant execute on function public.demo_seed() to authenticated;
