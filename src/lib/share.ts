/** Native share sheet (any chat app on phones); falls back to copying. Returns 'shared' | 'copied' | 'failed'. */
export async function shareLink(title: string, text: string, url: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'failed';
  }
  return copyText(`${text}\n${url}`);
}

/** Copy to clipboard. Returns 'copied' | 'failed'. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied' as const;
  } catch {
    return 'failed' as const;
  }
}

export const COPIED_MSG = 'Đã chép link, dán vào nhóm chat nhé.';

export async function logAction(teamId: string, sessionId: string | null, action: string, detail?: object) {
  const { supabase } = await import('./supabase');
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('audit_log').insert({ team_id: teamId, session_id: sessionId, actor_id: data.user.id, action, detail });
}
