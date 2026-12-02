-- CL: schema + row level security. Money is integers in VND.

-- ========== profiles ==========
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  avatar_url text,
  bank_bin text,
  bank_acc text,
  bank_holder text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ========== teams ==========
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create type public.team_role as enum ('admin','host','member');

create table public.team_members (
  team_id uuid references public.teams on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  role public.team_role not null default 'member',
  nickname text,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  token text not null unique default encode(gen_random_bytes(12),'hex'),
  expires_at timestamptz,             -- null = never
  revoked boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- role helpers (security definer so policies can call them without recursion)
create function public.team_role_of(t uuid) returns public.team_role
language sql stable security definer set search_path = public as $$
  select role from team_members where team_id = t and user_id = auth.uid()
$$;
create function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from team_members where team_id = t and user_id = auth.uid())
$$;
create function public.is_admin(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role_of(t) = 'admin', false)
$$;
create function public.can_host(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.team_role_of(t) in ('admin','host'), false)
$$;

-- create team => creator becomes admin
create function public.create_team(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  insert into teams(name, created_by) values (trim(p_name), auth.uid()) returning id into tid;
  insert into team_members(team_id, user_id, role) values (tid, auth.uid(), 'admin');
  return tid;
end $$;

-- new invite revokes older ones (old link stops working)
create function public.new_invite(p_team uuid, p_minutes int) returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if not public.can_host(p_team) then raise exception 'forbidden'; end if;
  update team_invites set revoked = true where team_id = p_team and not revoked;
  insert into team_invites(team_id, expires_at, created_by)
  values (p_team, case when p_minutes is null then null else now() + make_interval(mins => p_minutes) end, auth.uid())
  returning token into tok;
  return tok;
end $$;

-- read invite before signing in (shows team name)
create function public.invite_info(p_token text) returns table(team_id uuid, team_name text, inviter text, valid boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, p.display_name,
         (not i.revoked and (i.expires_at is null or i.expires_at > now()))
  from team_invites i join teams t on t.id = i.team_id join profiles p on p.id = i.created_by
  where i.token = p_token
$$;

create function public.join_team(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select team_id into tid from team_invites
   where token = p_token and not revoked and (expires_at is null or expires_at > now());
  if tid is null then raise exception 'invite_invalid'; end if;
  insert into team_members(team_id, user_id) values (tid, auth.uid()) on conflict do nothing;
  return tid;
end $$;

-- ========== venues & shuttles ==========
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  name text not null,
  address text,
  maps_url text,
  created_at timestamptz not null default now()
);
create table public.venue_prices (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues on delete cascade,
  start_min int not null check (start_min between 0 and 1440),
  end_min int not null check (end_min between 0 and 1440 and end_min > start_min),
  price_per_hour int not null check (price_per_hour >= 0)
);
create table public.shuttles (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  name text not null,
  tube_price int not null check (tube_price >= 0),
  image_path text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ========== polls ==========
create table public.polls (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  title text not null,
  public_token text not null unique default encode(gen_random_bytes(9),'hex'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls on delete cascade,
  day date not null,
  part text check (part in ('sang','chieu','toi')),
  sort int not null default 0
);
create table public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.poll_options on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  guest_name text,
  guest_device text,
  created_at timestamptz not null default now(),
  check ((user_id is not null) <> (guest_name is not null))
);
create unique index poll_votes_user on public.poll_votes(option_id, user_id) where user_id is not null;
create unique index poll_votes_guest on public.poll_votes(option_id, guest_device) where guest_device is not null;

-- ========== sessions ==========
create type public.session_status as enum ('open','locked','closed','cancelled');

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  title text not null,
  play_date date not null,
  venue_id uuid references public.venues on delete set null,
  host_id uuid not null references public.profiles(id),
  status public.session_status not null default 'open',
  public_token text not null unique default encode(gen_random_bytes(9),'hex'),
  from_option uuid references public.poll_options on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create table public.session_cohosts (
  session_id uuid references public.sessions on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  primary key (session_id, user_id)
);
create table public.session_courts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  label text not null,
  start_min int not null,
  end_min int not null check (end_min > start_min),
  est_price int not null default 0,
  actual_price int
);
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  guest_name text,
  guest_device text,       -- random id kept in the guest's browser
  device_label text,       -- "iPhone", "Samsung SM-S918"...
  name_override text,      -- admin-set name for this session
  added_by uuid references public.profiles(id),
  is_walkin boolean not null default false,
  created_at timestamptz not null default now(),
  check ((user_id is not null) <> (guest_name is not null))
);
create unique index reg_user on public.registrations(session_id, user_id) where user_id is not null;
create unique index reg_device on public.registrations(session_id, guest_device) where guest_device is not null;

-- prices snapshot + quantities at close
create table public.session_shuttles (
  session_id uuid references public.sessions on delete cascade,
  shuttle_id uuid references public.shuttles on delete set null,
  name text not null,
  tube_price int not null,
  qty int not null check (qty >= 0),
  primary key (session_id, name)
);
-- per-person amount computed at close (recomputed on reopen+close)
create table public.charges (
  registration_id uuid primary key references public.registrations on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  shuttle_amt int not null,
  court_amt int not null,
  total int not null
);
create type public.pay_kind as enum ('prepay','pay','refund');
create type public.pay_status as enum ('claimed','confirmed');
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  registration_id uuid not null references public.registrations on delete cascade,
  amount int not null check (amount > 0),
  kind public.pay_kind not null,
  method text not null check (method in ('transfer','cash','self')),
  status public.pay_status not null default 'claimed',
  created_at timestamptz not null default now(),
  confirmed_by uuid references public.profiles(id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams on delete cascade,
  session_id uuid references public.sessions on delete cascade,
  actor_id uuid references public.profiles(id),
  actor_guest text,
  action text not null,
  detail jsonb,
  created_at timestamptz not null default now()
);

create function public.session_team(s uuid) returns uuid
language sql stable security definer set search_path = public as $$ select team_id from sessions where id = s $$;
create function public.manages_session(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from sessions x where x.id = s and (
      x.host_id = auth.uid()
      or public.is_admin(x.team_id)
      or exists(select 1 from session_cohosts c where c.session_id = s and c.user_id = auth.uid())))
$$;

-- ========== RLS ==========
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.venues enable row level security;
alter table public.venue_prices enable row level security;
alter table public.shuttles enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.sessions enable row level security;
alter table public.session_cohosts enable row level security;
alter table public.session_courts enable row level security;
alter table public.registrations enable row level security;
alter table public.session_shuttles enable row level security;
alter table public.charges enable row level security;
alter table public.payments enable row level security;
alter table public.audit_log enable row level security;

-- profiles: self full; teammates read
create policy p_self on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy p_teammates on public.profiles for select using (exists (
  select 1 from team_members a join team_members b on a.team_id = b.team_id
  where a.user_id = auth.uid() and b.user_id = profiles.id));

create policy t_read on public.teams for select using (public.is_member(id));
create policy t_admin on public.teams for update using (public.is_admin(id));
create policy t_delete on public.teams for delete using (public.is_admin(id));

create policy tm_read on public.team_members for select using (public.is_member(team_id));
create policy tm_admin_upd on public.team_members for update using (public.is_admin(team_id));
create policy tm_del on public.team_members for delete using (public.is_admin(team_id) or user_id = auth.uid());

create policy ti_read on public.team_invites for select using (public.can_host(team_id));

create policy v_read on public.venues for select using (public.is_member(team_id));
create policy v_admin on public.venues for all using (public.is_admin(team_id)) with check (public.is_admin(team_id));
create policy vp_read on public.venue_prices for select using (exists(select 1 from venues v where v.id = venue_id and public.is_member(v.team_id)));
create policy vp_admin on public.venue_prices for all using (exists(select 1 from venues v where v.id = venue_id and public.is_admin(v.team_id)))
  with check (exists(select 1 from venues v where v.id = venue_id and public.is_admin(v.team_id)));
create policy sh_read on public.shuttles for select using (public.is_member(team_id));
create policy sh_admin on public.shuttles for all using (public.is_admin(team_id)) with check (public.is_admin(team_id));

create policy po_read on public.polls for select using (public.is_member(team_id));
create policy po_host on public.polls for all using (public.can_host(team_id)) with check (public.can_host(team_id));
create policy pop_read on public.poll_options for select using (exists(select 1 from polls p where p.id = poll_id and public.is_member(p.team_id)));
create policy pop_host on public.poll_options for all using (exists(select 1 from polls p where p.id = poll_id and public.can_host(p.team_id)))
  with check (exists(select 1 from polls p where p.id = poll_id and public.can_host(p.team_id)));
create policy pv_read on public.poll_votes for select using (exists(select 1 from poll_options o join polls p on p.id = o.poll_id where o.id = option_id and public.is_member(p.team_id)));
create policy pv_self on public.poll_votes for insert with check (user_id = auth.uid() and exists(select 1 from poll_options o join polls p on p.id = o.poll_id where o.id = option_id and public.is_member(p.team_id)));
create policy pv_self_del on public.poll_votes for delete using (user_id = auth.uid());

create policy s_read on public.sessions for select using (public.is_member(team_id));
create policy s_create on public.sessions for insert with check (public.can_host(team_id) and host_id = auth.uid());
create policy s_manage on public.sessions for update using (public.manages_session(id));
create policy s_delete on public.sessions for delete using (host_id = auth.uid() or public.is_admin(team_id));

create policy sc_read on public.session_cohosts for select using (public.is_member(public.session_team(session_id)));
create policy sc_manage on public.session_cohosts for all using (public.manages_session(session_id)) with check (public.manages_session(session_id));
create policy ct_read on public.session_courts for select using (public.is_member(public.session_team(session_id)));
create policy ct_manage on public.session_courts for all using (public.manages_session(session_id)) with check (public.manages_session(session_id));

create policy r_read on public.registrations for select using (public.is_member(public.session_team(session_id)));
-- members register themselves only while open
create policy r_self_ins on public.registrations for insert with check (
  (user_id = auth.uid() and public.is_member(public.session_team(session_id))
     and exists(select 1 from sessions s where s.id = session_id and s.status = 'open'))
  or public.manages_session(session_id));
create policy r_self_del on public.registrations for delete using (
  (user_id = auth.uid() and exists(select 1 from sessions s where s.id = session_id and s.status = 'open'))
  or public.manages_session(session_id));
create policy r_manage_upd on public.registrations for update using (public.manages_session(session_id));

create policy ss_read on public.session_shuttles for select using (public.is_member(public.session_team(session_id)));
create policy ss_manage on public.session_shuttles for all using (public.manages_session(session_id)) with check (public.manages_session(session_id));
create policy ch_read on public.charges for select using (public.is_member(public.session_team(session_id)));
create policy ch_manage on public.charges for all using (public.manages_session(session_id)) with check (public.manages_session(session_id));

create policy pay_read on public.payments for select using (public.is_member(public.session_team(session_id)));
-- payer claims for own registration; managers do anything
create policy pay_claim on public.payments for insert with check (
  public.manages_session(session_id)
  or (status = 'claimed' and exists(select 1 from registrations r where r.id = registration_id and r.user_id = auth.uid())));
create policy pay_manage on public.payments for update using (public.manages_session(session_id));
create policy pay_del on public.payments for delete using (public.manages_session(session_id));

create policy log_read on public.audit_log for select using (public.is_member(team_id));
create policy log_ins on public.audit_log for insert with check (public.is_member(team_id) and actor_id = auth.uid());

-- ========== guest (no login) access via public token ==========
create function public.public_session(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'session', to_jsonb(s) - 'public_token',
    'team_name', t.name,
    'venue', (select to_jsonb(v) from venues v where v.id = s.venue_id),
    'host', (select jsonb_build_object('name', coalesce(tm.nickname, p.display_name), 'bank_bin', p.bank_bin, 'bank_acc', p.bank_acc, 'bank_holder', p.bank_holder)
             from profiles p left join team_members tm on tm.user_id = p.id and tm.team_id = s.team_id where p.id = s.host_id),
    'courts', coalesce((select jsonb_agg(to_jsonb(c) order by c.start_min) from session_courts c where c.session_id = s.id), '[]'),
    'regs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'is_guest', r.user_id is null,
        'name', coalesce(r.name_override, r.guest_name, tm.nickname, p.display_name),
        'device_label', r.device_label, 'created_at', r.created_at,
        'device', r.guest_device is not null) order by r.created_at)
      from registrations r left join profiles p on p.id = r.user_id
      left join team_members tm on tm.user_id = r.user_id and tm.team_id = s.team_id
      where r.session_id = s.id), '[]'),
    'charges', coalesce((select jsonb_agg(to_jsonb(c)) from charges c where c.session_id = s.id), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('registration_id', y.registration_id, 'amount', y.amount, 'kind', y.kind, 'status', y.status))
                          from payments y where y.session_id = s.id), '[]')
  )
  from sessions s join teams t on t.id = s.team_id where s.public_token = p_token
