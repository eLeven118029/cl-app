'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Profile, Role, Team } from './types';

type MyTeam = Team & { role: Role };
type Ctx = {
  ready: boolean;
  loadError: boolean;
  user: User | null;
  profile: Profile | null;
  teams: MyTeam[];
  team: MyTeam | null;
  setTeamId: (id: string) => void;
  reload: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);
const TEAM_KEY = 'cl.team';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teams, setTeams] = useState<MyTeam[]>([]);
  const [teamId, setTeamIdState] = useState<string | null>(null);

  const load = useCallback(async (u: User | null) => {
    setUser(u);
    setLoadError(false);
    if (!u) {
      setProfile(null);
      setTeams([]);
      setReady(true);
      return;
    }
    const [{ data: p, error: pe }, { data: m, error: me }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', u.id).single(),
      supabase.from('team_members').select('role, teams(id, name)').eq('user_id', u.id),
    ]);
    // Don't hide a broken read as "you have no team".
    if (pe || me) {
      console.error('load profile/teams failed', pe ?? me);
      setLoadError(true);
    }
    setProfile(p);
    const list = (m ?? []).map((r) => ({ ...(r.teams as unknown as Team), role: r.role as Role }));
    setTeams(list);
    let saved: string | null = null;
    try { saved = localStorage.getItem(TEAM_KEY); } catch {}
    setTeamIdState(list.find((t) => t.id === saved)?.id ?? list[0]?.id ?? null);
    setReady(true);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => load(data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') load(s?.user ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const setTeamId = (id: string) => {
    setTeamIdState(id);
    try { localStorage.setItem(TEAM_KEY, id); } catch {}
  };

  const value: Ctx = {
    ready, loadError, user, profile, teams,
    team: teams.find((t) => t.id === teamId) ?? null,
    setTeamId,
    reload: async () => load((await supabase.auth.getUser()).data.user),
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}

export const canHost = (r?: Role) => r === 'admin' || r === 'host';
