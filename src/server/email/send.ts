import { render } from "@react-email/components"
import { resend } from "./client"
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
 * Devolve `true` quando o e-mail foi de fato enviado e `false` quando o
 * provedor falhou. Nunca relança: falha de e-mail é não-fatal, mas o
 * chamador precisa saber se o envio realmente aconteceu (em vez de assumir
 * sucesso) para contabilizar corretamente o que saiu.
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

  try {
    const html = await render(template)

    // O SDK do Resend NÃO lança quando a API recusa o envio: devolve
    // { data: null, error }. Sem checar esse campo, uma recusa (domínio não
    // verificado, chave inválida, destinatário rejeitado) passaria como
    // sucesso — log SENT, nenhum aviso, e-mail nenhum.
    const { error: erroDoProvedor } = await resend.emails.send({
      from: process.env.RESEND_FROM ?? "SQLTech Gestão <noreply@example.com>",
      to,
      subject,
      html,
    })

    if (erroDoProvedor) {
      const detalhe = `${erroDoProvedor.name} (HTTP ${erroDoProvedor.statusCode ?? "?"}): ${erroDoProvedor.message}`
      await db.emailLog.update({
        where: { id: log.id },
        data: { status: "FAILED", error: detalhe },
      })
      console.error("[sendEmail] Provedor recusou o envio:", detalhe)
      return false
    }

    await db.emailLog.update({
      where: { id: log.id },
      data: { status: "SENT", sentAt: new Date() },
    })
    return true
  } catch (error) {
    await db.emailLog.update({
      where: { id: log.id },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message : String(error),
      },
    })
    // Don't rethrow — email failures are non-fatal
    console.error("[sendEmail] Failed to send email:", error)
    return false
  }
}
