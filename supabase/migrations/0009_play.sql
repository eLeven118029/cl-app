-- Sân đấu: attendance, teams, round-robin rounds, live scores. Re-runnable.
-- Writes go only through the functions below (no write policies); reads go through play_board,
-- which guests can call with the session's public token.

alter table public.registrations add column if not exists present boolean not null default false;

create table if not exists public.play_rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  no int not null default 1,
  mode text not null check (mode in ('double','single')),
  courts text[] not null default '{}',
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create table if not exists public.play_teams (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.play_rounds on delete cascade,
  no int not null,
  members uuid[] not null default '{}',
  removed boolean not null default false
);
create table if not exists public.play_matches (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.play_rounds on delete cascade,
  team_a uuid not null references public.play_teams on delete cascade,
  team_b uuid not null references public.play_teams on delete cascade,
  status text not null default 'todo' check (status in ('todo','playing','done')),
  court text,
  score_a int not null default 0 check (score_a >= 0),
  score_b int not null default 0 check (score_b >= 0),
  players_a uuid[] not null default '{}',
  players_b uuid[] not null default '{}',
  seq int not null default 0,
  started_at timestamptz,
  ended_at timestamptz
);
create index if not exists play_rounds_session on public.play_rounds(session_id);
create index if not exists play_teams_round on public.play_teams(round_id);
create index if not exists play_matches_round on public.play_matches(round_id);
alter table public.play_rounds enable row level security;
alter table public.play_teams enable row level security;
alter table public.play_matches enable row level security;

