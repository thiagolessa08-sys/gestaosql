import { describe, it, expect, vi, beforeEach } from "vitest"
import React from "react"

const { send, getResend, emailLogCreate, emailLogUpdate } = vi.hoisted(() => ({
  send: vi.fn(),
  getResend: vi.fn(),
  emailLogCreate: vi.fn(),
  emailLogUpdate: vi.fn(),
}))

vi.mock("@/server/email/client", () => ({
  getResend,
  getRemetente: () => "SQLTech Gestão <gestao.projetos@sqltech.com.br>",
}))
vi.mock("@/server/db", () => ({
  db: { emailLog: { create: emailLogCreate, update: emailLogUpdate } },
}))
vi.mock("@react-email/components", () => ({
  render: vi.fn().mockResolvedValue("<html>corpo</html>"),
}))

import { sendEmail } from "@/server/email/send"

const template = React.createElement("div", null, "olá")

function chamar() {
  return sendEmail({
    to: "thiago.lessa@sqltech.com.br",
    subject: "Card atribuído: Teste",
    template,
    recipientId: "user-1",
  })
}

describe("sendEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    emailLogCreate.mockResolvedValue({ id: "log-1" })
    emailLogUpdate.mockResolvedValue({})
    getResend.mockReturnValue({ emails: { send } })
  })

  it("marca SENT e devolve true quando o provedor aceita", async () => {
    send.mockResolvedValue({ data: { id: "re_123" }, error: null })

    await expect(chamar()).resolves.toBe(true)

    expect(emailLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({ status: "SENT" }),
      })
    )
  })

  it("envia com o remetente configurado e o destinatário pedido", async () => {
    send.mockResolvedValue({ data: { id: "re_123" }, error: null })

    await chamar()

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "SQLTech Gestão <gestao.projetos@sqltech.com.br>",
        to: "thiago.lessa@sqltech.com.br",
        subject: "Card atribuído: Teste",
        html: "<html>corpo</html>",
      })
    )
  })

  // Este é o defeito que deixou todo envio desta aplicação falhando em
  // silêncio: o SDK do Resend NÃO lança quando a API recusa — devolve
  // { data: null, error }. Ignorar esse campo marcava o log como SENT e
  // devolvia true para um e-mail que nunca saiu.
  it("marca FAILED e devolve false quando o provedor recusa sem lançar", async () => {
    send.mockResolvedValue({
      data: null,
      error: { message: "API key is invalid", name: "validation_error", statusCode: 401 },
    })

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
  })

  it("registra nome, status e mensagem do provedor, para o erro ser diagnosticável", async () => {
    send.mockResolvedValue({
      data: null,
      error: {
        message: "The sqltech.com.br domain is not verified",
        name: "validation_error",
        statusCode: 403,
      },
    })

    await chamar()

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.error).toContain("domain is not verified")
    expect(data.error).toContain("validation_error")
    expect(data.error).toContain("403")
  })

  it("marca FAILED e devolve false quando o SDK lança", async () => {
    send.mockRejectedValue(new Error("ECONNRESET"))

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("ECONNRESET")
  })

  it("marca FAILED quando a chave não está configurada, sem derrubar o chamador", async () => {
    getResend.mockImplementation(() => {
      throw new Error("RESEND_API_KEY não configurada.")
    })

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("RESEND_API_KEY")
  })
})
