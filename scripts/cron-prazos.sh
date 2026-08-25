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

# Arquivo temporário com nome único por execução (mktemp), para que duas
# execuções simultâneas não sobrescrevam o corpo uma da outra. Funciona tanto
# no contêiner Linux do Railway quanto no Git Bash.
CORPO="$(mktemp "${TMPDIR:-/tmp}/cron-prazos.XXXXXX")"
trap 'rm -f "$CORPO"' EXIT

# Sem `-f`: queremos ver o corpo mesmo em erro, e `-f` só falha em status >= 400,
# o que deixaria passar um 3xx (redirect do proxy de sessão) ou um 204 como
# sucesso. Sem `-L`: seguir o redirect esconderia justamente esse defeito.
# O segredo vai só no header e nunca é impresso.
if ! HTTP_CODE="$(curl -sS -o "$CORPO" -w '%{http_code}' \
  -X POST "$BASE_URL/api/cron/prazos" \
  -H "Authorization: Bearer $CRON_SECRET")"; then
  echo "ERRO FATAL: o curl falhou antes de obter uma resposta HTTP."
  exit 1
fi

echo "--- Resposta (HTTP $HTTP_CODE) ---"
cat "$CORPO"
echo ""

if [ "$HTTP_CODE" != "200" ]; then
  echo "ERRO FATAL: esperado HTTP 200, recebido $HTTP_CODE."
  exit 1
fi

echo "=== Avisos de prazo disparados com sucesso ==="