$$;

create function public.guest_register(p_token text, p_name text, p_device text, p_label text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s sessions; rid uuid;
begin
  select * into s from sessions where public_token = p_token;
  if s.id is null then raise exception 'not_found'; end if;
  if s.status <> 'open' then raise exception 'locked'; end if;
  if array_length(regexp_split_to_array(trim(p_name), '\s+'), 1) < 2 then raise exception 'full_name_required'; end if;
  insert into registrations(session_id, guest_name, guest_device, device_label)
  values (s.id, trim(p_name), p_device, left(p_label, 40)) returning id into rid;
  insert into audit_log(team_id, session_id, actor_guest, action, detail)
  values (s.team_id, s.id, trim(p_name), 'guest_register', jsonb_build_object('device', p_label));
  return rid;
end $$;

create function public.guest_cancel(p_token text, p_device text) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; n text;
begin
  select * into s from sessions where public_token = p_token;
  if s.status <> 'open' then raise exception 'locked'; end if;
  delete from registrations where session_id = s.id and guest_device = p_device returning guest_name into n;
  if n is not null then
    insert into audit_log(team_id, session_id, actor_guest, action) values (s.team_id, s.id, n, 'guest_cancel');
  end if;
end $$;

create function public.guest_claim_paid(p_token text, p_device text, p_amount int, p_kind public.pay_kind) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; r registrations;
begin
  if p_kind = 'refund' or p_amount <= 0 then raise exception 'invalid'; end if;
  select * into s from sessions where public_token = p_token;
  select * into r from registrations where session_id = s.id and guest_device = p_device;
  if r.id is null then raise exception 'not_registered'; end if;
  insert into payments(session_id, registration_id, amount, kind, method) values (s.id, r.id, p_amount, p_kind, 'transfer');
  insert into audit_log(team_id, session_id, actor_guest, action, detail)
  values (s.team_id, s.id, r.guest_name, 'claim_paid', jsonb_build_object('amount', p_amount));
end $$;

-- public poll (guests vote by full name)
create function public.public_poll(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('poll', to_jsonb(p) - 'public_token', 'team_name', t.name,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'day', o.day, 'part', o.part,
        'votes', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(v.guest_name, tm.nickname, pr.display_name), 'is_guest', v.user_id is null, 'device', v.guest_device is not null))
                           from poll_votes v left join profiles pr on pr.id = v.user_id
                           left join team_members tm on tm.user_id = v.user_id and tm.team_id = p.team_id
                           where v.option_id = o.id), '[]')) order by o.day, o.sort) from poll_options o where o.poll_id = p.id), '[]'))
  from polls p join teams t on t.id = p.team_id where p.public_token = p_token
