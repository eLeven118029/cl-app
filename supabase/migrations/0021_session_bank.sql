-- 0021 (2026-12-07): allow host to pick another member's or a manual bank account for a session.
-- Three modes on sessions:
--   1. default (host's own bank): pay_user_id is null and pay_bank_acc is null
--   2. another team member's bank: pay_user_id = member.user_id and pay_bank_acc is null
--   3. manual bank account: pay_user_id is null and pay_bank_acc is not null

alter table public.sessions
  add column if not exists pay_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists pay_bank_bin text,
  add column if not exists pay_bank_acc text,
  add column if not exists pay_bank_holder text;

-- Who can confirm/record payments for a session: host, co-hosts, team admins, or the member receiving the money.
create or replace function public.can_collect(s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.manages_session(s)
    or exists(select 1 from sessions x where x.id = s and x.pay_user_id = auth.uid() and x.pay_bank_acc is null)
$$;

drop policy if exists pay_claim on public.payments;
create policy pay_claim on public.payments for insert with check (
  public.can_collect(session_id)
  or (status = 'claimed' and exists(select 1 from registrations r where r.id = registration_id and r.user_id = auth.uid())));

drop policy if exists pay_manage on public.payments;
create policy pay_manage on public.payments for update using (public.can_collect(session_id));

drop policy if exists pay_del on public.payments;
create policy pay_del on public.payments for delete using (public.can_collect(session_id));

-- Public guest page: return the session's effective bank account and receiver name.
create or replace function public.public_session(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'session', to_jsonb(s) - 'public_token',
    'team_name', t.name,
    'venue', (select to_jsonb(v) from venues v where v.id = s.venue_id),
    'host', (select jsonb_build_object(
        'name', coalesce(tm.nickname, p.display_name),
        'bank_bin', case when s.pay_bank_acc is not null then s.pay_bank_bin when s.pay_user_id is not null then rp.bank_bin else p.bank_bin end,
        'bank_acc', case when s.pay_bank_acc is not null then s.pay_bank_acc when s.pay_user_id is not null then rp.bank_acc else p.bank_acc end,
        'bank_holder', case when s.pay_bank_acc is not null then s.pay_bank_holder when s.pay_user_id is not null then rp.bank_holder else p.bank_holder end,
        'receiver_name', case
          when s.pay_bank_acc is not null then nullif(trim(coalesce(s.pay_bank_holder, '')), '')
          when s.pay_user_id is not null and s.pay_user_id <> s.host_id then coalesce(rtm.nickname, rp.display_name)
          else null
        end,
        'is_other', (s.pay_bank_acc is not null or (s.pay_user_id is not null and s.pay_user_id <> s.host_id))
      )
      from profiles p
      left join team_members tm on tm.user_id = p.id and tm.team_id = s.team_id
      left join profiles rp on rp.id = s.pay_user_id
      left join team_members rtm on rtm.user_id = s.pay_user_id and rtm.team_id = s.team_id
      where p.id = s.host_id),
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

-- Push notifications: also notify pay_user_id on pay_claim, and notify host (not payee) on session_closed.
create or replace function public.push_messages(p_kind text, p_ref uuid, p_actor uuid)
returns table(user_id uuid, title text, body text, url text, tag text)
language plpgsql stable security definer set search_path = public as $$
declare s sessions; p polls; w text; nm text; sid uuid; n int;
begin
  if p_kind = 'member_new' then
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
    if sid is null then return; end if;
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
      from (
        select s.host_id uid
        union select c.user_id from session_cohosts c where c.session_id = s.id
        union select s.pay_user_id where p_kind = 'pay_claim' and s.pay_user_id is not null and s.pay_bank_acc is null
      ) h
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
    return query select x.uid, s.title || ': bạn cần trả ' || public.push_vnd(x.due), w, '/buoi/' || s.id, 's:' || s.id
      from (select r.user_id uid, c.total - coalesce((select sum(case when y.kind = 'refund' then -y.amount else y.amount end)
                    from payments y where y.registration_id = r.id and y.status = 'confirmed'), 0) due
            from registrations r join charges c on c.registration_id = r.id
            where r.session_id = s.id and r.user_id is not null
              and r.user_id is distinct from (case when s.pay_bank_acc is not null then null else coalesce(s.pay_user_id, s.host_id) end)) x
      where x.due > 0;
  end if;
end $$;
revoke execute on function public.push_messages(text, uuid, uuid) from public, anon, authenticated;
