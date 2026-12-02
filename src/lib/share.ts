/** Native share sheet (Zalo shows up there on phones); falls back to copying. Returns 'shared' | 'copied' | 'failed'. */
export async function shareLink(title: string, text: string, url: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'failed';
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export async function logAction(teamId: string, sessionId: string | null, action: string, detail?: object) {
  const { supabase } = await import('./supabase');
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('audit_log').insert({ team_id: teamId, session_id: sessionId, actor_id: data.user.id, action, detail });
}