-- ---- internals (not callable from the app)
create or replace function public.play_done(p_round uuid, p_team uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from play_matches where round_id = p_round and status = 'done' and p_team in (team_a, team_b)
$$;
create or replace function public.play_last(p_round uuid, p_team uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(ended_at) from play_matches where round_id = p_round and status = 'done' and p_team in (team_a, team_b)
$$;

-- Every free court gets the next unplayed match: teams that played least, then waited longest.
create or replace function public.play_fill(p_round uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rd play_rounds; c text; m uuid;
begin
  select * into rd from play_rounds where id = p_round for update;
  if rd.id is null or rd.ended_at is not null then return; end if;
  foreach c in array rd.courts loop
    continue when exists(select 1 from play_matches where round_id = p_round and status = 'playing' and court = c);
    m := null;
    select x.id into m from play_matches x
     where x.round_id = p_round and x.status = 'todo'
       and not exists(select 1 from play_matches y where y.round_id = p_round and y.status = 'playing'
                        and (y.team_a in (x.team_a, x.team_b) or y.team_b in (x.team_a, x.team_b)))
     order by public.play_done(p_round, x.team_a) + public.play_done(p_round, x.team_b),
              coalesce(greatest(public.play_last(p_round, x.team_a), public.play_last(p_round, x.team_b)), '-infinity'::timestamptz),
              x.seq
     limit 1;
    exit when m is null;
    update play_matches set status = 'playing', court = c, started_at = now(), score_a = 0, score_b = 0 where id = m;
  end loop;
end $$;

-- Matches between each new team and every other team of the round (once per pair).
create or replace function public.play_pairs(p_round uuid, p_new uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; s int;
begin
  select coalesce(max(seq), 0) into s from play_matches where round_id = p_round;
  foreach a in array p_new loop
    for b in select id from play_teams where round_id = p_round and id <> a and not removed order by no loop
      continue when exists(select 1 from play_matches where round_id = p_round
                             and ((team_a = a and team_b = b) or (team_a = b and team_b = a)));
      s := s + 1;
      insert into play_matches(round_id, team_a, team_b, seq) values (p_round, b, a, s);
    end loop;
  end loop;
end $$;

-- Registrations of this session from a JSON array of ids (anything else is dropped).
create or replace function public.play_regs(p_session uuid, p_ids jsonb) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(g.id order by e.ord), '{}') from jsonb_array_elements_text(coalesce(p_ids, '[]')) with ordinality e(v, ord)
  join registrations g on g.id::text = e.v and g.session_id = p_session
$$;

create or replace function public.play_can(p_match uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from play_matches x join play_rounds r on r.id = x.round_id
    where x.id = p_match and (public.manages_session(r.session_id) or exists(
      select 1 from play_teams t join registrations g on g.id = any(t.members)
      where t.id in (x.team_a, x.team_b) and g.user_id = auth.uid())))
$$;

-- ---- actions
-- New round: ends the current one. p_teams = [[reg ids], ...]; empty teams are skipped.
create or replace function public.play_start(p_session uuid, p_mode text, p_courts text[], p_teams jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; n int; t jsonb; i int := 0; ids uuid[] := '{}'; tid uuid; mem uuid[];
begin
  if not public.manages_session(p_session) then raise exception 'forbidden'; end if;
  perform 1 from sessions where id = p_session for update;
  update play_matches set status = 'todo', court = null where status = 'playing'
    and round_id in (select id from play_rounds where session_id = p_session and ended_at is null);
  update play_rounds set ended_at = now() where session_id = p_session and ended_at is null;
  select coalesce(max(no), 0) + 1 into n from play_rounds where session_id = p_session;
  insert into play_rounds(session_id, no, mode, courts) values (p_session, n, p_mode, coalesce(p_courts, '{}')) returning id into rid;
  for t in select value from jsonb_array_elements(p_teams) loop
    mem := public.play_regs(p_session, t);
    continue when cardinality(mem) = 0;
    i := i + 1;
    insert into play_teams(round_id, no, members) values (rid, i, mem) returning id into tid;
    ids := ids || tid;
  end loop;
  if i < 2 then raise exception 'need_two_teams'; end if;
  perform public.play_pairs(rid, ids);
  perform public.play_fill(rid);
  return rid;
end $$;

-- Edit teams mid-round. p_teams = [{"id": uuid or null, "members": [reg ids]}]. Teams left out (or
-- emptied) are removed: their unplayed matches go, results stay. New teams meet every other team.
create or replace function public.play_set_teams(p_round uuid, p_teams jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare rd play_rounds; t jsonb; mem uuid[]; tid uuid; keep uuid[] := '{}'; added uuid[] := '{}'; n int;
begin
  select * into rd from play_rounds where id = p_round for update;
  if rd.id is null or not public.manages_session(rd.session_id) then raise exception 'forbidden'; end if;
  if rd.ended_at is not null then raise exception 'round_ended'; end if;
  for t in select value from jsonb_array_elements(p_teams) loop
    mem := public.play_regs(rd.session_id, t->'members');
    continue when cardinality(mem) = 0;
    tid := nullif(t->>'id', '')::uuid;
    if tid is not null and exists(select 1 from play_teams where id = tid and round_id = p_round and not removed) then
      update play_teams set members = mem where id = tid;
    else
      select coalesce(max(no), 0) + 1 into n from play_teams where round_id = p_round;
      insert into play_teams(round_id, no, members) values (p_round, n, mem) returning id into tid;
      added := added || tid;
    end if;
    keep := keep || tid;
  end loop;
  if exists(select 1 from play_matches x join play_teams pt on pt.id in (x.team_a, x.team_b)
            where x.round_id = p_round and x.status = 'playing' and not pt.removed and not (pt.id = any(keep))) then
    raise exception 'team_playing';
  end if;
  update play_teams set removed = true where round_id = p_round and not removed and not (id = any(keep));
  delete from play_matches x using play_teams pt
   where x.round_id = p_round and x.status = 'todo' and pt.removed and pt.id in (x.team_a, x.team_b);
  perform public.play_pairs(p_round, added);
  perform public.play_fill(p_round);
end $$;

-- Live score (court-side +/-). Players on that court or the organisers; finished sets: organisers only.
create or replace function public.play_score(p_match uuid, p_a int, p_b int) returns void
language plpgsql security definer set search_path = public as $$
declare x play_matches;
begin
  select * into x from play_matches where id = p_match;
  if x.id is null or not public.play_can(p_match) then raise exception 'forbidden'; end if;
  if x.status = 'done' and not public.manages_session((select session_id from play_rounds where id = x.round_id)) then raise exception 'forbidden'; end if;
  if x.status = 'todo' then raise exception 'not_started'; end if;
  update play_matches set score_a = greatest(p_a, 0), score_b = greatest(p_b, 0) where id = p_match;
end $$;

-- End a set with its score; the free court gets the next match. A second tap does nothing.
create or replace function public.play_finish(p_match uuid, p_a int, p_b int) returns void
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not public.play_can(p_match) then raise exception 'forbidden'; end if;
  select round_id into rid from play_matches where id = p_match;
  perform 1 from play_rounds where id = rid for update;
  update play_matches x set status = 'done', score_a = greatest(p_a, 0), score_b = greatest(p_b, 0), ended_at = now(),
    players_a = (select members from play_teams where id = x.team_a),
    players_b = (select members from play_teams where id = x.team_b)
  where x.id = p_match and x.status = 'playing';
  if found then perform public.play_fill(rid); end if;
end $$;

-- Courts in use (close one that ran out of time, open one that starts later).
create or replace function public.play_courts(p_round uuid, p_courts text[]) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select session_id into sid from play_rounds where id = p_round;
  if sid is null or not public.manages_session(sid) then raise exception 'forbidden'; end if;
  update play_rounds set courts = coalesce(p_courts, '{}') where id = p_round and ended_at is null;
  perform public.play_fill(p_round);
end $$;

create or replace function public.play_end(p_round uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  select session_id into sid from play_rounds where id = p_round;
  if sid is null or not public.manages_session(sid) then raise exception 'forbidden'; end if;
  perform 1 from play_rounds where id = p_round for update;
  update play_matches set status = 'todo', court = null, score_a = 0, score_b = 0 where round_id = p_round and status = 'playing';
  update play_rounds set ended_at = now() where id = p_round and ended_at is null;
end $$;

-- Everything the court screen shows, for members and guests alike (by the session's public link).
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
  from sessions s join teams t on t.id = s.team_id where s.public_token = p_token
$$;

-- Tell open court screens to reload (public broadcast topic = the session's link token).
create or replace function public.play_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; tok text;
begin
  begin
    r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    sid := coalesce((r->>'session_id')::uuid, (select session_id from play_rounds where id = (r->>'round_id')::uuid));
    select public_token into tok from sessions where id = sid;
    if tok is not null then perform realtime.send(jsonb_build_object('at', now()), 'change', 'play:' || tok, false); end if;
  exception when others then null;
  end;
  return null;
end $$;
drop trigger if exists play_rounds_notify on public.play_rounds;
create trigger play_rounds_notify after insert or update or delete on public.play_rounds for each row execute function public.play_notify();
drop trigger if exists play_teams_notify on public.play_teams;
create trigger play_teams_notify after insert or update on public.play_teams for each row execute function public.play_notify();
drop trigger if exists play_matches_notify on public.play_matches;
create trigger play_matches_notify after insert or update or delete on public.play_matches for each row execute function public.play_notify();

revoke execute on function public.play_done(uuid, uuid), public.play_last(uuid, uuid), public.play_fill(uuid),
  public.play_pairs(uuid, uuid[]), public.play_regs(uuid, jsonb), public.play_can(uuid) from public, anon, authenticated;
revoke execute on function public.play_start(uuid, text, text[], jsonb), public.play_set_teams(uuid, jsonb), public.play_score(uuid, int, int),
  public.play_finish(uuid, int, int), public.play_courts(uuid, text[]), public.play_end(uuid) from public, anon;
grant execute on function public.play_start(uuid, text, text[], jsonb), public.play_set_teams(uuid, jsonb), public.play_score(uuid, int, int),
  public.play_finish(uuid, int, int), public.play_courts(uuid, text[]), public.play_end(uuid) to authenticated;
grant execute on function public.play_board(text) to anon, authenticated;
