#!/bin/sh
set -e

if [ -z "$CRON_SECRET" ]; then
  echo "ERRO FATAL: CRON_SECRET não está definida."
  echo "Configure CRON_SECRET nas variáveis do serviço antes de agendar o cron."
  exit 1
fi

BASE_URL="${CRON_TARGET_URL:-$NEXTAUTH_URL}"

if [ -z "$BASE_URL" ]; then
  echo "ERRO FATAL: defina CRON_TARGET_URL (ou NEXTAUTH_URL) com a URL da aplicação."
  exit 1
fi

echo "=== Disparando avisos de prazo em $BASE_URL ==="

curl -fsS -X POST "$BASE_URL/api/cron/prazos" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -w "\nHTTP %{http_code}\n"
