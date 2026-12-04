-- 0018 (2026-12-04): "bạn cần trả" was never sent: the amount owed is a bigint (sum of payments) and
-- push_vnd only took int. Take bigint (int still fits).
drop function if exists public.push_vnd(int);
create or replace function public.push_vnd(n bigint) returns text
language sql immutable as $$ select replace(to_char(n, 'FM999,999,999,999'), ',', '.') || 'đ' $$;
