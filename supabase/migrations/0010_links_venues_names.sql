-- 0010 (2026-12-03): many named share links per session / poll / team (click count, revoke, optional team
-- invite on any link); hosts add venues while creating a session; guest names need not be two words, only
-- not the same as a name already there. Safe to run again.

-- ========== share links ==========
create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  kind text not null check (kind in ('b', 'v', 'moi')),   -- session, poll, team invite
  target uuid not null,                                    -- session id / poll id / team id
  token text not null unique default encode(gen_random_bytes(9), 'hex'),
  label text not null,
  main boolean not null default false,                     -- the session's / poll's own link (public_token)
  with_invite boolean not null default false,              -- opening it also lets people join the team
  clicks int not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists share_links_target on public.share_links(kind, target);
alter table public.share_links enable row level security;

-- Who manages the links of one target.
create or replace function public.link_can(p_kind text, p_target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'b' then coalesce((select public.manages_session(s.id) or public.is_admin(s.team_id) from sessions s where s.id = p_target), false)
    when 'v' then coalesce((select public.can_host(p.team_id) from polls p where p.id = p_target), false)
    when 'moi' then public.can_host(p_target)
    else false end
$$;

drop policy if exists sl_read on public.share_links;
create policy sl_read on public.share_links for select using (public.link_can(kind, target));

-- The session's / poll's own link gets a row as soon as it exists.
create or replace function public.share_links_main() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(new);
begin
  insert into share_links(team_id, kind, target, token, label, main, created_by)
  values (new.team_id, case when tg_table_name = 'sessions' then 'b' else 'v' end, new.id, new.public_token, 'Link chính', true,
          coalesce(r->>'host_id', r->>'created_by')::uuid)
  on conflict (token) do nothing;
  return null;
end $$;
drop trigger if exists sessions_main_link on public.sessions;
create trigger sessions_main_link after insert on public.sessions for each row execute function public.share_links_main();
drop trigger if exists polls_main_link on public.polls;
create trigger polls_main_link after insert on public.polls for each row execute function public.share_links_main();

insert into public.share_links(team_id, kind, target, token, label, main, created_by, created_at)
select team_id, 'b', id, public_token, 'Link chính', true, host_id, created_at from public.sessions on conflict (token) do nothing;
insert into public.share_links(team_id, kind, target, token, label, main, created_by, created_at)
select team_id, 'v', id, public_token, 'Link chính', true, created_by, created_at from public.polls on conflict (token) do nothing;
insert into public.share_links(team_id, kind, target, token, label, created_by, created_at, revoked_at)
select team_id, 'moi', team_id, token, 'Link mời', created_by, created_at,
       case when revoked or (expires_at is not null and expires_at <= now()) then now() end
from public.team_invites on conflict (token) do nothing;

-- Any live link of that kind → the target's own token (which the guest functions look up).
-- A revoked or unknown link resolves to itself and so finds nothing.
create or replace function public.link_tok(p_kind text, p_token text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case l.kind when 'b' then (select s.public_token from sessions s where s.id = l.target)
                       when 'v' then (select p.public_token from polls p where p.id = l.target) end
    from share_links l where l.token = p_token and l.kind = p_kind and l.revoked_at is null), p_token)
$$;

