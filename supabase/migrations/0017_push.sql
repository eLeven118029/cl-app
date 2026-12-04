-- 0017 (2026-12-04): push notifications to phones (Web Push).
-- A browser that turned notifications on is a row in push_subs. Table triggers put events in push_queue
-- and ping /api/push with the row id (pg_net, sent after commit). The route takes the row once
-- (push_take, service role only), sends with the VAPID key, and drops dead subscriptions.
-- Nothing here can fail the action that caused it: every trigger swallows its own errors.

create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;   -- no policies: RPCs below only
create index if not exists push_subs_user on public.push_subs(user_id);

create table if not exists public.push_queue (
  id bigint generated always as identity primary key,
  kind text not null,
  ref uuid not null,             -- id of the row that caused it (session, poll, registration, vote, payment; team for a new member)
  actor uuid,                    -- who did it; never notified about their own action
  dedupe text,                   -- same key within 2 minutes is sent once (a guest ticking 3 days)
  msgs jsonb,                    -- messages fixed when queued, for events whose rows are gone by send time (leave, disband)
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.push_queue enable row level security;
create index if not exists push_queue_dedupe on public.push_queue(dedupe, created_at) where dedupe is not null;

-- This browser turns notifications on / off for the signed-in account. Re-subscribing from another
-- account on the same browser moves the subscription to that account.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or coalesce(length(p_p256dh), 0) not between 40 and 200
     or coalesce(length(p_auth), 0) not between 10 and 100 then raise exception 'bad_subscription'; end if;
  insert into push_subs(endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke execute on function public.push_subscribe(text, text, text), public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text), public.push_unsubscribe(text) to authenticated;

-- "Thứ 7, 05/12 · 19:00"
create or replace function public.push_when(d date, m int) returns text
language sql immutable as $$
  select case extract(isodow from d)::int when 7 then 'CN' else 'Thứ ' || (extract(isodow from d)::int + 1) end
    || ', ' || to_char(d, 'DD/MM') || coalesce(' · ' || lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0'), '');
$$;
create or replace function public.push_vnd(n int) returns text
language sql immutable as $$ select replace(to_char(n, 'FM999,999,999'), ',', '.') || 'đ' $$;

-- Who gets what for one queued event.
create or replace function public.push_messages(p_kind text, p_ref uuid, p_actor uuid)
returns table(user_id uuid, title text, body text, url text, tag text)
language plpgsql stable security definer set search_path = public as $$
declare s sessions; p polls; w text; nm text; sid uuid; n int;
begin
  if p_kind = 'member_new' then   -- p_ref = team, p_actor = the person who just joined; admins hear about it
    select coalesce(tm.nickname, pr.display_name) into nm from team_members tm join profiles pr on pr.id = tm.user_id
      where tm.team_id = p_ref and tm.user_id = p_actor;
    if nm is null then return; end if;
    select count(*) into n from team_members where team_id = p_ref;
    return query select tm.user_id, nm || ' vừa vào team', (select name from teams where id = p_ref) || ' · ' || n || ' thành viên',
      '/team', 'm:' || p_ref from team_members tm where tm.team_id = p_ref and tm.role = 'admin' and tm.user_id <> p_actor;
    return;
  end if;

  if p_kind = 'poll_new' then
    select * into p from polls where id = p_ref;
    if p.id is null then return; end if;
    return query select tm.user_id, 'Vote lịch mới: ' || p.title, (select name from teams where id = p.team_id),
      '/v/' || p.public_token, 'v:' || p.id from team_members tm where tm.team_id = p.team_id and tm.user_id is distinct from p_actor;
    return;
  end if;

  if p_kind = 'vote_new' then
    select o.poll_id, coalesce(v.guest_name, tm.nickname, pr.display_name) into sid, nm
      from poll_votes v join poll_options o on o.id = v.option_id join polls pl on pl.id = o.poll_id
      left join profiles pr on pr.id = v.user_id left join team_members tm on tm.team_id = pl.team_id and tm.user_id = v.user_id
      where v.id = p_ref;
    if sid is null then return; end if;   -- already unticked
    select * into p from polls where id = sid;
    select count(distinct coalesce(v.user_id::text, v.guest_device, v.guest_name)) into n
      from poll_votes v join poll_options o on o.id = v.option_id where o.poll_id = p.id;
    return query select p.created_by, nm || ' vừa vote', p.title || ' · ' || n || ' người đã vote', '/v/' || p.public_token, 'v:' || p.id
      where p.created_by is distinct from p_actor;
    return;
  end if;

  if p_kind in ('reg_new', 'pay_claim') then
    if p_kind = 'reg_new' then
      select r.session_id, coalesce(r.name_override, r.guest_name, tm.nickname, pr.display_name) into sid, nm
        from registrations r join sessions ss on ss.id = r.session_id left join profiles pr on pr.id = r.user_id
        left join team_members tm on tm.team_id = ss.team_id and tm.user_id = r.user_id where r.id = p_ref;
    else
      select y.session_id, coalesce(r.name_override, r.guest_name, tm.nickname, pr.display_name) || ' đã chuyển ' || public.push_vnd(y.amount)
        into sid, nm
        from payments y join registrations r on r.id = y.registration_id join sessions ss on ss.id = y.session_id
        left join profiles pr on pr.id = r.user_id left join team_members tm on tm.team_id = ss.team_id and tm.user_id = r.user_id
        where y.id = p_ref and y.status = 'claimed';
    end if;
    if sid is null then return; end if;
    select * into s from sessions where id = sid;
    select count(*) into n from registrations where session_id = s.id;
    return query select h.uid,
        case when p_kind = 'reg_new' then nm || ' đăng ký ' || s.title else nm end,
        case when p_kind = 'reg_new' then n || ' người · ' || public.push_when(s.play_date, s.start_min) else s.title || ' · chờ bạn xác nhận' end,
        case when p_kind = 'reg_new' then '/buoi/' || s.id else '/buoi/' || s.id || '/thu-tien' end,
        case when p_kind = 'reg_new' then 'r:' || s.id else 'pay:' || p_ref end
      from (select s.host_id uid union select c.user_id from session_cohosts c where c.session_id = s.id) h
      where h.uid is distinct from p_actor;
    return;
  end if;

  select * into s from sessions where id = p_ref;
  if s.id is null then return; end if;
  w := public.push_when(s.play_date, s.start_min);
  if p_kind = 'session_new' then
    return query select tm.user_id, s.title || ' mở đăng ký', w || ' · ' || (select name from teams where id = s.team_id),
      '/buoi/' || s.id, 's:' || s.id from team_members tm where tm.team_id = s.team_id and tm.user_id is distinct from p_actor;
  elsif p_kind = 'session_locked' then
    return query select distinct r.user_id, s.title || ': đã chốt danh sách', w, '/buoi/' || s.id, 's:' || s.id
      from registrations r where r.session_id = s.id and r.user_id is not null and r.user_id is distinct from p_actor;
  elsif p_kind = 'session_closed' then
    -- What each person still owes once the session is closed: charge minus confirmed payments (refunds back).
    return query select x.uid, s.title || ': bạn cần trả ' || public.push_vnd(x.due), w, '/buoi/' || s.id, 's:' || s.id
      from (select r.user_id uid, c.total - coalesce((select sum(case when y.kind = 'refund' then -y.amount else y.amount end)
                    from payments y where y.registration_id = r.id and y.status = 'confirmed'), 0) due
            from registrations r join charges c on c.registration_id = r.id
            where r.session_id = s.id and r.user_id is not null and r.user_id <> s.host_id) x
      where x.due > 0;
  end if;
end $$;
revoke execute on function public.push_messages(text, uuid, uuid) from public, anon, authenticated;

-- Queue an event and wake the sender, but only if one of the recipients has a phone signed up.
create or replace function public.push_enqueue(p_kind text, p_ref uuid, p_dedupe text default null, p_msgs jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare qid bigint;
begin
  if p_msgs is not null then
    if not exists(select 1 from jsonb_to_recordset(p_msgs) m(user_id uuid) join push_subs ps on ps.user_id = m.user_id) then return; end if;
  elsif not exists(select 1 from public.push_messages(p_kind, p_ref, auth.uid()) m join push_subs ps on ps.user_id = m.user_id) then return; end if;
  if p_dedupe is not null and exists(select 1 from push_queue where dedupe = p_dedupe and created_at > now() - interval '2 minutes') then return; end if;
  insert into push_queue(kind, ref, actor, dedupe, msgs) values (p_kind, p_ref, auth.uid(), p_dedupe, p_msgs) returning id into qid;
  perform net.http_post(url := 'https://cl-app-brown.vercel.app/api/push', body := jsonb_build_object('id', qid));
end $$;
drop function if exists public.push_enqueue(text, uuid, text);
revoke execute on function public.push_enqueue(text, uuid, text, jsonb) from public, anon, authenticated;

-- The route takes an event exactly once and gets every message with its subscription.
create or replace function public.push_take(p_id bigint)
returns table(endpoint text, p256dh text, auth text, title text, body text, url text, tag text)
language plpgsql security definer set search_path = public as $$
declare q push_queue;
begin
  update push_queue set sent_at = now() where id = p_id and sent_at is null returning * into q;
  if q.id is null then return; end if;
  if q.msgs is not null then
    return query select ps.endpoint, ps.p256dh, ps.auth, m.title, m.body, m.url, m.tag
      from jsonb_to_recordset(q.msgs) m(user_id uuid, title text, body text, url text, tag text) join push_subs ps on ps.user_id = m.user_id;
    return;
  end if;
  return query select ps.endpoint, ps.p256dh, ps.auth, m.title, m.body, m.url, m.tag
    from public.push_messages(q.kind, q.ref, q.actor) m join push_subs ps on ps.user_id = m.user_id;
end $$;
revoke execute on function public.push_take(bigint) from public, anon, authenticated;
grant execute on function public.push_take(bigint) to service_role;

create or replace function public.push_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_table_name = 'sessions' then
      if tg_op = 'INSERT' and new.status = 'open' then perform public.push_enqueue('session_new', new.id);
      elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('locked', 'closed') then
        perform public.push_enqueue('session_' || new.status, new.id);
      end if;
    elsif tg_table_name = 'polls' then
      perform public.push_enqueue('poll_new', new.id);
    elsif tg_table_name = 'poll_votes' then
      perform public.push_enqueue('vote_new', new.id,
        'v:' || (select poll_id from poll_options where id = new.option_id) || ':' || coalesce(new.user_id::text, new.guest_device, new.guest_name));
    elsif tg_table_name = 'registrations' then
      if new.added_by is null and not new.is_walkin then perform public.push_enqueue('reg_new', new.id); end if;
    elsif tg_table_name = 'team_members' and tg_op = 'INSERT' then
      if new.user_id = auth.uid() and new.role <> 'admin' then perform public.push_enqueue('member_new', new.team_id); end if;
    elsif tg_table_name = 'team_members' then
      -- Left on their own (not removed by an admin, not the whole team being deleted): tell the admins.
      if old.user_id = auth.uid() and exists(select 1 from teams where id = old.team_id) then
        perform public.push_enqueue('member_left', old.team_id, null, (
          select jsonb_agg(jsonb_build_object('user_id', tm.user_id,
            'title', coalesce(old.nickname, (select display_name from profiles where id = old.user_id)) || ' đã rời team',
            'body', t.name || ' · ' || (select count(*) from team_members where team_id = t.id) || ' thành viên',
            'url', '/team', 'tag', 'm:' || t.id))
          from team_members tm join teams t on t.id = tm.team_id where tm.team_id = old.team_id and tm.role = 'admin'));
      end if;
    elsif tg_table_name = 'teams' then
      -- Runs before the delete, while the member list still exists.
      perform public.push_enqueue('team_gone', old.id, null, (
        select jsonb_agg(jsonb_build_object('user_id', tm.user_id, 'title', old.name || ' đã giải tán',
          'body', 'Bởi ' || coalesce((select coalesce(x.nickname, p.display_name) from team_members x join profiles p on p.id = x.user_id
                                       where x.team_id = old.id and x.user_id = auth.uid()), 'quản trị'),
          'url', '/buoi', 'tag', 't:' || old.id))
        from team_members tm where tm.team_id = old.id and tm.user_id is distinct from auth.uid()));
    elsif tg_table_name = 'payments' then
      if new.status = 'claimed' and new.kind <> 'refund' then perform public.push_enqueue('pay_claim', new.id); end if;
    end if;
  exception when others then null;   -- a notification never blocks the action itself
  end;
  if tg_when = 'BEFORE' then return old; end if;
  return null;
end $$;

drop trigger if exists push_sessions on public.sessions;
create trigger push_sessions after insert or update of status on public.sessions for each row execute function public.push_trigger();
drop trigger if exists push_polls on public.polls;
create trigger push_polls after insert on public.polls for each row execute function public.push_trigger();
drop trigger if exists push_votes on public.poll_votes;
create trigger push_votes after insert on public.poll_votes for each row execute function public.push_trigger();
drop trigger if exists push_regs on public.registrations;
create trigger push_regs after insert on public.registrations for each row execute function public.push_trigger();
drop trigger if exists push_payments on public.payments;
create trigger push_payments after insert on public.payments for each row execute function public.push_trigger();
drop trigger if exists push_members on public.team_members;
create trigger push_members after insert or delete on public.team_members for each row execute function public.push_trigger();
drop trigger if exists push_teams on public.teams;
create trigger push_teams before delete on public.teams for each row execute function public.push_trigger();
