import nodemailer, { type Transporter } from "nodemailer"

/**
 * Transporte SMTP construído a partir das variáveis de ambiente. Criado sob
 * demanda (e reaproveitado) em vez de no import, para que a ausência de
 * configuração vire um erro no momento do envio — que o `sendEmail` registra
 * em `EmailLog` — em vez de derrubar qualquer módulo que importe este arquivo.
 */
let transporterCache: Transporter | null = null

export class SmtpNaoConfiguradoError extends Error {
  constructor(faltando: string[]) {
    super(`SMTP não configurado: falta ${faltando.join(", ")}.`)
    this.name = "SmtpNaoConfiguradoError"
  }
}

export function getTransporter(): Transporter {
  if (transporterCache) return transporterCache

  const host = process.env.SMTP_HOST
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASSWORD

  const faltando: string[] = []
  if (!host) faltando.push("SMTP_HOST")
  if (!user) faltando.push("SMTP_USER")
  if (!pass) faltando.push("SMTP_PASSWORD")
  if (faltando.length > 0) throw new SmtpNaoConfiguradoError(faltando)

  const port = Number(process.env.SMTP_PORT ?? 587)
  // 465 é SMTPS (TLS desde o handshake); 587 usa STARTTLS. `SMTP_SECURE`
  // permite forçar quando o servidor não segue essa convenção.
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465

  transporterCache = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user: user!, pass: pass! },
  })

  return transporterCache
}

/** Endereço remetente. `EMAIL_FROM` é o nome atual; `RESEND_FROM` segue aceito. */
export function getRemetente(): string {
  return (
    process.env.EMAIL_FROM ??
    process.env.RESEND_FROM ??
    "SQLTech Gestão <noreply@sqltech.com.br>"
  )
}

/** Só para os testes: descarta o transporte memoizado. */
export function resetTransporter(): void {
  transporterCache = null
}
