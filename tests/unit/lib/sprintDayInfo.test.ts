import { describe, it, expect } from "vitest"
import { sprintDayInfo } from "@/lib/sprintDayInfo"

const d = (y: number, m: number, day: number, h = 0) => new Date(y, m - 1, day, h)

describe("sprintDayInfo", () => {
  it("PLANNED com início no futuro → 'Inicia em Nd'", () => {
    const s = { status: "PLANNED", plannedStartDate: d(2026, 8, 5), plannedEndDate: d(2026, 8, 9) }
    expect(sprintDayInfo(s, d(2026, 8, 1))).toBe("Inicia em 4d")
  })

  it("PLANNED com início hoje (mesmo dia, hora diferente) → 'Inicia hoje'", () => {
    const s = { status: "PLANNED", plannedStartDate: d(2026, 8, 5, 0), plannedEndDate: d(2026, 8, 9) }
    expect(sprintDayInfo(s, d(2026, 8, 5, 14))).toBe("Inicia hoje")
  })

  it("PLANNED com início no passado → 'Início atrasado (Xd)'", () => {
    const s = { status: "PLANNED", plannedStartDate: d(2026, 8, 13), plannedEndDate: d(2026, 8, 14) }
    expect(sprintDayInfo(s, d(2026, 8, 18))).toBe("Início atrasado (5d)")
  })

  it("ACTIVE → 'Dia X de Y'", () => {
    const s = { status: "ACTIVE", plannedStartDate: d(2026, 8, 10), plannedEndDate: d(2026, 8, 14) }
    expect(sprintDayInfo(s, d(2026, 8, 12))).toBe("Dia 3 de 5")
  })

  it("COMPLETED → 'Encerrada'", () => {
    const s = { status: "COMPLETED", plannedStartDate: d(2026, 8, 10), plannedEndDate: d(2026, 8, 14) }
    expect(sprintDayInfo(s, d(2026, 8, 20))).toBe("Encerrada")
  })

  it("CANCELLED → 'Encerrada'", () => {
    const s = { status: "CANCELLED", plannedStartDate: d(2026, 8, 10), plannedEndDate: d(2026, 8, 14) }
    expect(sprintDayInfo(s, d(2026, 8, 20))).toBe("Encerrada")
  })
})
