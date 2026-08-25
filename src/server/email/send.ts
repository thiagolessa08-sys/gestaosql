import { render } from "@react-email/components"
import { getTransporter, getRemetente } from "./client"
import { db } from "@/server/db"
import type { ReactElement } from "react"

interface SendEmailOptions {
  to: string
  subject: string
  template: ReactElement
  recipientId: string
  notificationId?: string
}

/** Descreve o erro incluindo o código SMTP, que é o que identifica a causa. */
function descreverErro(error: unknown): string {
  if (error instanceof Error) {
    const comCodigo = error as Error & { code?: string; responseCode?: number }
    const partes = [comCodigo.code, comCodigo.responseCode ? `SMTP ${comCodigo.responseCode}` : null]
      .filter(Boolean)
      .join(" ")
    return partes ? `${partes}: ${error.message}` : error.message
  }
  return String(error)
}

/**
 * Devolve `true` quando o servidor aceitou o e-mail e `false` quando o envio
 * falhou. Nunca relança: e-mail é não-fatal para a operação de negócio, mas o
 * chamador precisa saber se o envio realmente aconteceu em vez de assumir
 * sucesso.
 *
 * Toda falha vira uma linha `FAILED` em `EmailLog` com o código SMTP e a
 * mensagem do servidor, e um `console.error`. Envio que não sai não pode ser
 * silencioso: foi assim que a aplicação passou meses marcando como enviados
 * e-mails que o provedor recusava.
 */
export async function sendEmail({
  to,
  subject,
  template,
  recipientId,
  notificationId,
}: SendEmailOptions): Promise<boolean> {
  const log = await db.emailLog.create({
    data: {
      recipientId,
      notificationId,
      toEmail: to,
      subject,
      status: "PENDING",
    },
  })

  async function registrarFalha(detalhe: string): Promise<false> {
    await db.emailLog.update({
      where: { id: log.id },
      data: { status: "FAILED", error: detalhe },
    })
    console.error("[sendEmail] Envio falhou:", detalhe)
    return false
  }

  try {
    const html = await render(template)
    const transporter = getTransporter()

    const info = await transporter.sendMail({
      from: getRemetente(),
      to,
      subject,
      html,
    })

    // O servidor pode aceitar a conexão e recusar o destinatário sem lançar.
    const rejeitados: string[] = (info?.rejected ?? []).map(String)
    if (rejeitados.length > 0) {
      return await registrarFalha(`destinatário recusado pelo servidor: ${rejeitados.join(", ")}`)
    }

    await db.emailLog.update({
      where: { id: log.id },
      data: { status: "SENT", sentAt: new Date() },
    })
    return true
  } catch (error) {
    return await registrarFalha(descreverErro(error))
  }
}
