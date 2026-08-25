import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/repositories/cards", () => ({
  findCardsComPrazoAteAmanha: vi.fn(),
}))
vi.mock("@/server/repositories/notifications", () => ({
  createNotification: vi.fn().mockResolvedValue({ id: "notif-1" }),
  getEmailPreference: vi.fn().mockResolvedValue(true),
  findAvisosDePrazoDoDia: vi.fn().mockResolvedValue([]),
}))
vi.mock("@/server/email/send", () => ({
  sendEmail: vi.fn().mockResolvedValue(true),
}))

import { notificarPrazos } from "@/server/services/due-dates"
import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"
import {
  createNotification,
  getEmailPreference,
  findAvisosDePrazoDoDia,
} from "@/server/repositories/notifications"
import { sendEmail } from "@/server/email/send"

/** Momento fixo: 25/08/2026 às 08:00 de São Paulo. */
const AGORA = new Date("2026-08-25T11:00:00Z")

const ana = { id: "user-1", name: "Ana", email: "ana@test.com" }
const bob = { id: "user-2", name: "Bob", email: "bob@test.com" }
const projeto = { id: "proj-1", name: "Projeto X", slug: "projeto-x" }

function card(over: Record<string, unknown> = {}) {
  return {
    id: "card-1",
    title: "Ajustar relatório",
    dueDate: new Date("2026-08-26T00:00:00Z"), // amanhã
    sprintId: "sprint-1",
    assigneeId: ana.id,
    assignee: ana,
    project: projeto,
    ...over,
  }
}

function cardsMockados(cards: unknown[]) {
  vi.mocked(findCardsComPrazoAteAmanha).mockResolvedValue(cards as never)
}

describe("notificarPrazos — classificação", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("classifica prazo de amanhã como CARD_DUE_SOON", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-26T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon).toBe(1)
    expect(resumo.overdue).toBe(0)
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: ana.id,
        type: "CARD_DUE_SOON",
        entityType: "card",
        entityId: "card-1",
      })
    )
  })

  it("classifica prazo anterior a hoje como CARD_OVERDUE", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(1)
    expect(resumo.dueSoon).toBe(0)
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "CARD_OVERDUE" })
    )
  })

  it("não avisa card que vence hoje", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-25T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon).toBe(0)
    expect(resumo.overdue).toBe(0)
    expect(createNotification).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("ignora card sem prazo que apareça na consulta", async () => {
    cardsMockados([card({ dueDate: null })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon + resumo.overdue).toBe(0)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("conta todos os cards avaliados, mesmo os que não geram aviso", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-25T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.cardsAvaliados).toBe(2)
    expect(resumo.dueSoon).toBe(1)
  })
})

describe("notificarPrazos — dedupe", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("descarta card que já recebeu o mesmo aviso hoje", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([
      { type: "CARD_OVERDUE", entityId: "card-1", recipientId: ana.id },
    ] as never)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(0)
    expect(createNotification).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("mantém o card quando o aviso de hoje foi de outro tipo", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([
      { type: "CARD_DUE_SOON", entityId: "card-1", recipientId: ana.id },
    ] as never)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })

  it("mantém o card quando o aviso de hoje foi para outro destinatário", async () => {
    // O card era do Bob e passou para a Ana no meio do dia: o aviso que o Bob
    // já recebeu não pode suprimir o aviso da Ana.
    cardsMockados([
      card({ dueDate: new Date("2026-08-20T00:00:00Z"), assigneeId: ana.id, assignee: ana }),
    ])
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([
      { type: "CARD_OVERDUE", entityId: "card-1", recipientId: bob.id },
    ] as never)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(1)
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: ana.id,
        type: "CARD_OVERDUE",
        entityId: "card-1",
      })
    )
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: ana.email }))
  })
})

describe("notificarPrazos — agrupamento e preferências", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("envia um único e-mail por pessoa, com todos os cards dela", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-20T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
      card({ id: "card-3", dueDate: new Date("2026-08-21T00:00:00Z") }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: ana.email, recipientId: ana.id })
    )
  })

  it("não mistura cards de pessoas diferentes", async () => {
    cardsMockados([
      card({ id: "card-1", assigneeId: ana.id, assignee: ana }),
      card({ id: "card-2", assigneeId: bob.id, assignee: bob }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(2)
    const chamadas = vi.mocked(sendEmail).mock.calls.map(([arg]) => arg)
    const destinatarios = chamadas.map((arg) => arg.to).sort()
    expect(destinatarios).toEqual([ana.email, bob.email])

    // Cada e-mail só pode carregar os cards da própria pessoa — se o
    // agrupamento vazasse, ainda haveria 2 e-mails para os 2 destinatários e
    // as duas asserções acima passariam mesmo assim.
    const chamadaDaAna = chamadas.find((arg) => arg.to === ana.email)!
    const propsDaAna = chamadaDaAna.template.props as { vencemAmanha: { cardId: string }[] }
    expect(propsDaAna.vencemAmanha.map((c) => c.cardId)).toEqual(["card-1"])

    const chamadaDoBob = chamadas.find((arg) => arg.to === bob.email)!
    const propsDoBob = chamadaDoBob.template.props as { vencemAmanha: { cardId: string }[] }
    expect(propsDoBob.vencemAmanha.map((c) => c.cardId)).toEqual(["card-2"])
  })

  it("remove só a seção cujo toggle está desligado", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-20T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
    ])
    vi.mocked(getEmailPreference).mockImplementation(async (_userId, tipo) =>
      tipo === "CARD_OVERDUE"
    )

    await notificarPrazos(AGORA)

    expect(sendEmail).toHaveBeenCalledTimes(1)
    const { template } = vi.mocked(sendEmail).mock.calls[0][0]
    const props = template.props as { atrasados: unknown[]; vencemAmanha: unknown[] }
    expect(props.atrasados).toHaveLength(1)
    expect(props.vencemAmanha).toHaveLength(0)
  })

  it("cria as notificações mas não envia e-mail quando os dois toggles estão desligados", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(getEmailPreference).mockResolvedValue(false)

    const resumo = await notificarPrazos(AGORA)

    expect(createNotification).toHaveBeenCalledTimes(1)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(resumo.emailsEnviados).toBe(0)
  })
})

describe("notificarPrazos — falhas", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
  })

  it("uma pessoa com falha não impede as demais", async () => {
    cardsMockados([
      card({ id: "card-1", assigneeId: ana.id, assignee: ana }),
      card({ id: "card-2", assigneeId: bob.id, assignee: bob }),
    ])
    vi.mocked(createNotification).mockImplementation(async ({ recipientId }) => {
      if (recipientId === ana.id) throw new Error("banco fora")
      return { id: "notif-2" } as never
    })

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(1)
    expect(resumo.falhas).toHaveLength(1)
    expect(resumo.falhas[0]).toContain(ana.id)
    expect(resumo.falhas[0]).toContain("banco fora")
  })

  it("provedor de e-mail fora do ar não conta como enviado", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
    vi.mocked(sendEmail).mockResolvedValue(false)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(0)
    expect(resumo.falhas).toHaveLength(1)
    expect(resumo.falhas[0]).toContain(ana.id)
  })
})