$$;

create function public.guest_vote(p_token text, p_option uuid, p_name text, p_device text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  select p.id into pid from polls p join poll_options o on o.poll_id = p.id where p.public_token = p_token and o.id = p_option;
  if pid is null then raise exception 'not_found'; end if;
  if p_on then
    if array_length(regexp_split_to_array(trim(p_name), '\s+'), 1) < 2 then raise exception 'full_name_required'; end if;
    insert into poll_votes(option_id, guest_name, guest_device) values (p_option, trim(p_name), p_device) on conflict do nothing;
  else
    delete from poll_votes where option_id = p_option and guest_device = p_device;
  end if;
end $$;

-- grants for anon on public RPCs only
grant execute on function public.public_session(text), public.guest_register(text,text,text,text),
  public.guest_cancel(text,text), public.guest_claim_paid(text,text,int,public.pay_kind),
  public.public_poll(text), public.guest_vote(text,uuid,text,text,boolean), public.invite_info(text) to anon;

-- storage bucket for shuttle photos (public read, team admins write via app path team_id/...)
insert into storage.buckets (id, name, public) values ('shuttles','shuttles', true) on conflict do nothing;
create policy "shuttle img admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'shuttles' and public.is_admin(((storage.foldername(name))[1])::uuid));
create policy "shuttle img admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'shuttles' and public.is_admin(((storage.foldername(name))[1])::uuid));
