import { describe, it, expect, vi, beforeEach } from "vitest"
import React from "react"

const { sendMail, getTransporter, emailLogCreate, emailLogUpdate } = vi.hoisted(() => ({
  sendMail: vi.fn(),
  getTransporter: vi.fn(),
  emailLogCreate: vi.fn(),
  emailLogUpdate: vi.fn(),
}))

vi.mock("@/server/email/client", () => ({
  getTransporter,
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
    getTransporter.mockReturnValue({ sendMail })
  })

  it("marca SENT e devolve true quando o servidor aceita", async () => {
    sendMail.mockResolvedValue({ accepted: ["thiago.lessa@sqltech.com.br"], rejected: [] })

    await expect(chamar()).resolves.toBe(true)

    expect(emailLogUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "log-1" },
        data: expect.objectContaining({ status: "SENT" }),
      })
    )
  })

  it("envia com o remetente configurado e o destinatário pedido", async () => {
    sendMail.mockResolvedValue({ accepted: ["thiago.lessa@sqltech.com.br"], rejected: [] })

    await chamar()

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "SQLTech Gestão <gestao.projetos@sqltech.com.br>",
        to: "thiago.lessa@sqltech.com.br",
        subject: "Card atribuído: Teste",
        html: "<html>corpo</html>",
      })
    )
  })

  // O servidor pode aceitar a conexão e ainda assim rejeitar o destinatário.
  // Tratar isso como sucesso repetiria o defeito que deixou os envios do
  // Resend passando por enviados sem nunca sair.
  it("marca FAILED quando o servidor rejeita o destinatário sem lançar", async () => {
    sendMail.mockResolvedValue({
      accepted: [],
      rejected: ["thiago.lessa@sqltech.com.br"],
    })

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("thiago.lessa@sqltech.com.br")
  })

  it("marca FAILED e devolve false quando a autenticação é recusada", async () => {
    // O que o Microsoft 365 devolve quando SMTP AUTH está desabilitado
    const erro = Object.assign(new Error("535 5.7.139 Authentication unsuccessful"), {
      code: "EAUTH",
      responseCode: 535,
    })
    sendMail.mockRejectedValue(erro)

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("EAUTH")
    expect(data.error).toContain("Authentication unsuccessful")
  })

  it("marca FAILED quando o SMTP não está configurado, sem derrubar o chamador", async () => {
    getTransporter.mockImplementation(() => {
      throw new Error("SMTP não configurado: falta SMTP_HOST.")
    })

    await expect(chamar()).resolves.toBe(false)

    const { data } = emailLogUpdate.mock.calls[0][0]
    expect(data.status).toBe("FAILED")
    expect(data.error).toContain("SMTP_HOST")
  })
})
