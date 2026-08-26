import { render } from "@react-email/components"
import { getResend, getRemetente } from "./client"
import { db } from "@/server/db"
import type { ReactElement } from "react"

interface SendEmailOptions {
  to: string
  subject: string
  template: ReactElement
  recipientId: string
  notificationId?: string
}

/**
 * Devolve `true` quando o provedor aceitou o e-mail e `false` quando o envio
 * falhou. Nunca relança: e-mail é não-fatal para a operação de negócio, mas o
 * chamador precisa saber se o envio realmente aconteceu em vez de assumir
 * sucesso.
 *
 * Toda falha vira uma linha `FAILED` em `EmailLog` com o motivo, e um
 * `console.error`. Envio que não sai não pode ser silencioso: foi assim que a
 * aplicação passou meses marcando como enviados e-mails que o provedor
 * recusava.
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

    // O SDK do Resend NÃO lança quando a API recusa o envio: devolve
    // { data: null, error }. Sem checar esse campo, uma recusa (chave
    // inválida, domínio não verificado, destinatário rejeitado) passaria
    // como sucesso — log SENT, nenhum aviso, e-mail nenhum.
    const { error: erroDoProvedor } = await getResend().emails.send({
      from: getRemetente(),
      to,
      subject,
      html,
    })

    if (erroDoProvedor) {
      return await registrarFalha(
        `${erroDoProvedor.name} (HTTP ${erroDoProvedor.statusCode ?? "?"}): ${erroDoProvedor.message}`
      )
    }

    await db.emailLog.update({
      where: { id: log.id },
      data: { status: "SENT", sentAt: new Date() },
    })
    return true
  } catch (error) {
    return await registrarFalha(error instanceof Error ? error.message : String(error))
  }
}
