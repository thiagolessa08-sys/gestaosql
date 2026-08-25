import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

vi.mock("@/server/services/due-dates", () => ({
  notificarPrazos: vi.fn(),
}))

import { POST } from "@/app/api/cron/prazos/route"
import { notificarPrazos } from "@/server/services/due-dates"

const SEGREDO = "segredo-de-teste"

function requisicao(authorization?: string) {
  return new Request("http://localhost:3000/api/cron/prazos", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  })
}

const resumoVazio = {
  cardsAvaliados: 0,
  dueSoon: 0,
  overdue: 0,
  emailsEnviados: 0,
  falhas: [],
}

describe("POST /api/cron/prazos", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = SEGREDO
    vi.mocked(notificarPrazos).mockResolvedValue(resumoVazio)
  })

  afterEach(() => {
    delete process.env.CRON_SECRET
  })

  it("responde 503 quando CRON_SECRET não está configurada", async () => {
    delete process.env.CRON_SECRET

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(503)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 401 sem header de autorização", async () => {
    const res = await POST(requisicao())

    expect(res.status).toBe(401)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 401 com segredo errado", async () => {
    const res = await POST(requisicao("Bearer errado"))

    expect(res.status).toBe(401)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 200 com o resumo quando o segredo está correto", async () => {
    vi.mocked(notificarPrazos).mockResolvedValue({
      cardsAvaliados: 5,
      dueSoon: 2,
      overdue: 1,
      emailsEnviados: 2,
      falhas: [],
    })

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({
      ok: true,
      cardsAvaliados: 5,
      dueSoon: 2,
      overdue: 1,
      emailsEnviados: 2,
    })
    expect(notificarPrazos).toHaveBeenCalledTimes(1)
  })

  it("responde 500 quando o service falha", async () => {
    vi.mocked(notificarPrazos).mockRejectedValue(new Error("banco fora"))

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toMatchObject({ error: "banco fora" })
  })
})
