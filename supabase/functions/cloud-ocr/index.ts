// Supabase Edge Function «cloud-ocr»: распознавание этикетки мультимодальной моделью (по явной кнопке пользователя).
// Ключ API хранится только в секретах Supabase (ANTHROPIC_API_KEY), в браузер он не попадает. Фото не сохраняется.
// Развёртывание и настройка: docs/CLOUD_OCR.md
import { createClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_MODEL, buildAnthropicRequest, dailyLimit, parseAnthropicResponse, validateRequestBody } from './core.js';

const ALLOWED_ORIGINS = (Deno.env.get('CLOUD_OCR_ORIGINS') ?? 'https://pizzanobasil.github.io,http://localhost:3000').split(',');
const DAILY_LIMIT = Number(Deno.env.get('CLOUD_OCR_DAILY_LIMIT') ?? '20');       // обычный пользователь
const ADMIN_LIMIT = Number(Deno.env.get('CLOUD_OCR_ADMIN_LIMIT') ?? '100');     // администратор
const MODEL = Deno.env.get('CLOUD_OCR_MODEL') ?? DEFAULT_MODEL;
const MAX_BODY = 6_500_000;

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
});
const json = (status: number, body: unknown, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json(405, { error: 'Метод не поддерживается.' }, origin);

  const url = Deno.env.get('SUPABASE_URL')!;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { data: u } = await asUser.auth.getUser(token);
  if (!u?.user) return json(401, { error: 'Войдите в аккаунт.' }, origin);

  if (Number(req.headers.get('Content-Length') ?? '0') > MAX_BODY) return json(413, { error: 'Изображение слишком большое.' }, origin);
  let body: unknown;
  try { body = await req.json(); } catch { return json(400, { error: 'Неверный запрос.' }, origin); }
  const v = validateRequestBody(body);
  if (!v.ok) return json(400, { error: v.error }, origin);

  // Лимит запросов на пользователя в сутки (атомарно в БД); проверяем до обращения к платному API.
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: prof } = await admin.from('profiles').select('role').eq('id', u.user.id).maybeSingle();
  const limit = dailyLimit(prof?.role, { user: DAILY_LIMIT, admin: ADMIN_LIMIT });
  const { data: allowed, error: qErr } = await admin.rpc('take_cloud_ocr_quota', { p_user: u.user.id, p_limit: limit });
  if (qErr) return json(500, { error: 'Сервис временно недоступен.' }, origin);
  if (!allowed) return json(429, { error: `Дневной лимит облачного распознавания (${limit}) исчерпан. Введите состав вручную или попробуйте завтра.` }, origin);

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify(buildAnthropicRequest({ image: v.image, mime: v.mime, model: MODEL })),
      signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) {
      // Причину пишем в журнал и в ответ (статус и тип/текст ошибки поставщика; ключ в них не попадает).
      let detail = '';
      try { const e = await r.json(); detail = `${e?.error?.type ?? ''}: ${String(e?.error?.message ?? '').slice(0, 180)}`; } catch { /* тело не JSON */ }
      console.error('anthropic status', r.status, detail);
      return json(502, { error: `Сервис распознавания вернул ошибку (HTTP ${r.status}${detail ? ', ' + detail : ''}).` }, origin);
    }
    const parsed = parseAnthropicResponse(await r.json());
    if (!parsed.ok) return json(502, { error: 'Не удалось разобрать ответ сервиса распознавания.' }, origin);
    return json(200, parsed.result, origin);
  } catch (e) {
    console.error('cloud-ocr error', (e as Error).name);
    return json(504, { error: 'Сервис распознавания не ответил вовремя. Попробуйте ещё раз.' }, origin);
  }
});
