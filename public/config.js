// Публичные параметры проекта Supabase (Project Settings → API).
// Publishable (anon) key рассчитан на публикацию в браузере: доступ к данным ограничивают политики RLS из supabase/schema.sql.
// НИКОГДА не вставляйте сюда secret / service_role key.
export const SUPABASE_URL = 'https://lmnyjxcvdficohezzlxy.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_VZrBach5T_pdb2h4oHh3hA_pCYXCwdA';
// Облачное распознавание («Распознать точнее»): включайте только после развёртывания функции cloud-ocr (docs/CLOUD_OCR.md).
// При включении фото по явной кнопке уходит на сервер распознавания; обновите текст про приватность в README.
export const CLOUD_OCR_ENABLED = false;
