import { describe, it, expect } from "vitest"
import { hojeEmSaoPaulo, amanhaEmSaoPaulo, inicioDoDiaEmSaoPaulo } from "@/lib/dates"

describe("hojeEmSaoPaulo", () => {
  it("devolve a data do dia em São Paulo como meia-noite UTC", () => {
    // 11:00 UTC = 08:00 em São Paulo, horário em que o cron roda
    const resultado = hojeEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T00:00:00.000Z")
  })

  it("ainda considera o dia anterior às 23h de São Paulo", () => {
    // 02:00 UTC do dia 26 = 23:00 do dia 25 em São Paulo
    const resultado = hojeEmSaoPaulo(new Date("2026-08-26T02:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T00:00:00.000Z")
  })

  it("vira o dia às 03:00 UTC", () => {
    const resultado = hojeEmSaoPaulo(new Date("2026-08-26T03:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-26T00:00:00.000Z")
  })
})

describe("amanhaEmSaoPaulo", () => {
  it("devolve o dia seguinte como meia-noite UTC", () => {
    const resultado = amanhaEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-26T00:00:00.000Z")
  })

  it("atravessa a virada de mês", () => {
    const resultado = amanhaEmSaoPaulo(new Date("2026-08-31T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-09-01T00:00:00.000Z")
  })
})

describe("inicioDoDiaEmSaoPaulo", () => {
  it("devolve o instante UTC da meia-noite em São Paulo", () => {
    const resultado = inicioDoDiaEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T03:00:00.000Z")
  })
})
