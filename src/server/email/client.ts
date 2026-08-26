import { Resend } from "resend"

/**
 * Cliente do Resend criado sob demanda (e reaproveitado) em vez de no import,
 * para que a ausência de configuração vire um erro no momento do envio — que o
 * `sendEmail` registra em `EmailLog` — em vez de derrubar qualquer módulo que
 * importe este arquivo.
 *
 * O envio é por HTTPS, e não por SMTP, porque o Railway bloqueia as portas de
 * SMTP na saída (25, 465 e 587 dão timeout de dentro do container, para
 * qualquer servidor).
 */
let clienteCache: Resend | null = null

export function getResend(): Resend {
  if (clienteCache) return clienteCache

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    throw new Error("RESEND_API_KEY não configurada.")
  }

  clienteCache = new Resend(apiKey)
  return clienteCache
}

/** Endereço remetente. `EMAIL_FROM` é o nome atual; `RESEND_FROM` segue aceito. */
export function getRemetente(): string {
  return (
    process.env.EMAIL_FROM ??
    process.env.RESEND_FROM ??
    "SQLTech Gestão <gestao.projetos@sqltech.com.br>"
  )
}

/** Só para os testes: descarta o cliente memoizado. */
export function resetResend(): void {
  clienteCache = null
}
