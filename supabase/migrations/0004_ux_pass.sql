-- UX pass (2026-12-02): session time + lock time, rejected claims, guests recognised by device
-- on the server, anyone can claim for a name on a closed session, poll options link to their session.

alter type public.pay_status add value if not exists 'rejected';

alter table public.sessions
  add column if not exists start_min int,
  add column if not exists end_min int,
  add column if not exists lock_at timestamptz;

-- Same as public_session(p_token), plus "me": this device's registration (guests who voted are
-- registered by device but never stored the id in their browser).
create or replace function public.public_session(p_token text, p_device text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.public_session(p_token) || jsonb_build_object('me',
    (select r.id from registrations r join sessions s on s.id = r.session_id
      where s.public_token = p_token and p_device is not null and r.guest_device = p_device limit 1))
$$;

-- Claim a transfer for any name in the session. The host confirms every claim against the bank,
-- so this only saves people who opened the link in another browser from a dead end.
create or replace function public.claim_for_reg(p_token text, p_reg uuid, p_amount int, p_kind public.pay_kind) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; r registrations;
begin
  if p_kind = 'refund' or p_amount <= 0 then raise exception 'invalid'; end if;
  select * into s from sessions where public_token = p_token;
  if s.id is null then raise exception 'not_found'; end if;
  if p_kind = 'pay' and s.status <> 'closed' then raise exception 'invalid'; end if;
  if s.status = 'cancelled' then raise exception 'invalid'; end if;
  select * into r from registrations where id = p_reg and session_id = s.id;
  if r.id is null then raise exception 'not_registered'; end if;
  insert into payments(session_id, registration_id, amount, kind, method) values (s.id, r.id, p_amount, p_kind, 'transfer');
  insert into audit_log(team_id, session_id, actor_id, actor_guest, action, detail)
  values (s.team_id, s.id, auth.uid(), case when auth.uid() is null then coalesce(r.guest_name, 'Khách') end,
          'claim_paid', jsonb_build_object('amount', p_amount));
end $$;

-- Poll options carry the session made from them, so the poll can point people to it.
create or replace function public.public_poll(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('poll', to_jsonb(p) - 'public_token', 'team_name', t.name,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'day', o.day, 'part', o.part,
        'session_token', (select x.public_token from sessions x where x.from_option = o.id and x.status <> 'cancelled' order by x.created_at limit 1),
        'votes', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(v.guest_name, tm.nickname, pr.display_name), 'is_guest', v.user_id is null, 'device', v.guest_device is not null))
                           from poll_votes v left join profiles pr on pr.id = v.user_id
                           left join team_members tm on tm.user_id = v.user_id and tm.team_id = p.team_id
                           where v.option_id = o.id), '[]')) order by o.day, o.sort) from poll_options o where o.poll_id = p.id), '[]'))
  from polls p join teams t on t.id = p.team_id where p.public_token = p_token
$$;

grant execute on function public.public_session(text, text), public.claim_for_reg(text, uuid, int, public.pay_kind) to anon, authenticated;

-- Demo: the demo user was called "Bạn", so guests read "Host: Bạn" as themselves.
update public.profiles p set display_name = 'Long'
where p.display_name = 'Bạn' and exists (select 1 from auth.users u where u.id = p.id and u.is_anonymous);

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

  update profiles set display_name = 'Long', bank_bin = '970422', bank_acc = '0987654321', bank_holder = 'NGUYEN VAN LONG'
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