-- Team shown on a link that invites (no roles, emails or money).
create or replace function public.link_team(p_team uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('team_id', t.id, 'team_name', t.name, 'avatar_path', t.avatar_path,
    'count', (select count(*) from team_members m where m.team_id = t.id),
    'names', (select coalesce(jsonb_agg(n order by j), '[]') from (
      select coalesce(m.nickname, p.display_name) n, m.joined_at j from team_members m join profiles p on p.id = m.user_id
      where m.team_id = t.id order by m.joined_at limit 8) x))
  from teams t where t.id = p_team
$$;
revoke execute on function public.link_team(uuid) from public, anon, authenticated;

-- Opening a link: counts the click and says whether it still works, and which team it invites to.
create or replace function public.link_open(p_token text, p_count boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l share_links;
begin
  select * into l from share_links where token = p_token;
  if l.id is null then return jsonb_build_object('state', 'none'); end if;
  if l.revoked_at is not null then return jsonb_build_object('state', 'revoked', 'kind', l.kind); end if;
  if p_count then update share_links set clicks = clicks + 1 where id = l.id; end if;
  return jsonb_build_object('state', 'ok', 'kind', l.kind,
    'invite', case when l.kind = 'moi' or l.with_invite then public.link_team(l.team_id) end);
end $$;

create or replace function public.link_create(p_kind text, p_target uuid, p_label text, p_invite boolean) returns text
language plpgsql security definer set search_path = public as $$
declare tid uuid; tok text;
begin
  if not public.link_can(p_kind, p_target) then raise exception 'forbidden'; end if;
  tid := case p_kind when 'b' then (select team_id from sessions where id = p_target)
                     when 'v' then (select team_id from polls where id = p_target) else p_target end;
  if (p_invite or p_kind = 'moi') and not public.can_host(tid) then raise exception 'forbidden'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'label_required'; end if;
  insert into share_links(team_id, kind, target, label, with_invite, created_by)
  values (tid, p_kind, p_target, left(trim(p_label), 40), p_kind = 'moi' or p_invite, auth.uid()) returning token into tok;
  return tok;
end $$;

-- Revoking the own link changes the session's / poll's token, so the old one stops working everywhere,
-- and gives it a new own link.
create or replace function public.link_revoke(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l share_links; tok text := substr(md5(gen_random_uuid()::text), 1, 18);
begin
  select * into l from share_links where id = p_id;
  if l.id is null or not public.link_can(l.kind, l.target) then raise exception 'forbidden'; end if;
  if l.revoked_at is not null then return; end if;
  update share_links set revoked_at = now() where id = l.id;
  if l.kind = 'moi' then update team_invites set revoked = true where token = l.token; end if;
  if l.main then
    if l.kind = 'b' then update sessions set public_token = tok where id = l.target;
    else update polls set public_token = tok where id = l.target; end if;
    insert into share_links(team_id, kind, target, token, label, main, created_by)
    values (l.team_id, l.kind, l.target, tok, 'Link chính', true, auth.uid());
  end if;
end $$;

grant execute on function public.link_open(text, boolean) to anon, authenticated;

-- The old "new invite link" no longer replaces the others: it is one more team link.
create or replace function public.new_invite(p_team uuid, p_minutes int) returns text
language sql security definer set search_path = public as $$ select public.link_create('moi', p_team, 'Link mời', true) $$;
grant execute on function public.link_create(text, uuid, text, boolean), public.link_revoke(uuid) to authenticated;

-- ========== guest functions read any live link ==========
create or replace function public.public_session(p_token text) returns jsonb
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
  from sessions s join teams t on t.id = s.team_id where s.public_token = public.link_tok('b', p_token)
$$;

create or replace function public.public_session(p_token text, p_device text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.public_session(p_token) || jsonb_build_object('me',
    (select r.id from registrations r join sessions s on s.id = r.session_id
      where s.public_token = public.link_tok('b', p_token) and p_device is not null and r.guest_device = p_device limit 1))
$$;

-- One name is enough; the same name as someone already on the list is not (people could not tell them apart).
create or replace function public.guest_register(p_token text, p_name text, p_device text, p_label text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s sessions; rid uuid; n text := left(regexp_replace(trim(p_name), '\s+', ' ', 'g'), 60);
begin
  select * into s from sessions where public_token = public.link_tok('b', p_token);
  if s.id is null then raise exception 'not_found'; end if;
  if s.status <> 'open' then raise exception 'locked'; end if;
  if n = '' then raise exception 'name_required'; end if;
  if exists(select 1 from registrations r left join profiles p on p.id = r.user_id
            left join team_members tm on tm.user_id = r.user_id and tm.team_id = s.team_id
            where r.session_id = s.id and lower(coalesce(r.name_override, r.guest_name, tm.nickname, p.display_name)) = lower(n)) then
    raise exception 'name_taken';
  end if;
  insert into registrations(session_id, guest_name, guest_device, device_label)
  values (s.id, n, p_device, left(p_label, 40)) returning id into rid;
  insert into audit_log(team_id, session_id, actor_guest, action, detail)
  values (s.team_id, s.id, n, 'guest_register', jsonb_build_object('device', p_label));
  return rid;
end $$;

create or replace function public.guest_cancel(p_token text, p_device text) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; n text;
begin
  select * into s from sessions where public_token = public.link_tok('b', p_token);
  if s.status <> 'open' then raise exception 'locked'; end if;
  delete from registrations where session_id = s.id and guest_device = p_device returning guest_name into n;
  if n is not null then
    insert into audit_log(team_id, session_id, actor_guest, action) values (s.team_id, s.id, n, 'guest_cancel');
  end if;
end $$;

create or replace function public.guest_claim_paid(p_token text, p_device text, p_amount int, p_kind public.pay_kind) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; r registrations;
begin
  if p_kind = 'refund' or p_amount <= 0 then raise exception 'invalid'; end if;
  select * into s from sessions where public_token = public.link_tok('b', p_token);
  select * into r from registrations where session_id = s.id and guest_device = p_device;
  if r.id is null then raise exception 'not_registered'; end if;
  insert into payments(session_id, registration_id, amount, kind, method) values (s.id, r.id, p_amount, p_kind, 'transfer');
  insert into audit_log(team_id, session_id, actor_guest, action, detail)
  values (s.team_id, s.id, r.guest_name, 'claim_paid', jsonb_build_object('amount', p_amount));
end $$;

create or replace function public.claim_for_reg(p_token text, p_reg uuid, p_amount int, p_kind public.pay_kind) returns void
language plpgsql security definer set search_path = public as $$
declare s sessions; r registrations;
begin
  if p_kind = 'refund' or p_amount <= 0 then raise exception 'invalid'; end if;
  select * into s from sessions where public_token = public.link_tok('b', p_token);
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

create or replace function public.public_poll(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('poll', to_jsonb(p) - 'public_token', 'team_name', t.name,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'day', o.day, 'part', o.part,
        'session_token', (select x.public_token from sessions x where x.from_option = o.id and x.status <> 'cancelled' order by x.created_at limit 1),
        'votes', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(v.guest_name, tm.nickname, pr.display_name), 'is_guest', v.user_id is null, 'device', v.guest_device is not null))
                           from poll_votes v left join profiles pr on pr.id = v.user_id
                           left join team_members tm on tm.user_id = v.user_id and tm.team_id = p.team_id
                           where v.option_id = o.id), '[]')) order by o.day, o.sort) from poll_options o where o.poll_id = p.id), '[]'))
  from polls p join teams t on t.id = p.team_id where p.public_token = public.link_tok('v', p_token)
