import { describe, it, expect, vi, beforeEach } from "vitest"
import React from "react"

const { send, emailLogCreate, emailLogUpdate } = vi.hoisted(() => ({
  send: vi.fn(),
  emailLogCreate: vi.fn(),
  emailLogUpdate: vi.fn(),
}))

vi.mock("@/server/email/client", () => ({ resend: { emails: { send } } }))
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
    to: "thiago@test.com",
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

  // O SDK do Resend não lança quando a API recusa o envio: devolve
  // { data: null, error }. Ignorar esse campo marcava o log como SENT e
  // devolvia true para um e-mail que nunca saiu — o defeito que deixou todo
  // envio desta aplicação falhando em silêncio.
  it("marca FAILED e devolve false quando o provedor recusa sem lançar", async () => {
    send.mockResolvedValue({
      data: null,
      error: {
        message: "The gestao.sqltech.com.br domain is not verified",
        name: "validation_error",
        statusCode: 403,
      },
    })

    await expect(chamar()).resolves.toBe(false)

    expect(emailLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({ status: "FAILED" }),
      })
    )
  })

  it("registra a mensagem do provedor no log, para o erro ser diagnosticável", async () => {
    send.mockResolvedValue({
      data: null,
      error: { message: "domain is not verified", name: "validation_error", statusCode: 403 },
    })

    await chamar()

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.error).toContain("domain is not verified")
    expect(data.error).toContain("validation_error")
    expect(data.error).toContain("403")
  })

  it("marca FAILED e devolve false quando o provedor lança", async () => {
    send.mockRejectedValue(new Error("ECONNRESET"))

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("ECONNRESET")
  })

  it("não deixa a falha escapar para o chamador", async () => {
    send.mockRejectedValue(new Error("boom"))

    // Não relançar é o contrato: e-mail é não-fatal para a operação de negócio
    await expect(chamar()).resolves.toBe(false)
  })
})
