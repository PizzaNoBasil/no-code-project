-- Только часть для облачного распознавания (то же, что в конце schema.sql). Вставьте в Supabase → SQL Editor → Run. Можно запускать повторно.
-- ───────────── Облачное распознавание этикеток: суточный лимит на пользователя ─────────────
-- Функция Edge Function «cloud-ocr» (роль service_role) вызывает take_cloud_ocr_quota до обращения к платному API.
-- Пользователи (anon/authenticated) к таблице и функции доступа не имеют; RLS включён без политик.
create table if not exists public.cloud_ocr_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null default current_date,
  n       integer not null default 0 check (n >= 0),
  primary key (user_id, day)
);
alter table public.cloud_ocr_usage enable row level security;
revoke all on public.cloud_ocr_usage from anon, authenticated;

create or replace function public.take_cloud_ocr_quota(p_user uuid, p_limit integer)
returns boolean
language plpgsql security definer set search_path = public as $$
declare c integer;
begin
  insert into public.cloud_ocr_usage as u (user_id, day, n) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set n = u.n + 1 where u.n < p_limit
  returning n into c;
  return c is not null;   -- null: строка не обновилась, лимит исчерпан
end $$;
revoke all on function public.take_cloud_ocr_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.take_cloud_ocr_quota(uuid, integer) to service_role;
