#!/usr/bin/env bash
# Развёртывание облачного распознавания (Edge Function cloud-ocr). Запускайте в своём терминале из корня репозитория:
#   bash scripts/deploy-cloud-ocr.sh
# Ключ API вводится скрытно, нигде не печатается и не сохраняется в репозитории (только в секретах Supabase).
set -euo pipefail
REF="lmnyjxcvdficohezzlxy"
cd "$(dirname "$0")/.."

echo "1/4 Войдите в Supabase (откроется браузер)…"
npx --yes supabase@latest login

echo "2/4 Связываем проект ${REF}…"
npx --yes supabase@latest link --project-ref "$REF"

echo "3/4 Секреты. Вставьте ключ API (ввод не отображается) и нажмите Enter:"
read -rs KEY; echo
[ -n "$KEY" ] || { echo "Ключ пустой, остановлено."; exit 1; }
LIMIT="${CLOUD_OCR_DAILY_LIMIT:-20}"
ADMIN_LIMIT="${CLOUD_OCR_ADMIN_LIMIT:-100}"
ENVFILE="$(mktemp)"; chmod 600 "$ENVFILE"; trap 'rm -f "$ENVFILE"' EXIT
printf 'ANTHROPIC_API_KEY=%s\nCLOUD_OCR_DAILY_LIMIT=%s\nCLOUD_OCR_ADMIN_LIMIT=%s\n' "$KEY" "$LIMIT" "$ADMIN_LIMIT" > "$ENVFILE"
unset KEY
npx --yes supabase@latest secrets set --env-file "$ENVFILE"

echo "4/4 Разворачиваем функцию cloud-ocr (проверка JWT включена по умолчанию)…"
npx --yes supabase@latest functions deploy cloud-ocr

echo
echo "Готово. Осталось: 1) выполнить supabase/cloud_ocr.sql в SQL Editor, 2) поставить CLOUD_OCR_ENABLED = true в public/config.js и запушить."
