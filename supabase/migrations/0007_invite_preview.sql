-- Link preview of a team invite: team, photo, member count and names (asked for by the owner).
-- Only for valid links; no roles, emails or money.
create or replace function public.invite_preview(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'valid', (not i.revoked and (i.expires_at is null or i.expires_at > now())),
    'team_name', t.name, 'avatar_path', t.avatar_path,
    'count', (select count(*) from team_members m where m.team_id = t.id),
    'names', (select coalesce(jsonb_agg(n order by j), '[]') from (
      select coalesce(m.nickname, p.display_name) n, m.joined_at j from team_members m join profiles p on p.id = m.user_id
      where m.team_id = t.id order by m.joined_at limit 12) x))
  from team_invites i join teams t on t.id = i.team_id where i.token = p_token
$$;
grant execute on function public.invite_preview(text) to anon, authenticated;

-- Team photo for session and poll previews (the photo itself is in a public bucket).
create or replace function public.team_avatar(p_team uuid) returns text
language sql stable security definer set search_path = public as $$ select avatar_path from teams where id = p_team $$;
grant execute on function public.team_avatar(uuid) to anon, authenticated;
