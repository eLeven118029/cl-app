-- AI assistant: count turns per person per day (Vietnam time) and cap the whole app below
-- Gemini's free quota (~500/day for the project). Members 20/day; anonymous demo users 5/day
-- and 100/day in total, so throwaway demo accounts can't use up everyone's turns.
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  turns int not null default 0,
  anon boolean not null default false,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security; -- no policies: only ai_take_turn() touches it

create or replace function public.ai_take_turn() returns int
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  is_anon boolean := coalesce((auth.jwt()->>'is_anonymous')::boolean, false);
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  mine int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtext('ai_usage' || today));
  if (select coalesce(sum(turns), 0) from ai_usage where day = today) >= 450 then raise exception 'ai_limit_app'; end if;
  if is_anon and (select coalesce(sum(turns), 0) from ai_usage where day = today and anon) >= 100 then raise exception 'ai_limit_app'; end if;
  insert into ai_usage (user_id, day, turns, anon) values (me, today, 1, is_anon)
  on conflict (user_id, day) do update set turns = ai_usage.turns + 1
  returning turns into mine;
  if mine > (case when is_anon then 5 else 20 end) then raise exception 'ai_limit_user'; end if;
  return (case when is_anon then 5 else 20 end) - mine; -- turns left today
end $$;

revoke all on function public.ai_take_turn() from public, anon;
grant execute on function public.ai_take_turn() to authenticated;
