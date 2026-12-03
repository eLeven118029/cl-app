-- 0011: link_revoke made its new token with gen_random_bytes, which lives in the extensions schema
-- (not on this function's search_path), so changing a main link failed. Core functions only now.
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