$$;

-- Same name rule as sign-up; the same phone voting on more days keeps its name.
create or replace function public.guest_vote(p_token text, p_option uuid, p_name text, p_device text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid; tid uuid; closed timestamptz; n text := left(regexp_replace(trim(p_name), '\s+', ' ', 'g'), 60);
begin
  select p.id, p.team_id, p.closed_at into pid, tid, closed from polls p join poll_options o on o.poll_id = p.id
   where p.public_token = public.link_tok('v', p_token) and o.id = p_option;
  if pid is null then raise exception 'not_found'; end if;
  if closed is not null then raise exception 'poll_closed'; end if;
  if p_on then
    if n = '' then raise exception 'name_required'; end if;
    if exists(select 1 from poll_votes v join poll_options o on o.id = v.option_id
              left join profiles pr on pr.id = v.user_id left join team_members tm on tm.user_id = v.user_id and tm.team_id = tid
              where o.poll_id = pid and v.guest_device is distinct from p_device
                and lower(coalesce(v.guest_name, tm.nickname, pr.display_name)) = lower(n)) then
      raise exception 'name_taken';
    end if;
    insert into poll_votes(option_id, guest_name, guest_device) values (p_option, n, p_device) on conflict do nothing;
  else
    delete from poll_votes where option_id = p_option and guest_device = p_device;
  end if;
end $$;

create or replace function public.play_board(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'session', jsonb_build_object('id', s.id, 'title', s.title, 'play_date', s.play_date, 'status', s.status, 'team_name', t.name),
    'can_manage', public.manages_session(s.id),
    'me', (select r.id from registrations r where r.session_id = s.id and r.user_id = auth.uid() limit 1),
    'regs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(r.name_override, r.guest_name, tm.nickname, p.display_name),
        'present', r.present, 'is_guest', r.user_id is null) order by r.created_at)
      from registrations r left join profiles p on p.id = r.user_id left join team_members tm on tm.user_id = r.user_id and tm.team_id = s.team_id
      where r.session_id = s.id), '[]'),
    'courts', coalesce((select jsonb_agg(jsonb_build_object('label', c.label, 'start_min', c.start_min, 'end_min', c.end_min) order by c.start_min)
      from session_courts c where c.session_id = s.id), '[]'),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('id', rd.id, 'no', rd.no, 'mode', rd.mode, 'courts', rd.courts,
        'started_at', rd.started_at, 'ended_at', rd.ended_at,
        'teams', coalesce((select jsonb_agg(to_jsonb(pt) - 'round_id' order by pt.no) from play_teams pt where pt.round_id = rd.id), '[]'),
        'matches', coalesce((select jsonb_agg(to_jsonb(x) - 'round_id' order by x.seq) from play_matches x where x.round_id = rd.id), '[]'))
        order by rd.no)
      from play_rounds rd where rd.session_id = s.id), '[]'))
  from sessions s join teams t on t.id = s.team_id where s.public_token = public.link_tok('b', p_token)
