-- 0012 (2026-12-03): links can expire; suggestions for admins (a court price or a shuttle type the team
-- does not have yet); some people cover the court or shuttle cost for everyone. Safe to run again.

-- ========== link expiry ==========
alter table public.share_links add column if not exists expires_at timestamptz;

create or replace function public.link_tok(p_kind text, p_token text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case l.kind when 'b' then (select s.public_token from sessions s where s.id = l.target)
                       when 'v' then (select p.public_token from polls p where p.id = l.target) end
    from share_links l where l.token = p_token and l.kind = p_kind and l.revoked_at is null
      and (l.expires_at is null or l.expires_at > now())), p_token)
$$;

-- An expired link answers like a revoked one, with expired = true (pages show "hết hạn").
create or replace function public.link_open(p_token text, p_count boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l share_links;
begin
  select * into l from share_links where token = p_token;
  if l.id is null then return jsonb_build_object('state', 'none'); end if;
  if l.revoked_at is not null then return jsonb_build_object('state', 'revoked', 'kind', l.kind); end if;
  if l.expires_at is not null and l.expires_at <= now() then return jsonb_build_object('state', 'revoked', 'kind', l.kind, 'expired', true); end if;
  if p_count then update share_links set clicks = clicks + 1 where id = l.id; end if;
  return jsonb_build_object('state', 'ok', 'kind', l.kind,
    'invite', case when l.kind = 'moi' or l.with_invite then public.link_team(l.team_id) end);
end $$;

drop function if exists public.link_create(text, uuid, text, boolean);
create or replace function public.link_create(p_kind text, p_target uuid, p_label text, p_invite boolean, p_minutes int default null) returns text
language plpgsql security definer set search_path = public as $$
declare tid uuid; tok text;
begin
  if not public.link_can(p_kind, p_target) then raise exception 'forbidden'; end if;
  tid := case p_kind when 'b' then (select team_id from sessions where id = p_target)
                     when 'v' then (select team_id from polls where id = p_target) else p_target end;
  if (p_invite or p_kind = 'moi') and not public.can_host(tid) then raise exception 'forbidden'; end if;
  if coalesce(trim(p_label), '') = '' then raise exception 'label_required'; end if;
  if p_minutes is not null and p_minutes <= 0 then raise exception 'invalid'; end if;
  insert into share_links(team_id, kind, target, label, with_invite, created_by, expires_at)
  values (tid, p_kind, p_target, left(trim(p_label), 40), p_kind = 'moi' or p_invite, auth.uid(),
          case when p_minutes is null then null else now() + make_interval(mins => p_minutes) end)
  returning token into tok;
  return tok;
end $$;
grant execute on function public.link_create(text, uuid, text, boolean, int) to authenticated;

create or replace function public.new_invite(p_team uuid, p_minutes int) returns text
language sql security definer set search_path = public as $$ select public.link_create('moi', p_team, 'Link mời', true, p_minutes) $$;

create or replace function public.invite_info(p_token text) returns table(team_id uuid, team_name text, inviter text, valid boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, coalesce(p.display_name, ''), l.revoked_at is null and (l.expires_at is null or l.expires_at > now())
  from share_links l join teams t on t.id = l.team_id left join profiles p on p.id = l.created_by
  where l.token = p_token and (l.kind = 'moi' or l.with_invite)
$$;

create or replace function public.invite_preview(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.link_team(l.team_id) || jsonb_build_object('valid', l.revoked_at is null and (l.expires_at is null or l.expires_at > now()))
  from share_links l where l.token = p_token and (l.kind = 'moi' or l.with_invite)
$$;

create or replace function public.join_team(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select team_id into tid from share_links where token = p_token and (kind = 'moi' or with_invite)
    and revoked_at is null and (expires_at is null or expires_at > now());
  if tid is null then raise exception 'invite_invalid'; end if;
  insert into team_members(team_id, user_id) values (tid, auth.uid()) on conflict do nothing;
  return tid;
end $$;

-- ========== suggestions for admins ==========
-- A host typed a court price for hours the venue's table has no price for, or used a shuttle type the
-- team does not have. Admins see them in the Team tab and add them (+) or drop them (−).
create table if not exists public.team_suggestions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams on delete cascade,
  kind text not null check (kind in ('price', 'shuttle')),
  venue_id uuid references public.venues on delete cascade,
  start_min int, end_min int, price_per_hour int,       -- price
  name text, tube_price int,                            -- shuttle
  session_id uuid references public.sessions on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
-- One open suggestion per gap / shuttle name: a second one is refused (the app ignores that error).
create unique index if not exists team_suggestions_open on public.team_suggestions
  (team_id, kind, coalesce(venue_id::text, ''), coalesce(start_min, -1), coalesce(end_min, -1), lower(coalesce(name, '')))
  where done_at is null;
alter table public.team_suggestions enable row level security;
drop policy if exists ts_add on public.team_suggestions;
create policy ts_add on public.team_suggestions for insert with check (public.is_member(team_id) and created_by = auth.uid());
drop policy if exists ts_read on public.team_suggestions;
create policy ts_read on public.team_suggestions for select using (public.is_admin(team_id));
drop policy if exists ts_done on public.team_suggestions;
create policy ts_done on public.team_suggestions for update using (public.is_admin(team_id)) with check (public.is_admin(team_id));

-- ========== covering costs ==========
-- Registrations that pay the whole court / shuttle cost between them; null = everyone shares it.
alter table public.sessions add column if not exists court_payers uuid[];
alter table public.sessions add column if not exists shuttle_payers uuid[];
