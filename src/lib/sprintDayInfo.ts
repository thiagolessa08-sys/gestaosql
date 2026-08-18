// Texto de status temporal de uma sprint (ex.: "Inicia em 3d", "Dia 2 de 5").
// `now` é injetável para testes determinísticos.

interface SprintDates {
  status: string
  plannedStartDate: Date
  plannedEndDate: Date
}

function diffInDays(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86400000)
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function sprintDayInfo(sprint: SprintDates, now: Date = new Date()): string | null {
  const start = new Date(sprint.plannedStartDate)
  const end = new Date(sprint.plannedEndDate)

  if (sprint.status === "ACTIVE") {
    const totalDays = diffInDays(start, end) + 1
    const currentDay = Math.min(diffInDays(start, now) + 1, totalDays)
    return `Dia ${currentDay} de ${totalDays}`
  }
  if (sprint.status === "PLANNED") {
    // Compara por dia de calendário para não sofrer com a hora do dia.
    const daysUntil = diffInDays(startOfDay(now), startOfDay(start))
    if (daysUntil > 0) return `Inicia em ${daysUntil}d`
    if (daysUntil === 0) return "Inicia hoje"
    return `Início atrasado (${-daysUntil}d)`
  }
  if (sprint.status === "COMPLETED" || sprint.status === "CANCELLED") {
    return "Encerrada"
  }
  return null
}