$$;

-- Court screens opened from any link listen on the session id (the token differs per link).
create or replace function public.play_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid;
begin
  begin
    r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    sid := coalesce((r->>'session_id')::uuid, (select session_id from play_rounds where id = (r->>'round_id')::uuid));
    if sid is not null then perform realtime.send(jsonb_build_object('at', now()), 'change', 'play:' || sid, false); end if;
  exception when others then null;
  end;
  return null;
end $$;

-- ========== team invites: any live invite link (a team link, or a session / poll link that invites) ==========
create or replace function public.invite_info(p_token text) returns table(team_id uuid, team_name text, inviter text, valid boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, coalesce(p.display_name, ''), l.revoked_at is null
  from share_links l join teams t on t.id = l.team_id left join profiles p on p.id = l.created_by
  where l.token = p_token and (l.kind = 'moi' or l.with_invite)
$$;

create or replace function public.invite_preview(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.link_team(l.team_id) || jsonb_build_object('valid', l.revoked_at is null)
  from share_links l where l.token = p_token and (l.kind = 'moi' or l.with_invite)
$$;

create or replace function public.join_team(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select team_id into tid from share_links where token = p_token and (kind = 'moi' or with_invite) and revoked_at is null;
  if tid is null then raise exception 'invite_invalid'; end if;
  insert into team_members(team_id, user_id) values (tid, auth.uid()) on conflict do nothing;
  return tid;
end $$;

-- ========== hosts (and co-hosts) add a venue while setting up a session ==========
drop policy if exists v_host_add on public.venues;
create policy v_host_add on public.venues for insert with check (public.can_host(team_id) or exists(
  select 1 from session_cohosts c join sessions s on s.id = c.session_id where s.team_id = venues.team_id and c.user_id = auth.uid()));
