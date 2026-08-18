"use server"

import { getRequiredSession } from "@/server/auth/helpers"
import { isAdminProjetos } from "@/lib/acesso"
import { db } from "@/server/db"

const includeCard = {
  project: { select: { name: true, slug: true } },
  sprint: { select: { name: true } },
  assignee: { select: { id: true, name: true } },
} as const

export async function getCardsPorUsuarioAction(usuarioId: string) {
  const session = await getRequiredSession()
  const soMinhas = !isAdminProjetos(session.user)

  if (!soMinhas && usuarioId === "__sem_responsavel__") {
    return db.card.findMany({
      where: { archivedAt: null, assigneeId: null },
      include: includeCard,
      orderBy: { updatedAt: "desc" },
    })
  }

  const alvo = soMinhas ? session.user.id : usuarioId
  return db.card.findMany({
    where: { archivedAt: null, assigneeId: alvo },
    include: includeCard,
    orderBy: { updatedAt: "desc" },
  })
}

export async function getCardsPorProjetoAction(projetoId: string) {
  const session = await getRequiredSession()
  const soMinhas = !isAdminProjetos(session.user)
  return db.card.findMany({
    where: { archivedAt: null, projectId: projetoId, ...(soMinhas ? { assigneeId: session.user.id } : {}) },
    include: includeCard,
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  })
}
