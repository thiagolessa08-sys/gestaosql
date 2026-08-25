import { describe, it, expect } from "vitest"
import { render } from "@react-email/components"
import { CardDueDigestEmail, type CardResumoEmail } from "@/server/email/templates/card-due-digest"

const atrasado: CardResumoEmail = {
  cardId: "card-1",
  titulo: "Migrar relatório de vendas",
  projetoNome: "Projeto X",
  prazo: "20/08/2026",
  url: "https://gestao.sqltech.com.br/projetos/projeto-x/backlog",
}

const venceAmanha: CardResumoEmail = {
  cardId: "card-2",
  titulo: "Revisar contrato",
  projetoNome: "Projeto Y",
  prazo: "26/08/2026",
  url: "https://gestao.sqltech.com.br/projetos/projeto-y/sprints/s1/board",
}

describe("CardDueDigestEmail", () => {
  it("lista os cards atrasados com projeto, prazo e link", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[]} />
    )
    expect(html).toContain("Ana")
    expect(html).toContain("Migrar relatório de vendas")
    expect(html).toContain("Projeto X")
    expect(html).toContain("20/08/2026")
    expect(html).toContain("projetos/projeto-x/backlog")
  })

  it("omite a seção de atrasados quando não há nenhum", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[]} vencemAmanha={[venceAmanha]} />
    )
    expect(html).not.toContain("Atrasados")
    expect(html).toContain("Vencem amanhã")
    expect(html).toContain("Revisar contrato")
  })

  it("omite a seção de vencimento quando não há nenhum", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[]} />
    )
    expect(html).toContain("Atrasados")
    expect(html).not.toContain("Vencem amanhã")
  })

  it("mostra as duas seções quando há cards nas duas situações", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[venceAmanha]} />
    )
    expect(html).toContain("Atrasados")
    expect(html).toContain("Vencem amanhã")
  })
})
