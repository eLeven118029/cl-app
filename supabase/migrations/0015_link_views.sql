-- 0015 (2026-12-04): which devices opened a share link, and when.
-- One row per (link, browser). The browser id is the random id each browser keeps (cl.device, also used for
-- guests). Opens before this migration only exist as share_links.clicks.

create table if not exists public.link_views (
  link_id uuid not null references public.share_links on delete cascade,
  device text not null,
  user_id uuid references public.profiles on delete set null,
  label text not null default '',            -- "iPhone · trong Zalo", "SM-A536E · Chrome"
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  opens int not null default 1,
  primary key (link_id, device)
);
alter table public.link_views enable row level security;   -- no policies: read through link_viewers only
create index if not exists link_views_device on public.link_views(device) where user_id is not null;

-- link_open takes the browser id and label; old callers (cached app) still work with the defaults.
drop function if exists public.link_open(text, boolean);
create or replace function public.link_open(p_token text, p_count boolean default true, p_device text default null, p_label text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l share_links;
begin
  select * into l from share_links where token = p_token;
  if l.id is null then return jsonb_build_object('state', 'none'); end if;
  if l.revoked_at is not null then return jsonb_build_object('state', 'revoked', 'kind', l.kind); end if;
  if l.expires_at is not null and l.expires_at <= now() then return jsonb_build_object('state', 'revoked', 'kind', l.kind, 'expired', true); end if;
  if p_count then
    update share_links set clicks = clicks + 1 where id = l.id;
    if length(p_device) between 8 and 64 then
      update link_views set last_at = now(), opens = opens + 1, user_id = coalesce(auth.uid(), user_id),
        label = coalesce(nullif(left(trim(p_label), 60), ''), label)
      where link_id = l.id and device = p_device;
      -- ponytail: 500 browsers per link stops junk ids filling the table; later opens only count clicks.
      if not found and (select count(*) from link_views where link_id = l.id) < 500 then
        insert into link_views(link_id, device, user_id, label)
        values (l.id, p_device, auth.uid(), coalesce(left(trim(p_label), 60), ''))
        on conflict do nothing;
      end if;
    end if;
  end if;
  return jsonb_build_object('state', 'ok', 'kind', l.kind,
    'invite', case when l.kind = 'moi' or l.with_invite then public.link_team(l.team_id) end);
end $$;
grant execute on function public.link_open(text, boolean, text, text) to anon, authenticated;

-- Who opened one link, for the people who manage it. A browser's name: the member signed in on it (on this
-- or any other link), else the name a guest typed on it to register for the session / vote in the poll.
-- p_device is the caller's own browser, so their rows come back as me = true. Browser ids are not returned.
create or replace function public.link_viewers(p_link uuid, p_device text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l share_links;
begin
  select * into l from share_links where id = p_link;
  if l.id is null or not public.link_can(l.kind, l.target) then raise exception 'forbidden'; end if;
  return jsonb_build_object('clicks', l.clicks, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
      'label', x.label, 'first_at', x.first_at, 'last_at', x.last_at, 'opens', x.opens,
      'me', x.uid = auth.uid() or x.device = p_device,
      'member', (select coalesce(tm.nickname, p.display_name) from profiles p
                 left join team_members tm on tm.team_id = l.team_id and tm.user_id = p.id where p.id = x.uid),
      'guest', case when x.uid is null then coalesce(
        (select r.guest_name from registrations r where l.kind = 'b' and r.session_id = l.target and r.guest_device = x.device limit 1),
        (select v.guest_name from poll_votes v join poll_options o on o.id = v.option_id
          where l.kind = 'v' and o.poll_id = l.target and v.guest_device = x.device limit 1)) end
    ) order by x.first_at)
    from (select v.*, coalesce(v.user_id, (select w.user_id from link_views w where w.device = v.device and w.user_id is not null limit 1)) uid
          from link_views v where v.link_id = l.id) x), '[]'::jsonb));
end $$;
revoke execute on function public.link_viewers(uuid, text) from public, anon;
grant execute on function public.link_viewers(uuid, text) to authenticated;
