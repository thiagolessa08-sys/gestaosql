import { describe, it, expect } from "vitest"
import {
  formatarDataCurta,
  formatarDataCompleta,
  formatarDataCompacta,
  paraValorDeInputDate,
} from "@/lib/dates"

/**
 * O Prisma devolve colunas `@db.Date` em meia-noite UTC. Formatar esse valor
 * com a API local desloca o dia em qualquer fuso negativo: em São Paulo
 * (UTC-3), 2026-09-05T00:00:00Z é 21:00 de 04/09. Estes testes travam o
 * comportamento correto — a data exibida é a data gravada, em qualquer fuso.
 *
 * O "de" em "5 de set" é como o pt-BR formata mês abreviado; é o formato que a
 * UI já exibia. Aqui só o dia muda.
 */
const CINCO_DE_SETEMBRO = new Date("2026-09-05T00:00:00.000Z")
const PRIMEIRO_DE_JANEIRO = new Date("2026-01-01T00:00:00.000Z")

describe("formatarDataCurta", () => {
  it("mostra o dia gravado, não o anterior", () => {
    expect(formatarDataCurta(CINCO_DE_SETEMBRO)).toBe("5 de set")
  })

  it("não vira o ano na virada de janeiro", () => {
    expect(formatarDataCurta(PRIMEIRO_DE_JANEIRO)).toBe("1 de jan")
  })

  it("aceita string ISO, como vem de props serializadas", () => {
    expect(formatarDataCurta("2026-09-05T00:00:00.000Z")).toBe("5 de set")
  })

  it("devolve string vazia para data ausente", () => {
    expect(formatarDataCurta(null)).toBe("")
  })
})

describe("formatarDataCompleta", () => {
  it("mostra dd/mm/aaaa do dia gravado", () => {
    expect(formatarDataCompleta(CINCO_DE_SETEMBRO)).toBe("05/09/2026")
  })

  it("devolve string vazia para data ausente", () => {
    expect(formatarDataCompleta(null)).toBe("")
  })
})

describe("formatarDataCompacta", () => {
  it("mostra dd/mm/aa do dia gravado", () => {
    expect(formatarDataCompacta(CINCO_DE_SETEMBRO)).toBe("05/09/26")
  })
})

describe("paraValorDeInputDate", () => {
  it("produz o valor que o input type=date espera", () => {
    expect(paraValorDeInputDate(CINCO_DE_SETEMBRO)).toBe("2026-09-05")
  })

  it("é estável: o valor lido de volta é o mesmo gravado", () => {
    // Um input que exibe o dia errado grava o dia errado na próxima edição,
    // então o erro acumula. Este teste trava o ciclo completo.
    const valor = paraValorDeInputDate(CINCO_DE_SETEMBRO)
    expect(paraValorDeInputDate(new Date(valor))).toBe(valor)
  })

  it("devolve string vazia para data ausente", () => {
    expect(paraValorDeInputDate(null)).toBe("")
  })
})
