'use client';

import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { guestDeviceId, openLabel, type LinkViewer } from './device';

/** A shared link (migration 0010): many per session / poll / team, each with a name, clicks and an
 *  optional team invite. Before 0010 runs every call here fails quietly and pages work as before. */
export type LinkKind = 'b' | 'v' | 'moi';
export type ShareLink = {
  id: string; kind: LinkKind; target: string; token: string; label: string; main: boolean; with_invite: boolean;
  clicks: number; created_at: string; revoked_at: string | null; expires_at?: string | null; profiles: { display_name: string } | null;
};
export type InviteTeam = { team_id: string; team_name: string; avatar_path: string | null; count: number; names: string[] };
export type LinkState = { state: 'ok' | 'revoked' | 'none'; kind?: LinkKind; invite?: InviteTeam | null; expired?: boolean };

/** Not revoked and not past its end (migration 0012). */
export const isLive = (l: Pick<ShareLink, 'revoked_at' | 'expires_at'>, now = Date.now()) =>
  !l.revoked_at && !(l.expires_at && new Date(l.expires_at).getTime() <= now);

export const linkUrl = (kind: LinkKind, token: string) => `${location.origin}/${kind}/${token}`;

/** Opens a link once per page view: counts the click, says whether it was revoked, and which team it invites to. */
export function useLinkOpen(token: string, count = true) {
  const [s, setS] = useState<LinkState | null>(null);
  useEffect(() => {
    const base = { p_token: token, p_count: count };
    // The browser id + label only exist from migration 0015 on; before that the call fails and is sent again without them.
    (async () => {
      let r = await supabase.rpc('link_open', count ? { ...base, p_device: guestDeviceId(), p_label: openLabel() } : base);
      if (r.error && count) r = await supabase.rpc('link_open', base);
      setS(r.error ? null : (r.data as LinkState));
    })();
  }, [token, count]);
  return s;
}

export async function listLinks(kind: LinkKind, target: string) {
  const { data, error } = await supabase.from('share_links').select('*, profiles(display_name)')
    .eq('kind', kind).eq('target', target).order('created_at', { ascending: false });
  return error ? null : (data as ShareLink[]);
}

/** Which browsers opened a link (migration 0015). null = not available (not run yet, or no right). */
export async function linkViewers(id: string) {
  const { data, error } = await supabase.rpc('link_viewers', { p_link: id, p_device: guestDeviceId() });
  return error ? null : (data as { clicks: number; rows: LinkViewer[] });
}
