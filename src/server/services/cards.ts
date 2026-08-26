import type { CardStatus, Priority } from "@prisma/client"
import {
  findCardById,
  createCard as createCardRecord,
  updateCard as updateCardRecord,
  archiveCard as archiveCardRecord,
  updateCardStatus,
  updateCardPosition,
  countCardsByStatus,
} from "@/server/repositories/cards"
import { findProjectById } from "@/server/repositories/projects"
import { setCardTags } from "@/server/repositories/tags"
import { writeAudit } from "@/server/services/audit"
import { notifyCardAssigned } from "@/server/services/notifications"
import { db } from "@/server/db"

interface CreateCardInput {
  projectId: string
  sprintId?: string
  title: string
  description?: string
  assigneeId?: string
  priority: Priority
  storyPoints?: number
  dueDate?: Date
  createdById: string
  tagIds?: string[]
  /**
   * Se quem cria é membro simples do projeto (papel MEMBER e não admin de
   * projetos). Calculado pela action, que já conhece sessão e papel — o service
   * só aplica a regra.
   */
  criadorEhMembroSimples?: boolean
}

export async function createCard(input: CreateCardInput) {
  // Position = count of existing cards in this status/sprint
  const position = await countCardsByStatus(
    input.projectId,
    input.sprintId ?? "",
    "BACKLOG"
  )

  // Backlog e board mostram ao membro simples só os cards atribuídos a ele.
  // Sem responsável, o card que ele acabou de criar sairia da própria vista —
  // e a criação rápida do board não tem nem campo de responsável para
  // preencher. Responsável informado nunca é sobrescrito: delegar continua
  // possível, com a consequência de o card sair da visão de quem delegou.
  const assigneeId =
    input.assigneeId ?? (input.criadorEhMembroSimples ? input.createdById : undefined)

  const card = await createCardRecord({
    projectId: input.projectId,
    sprintId: input.sprintId,
    title: input.title,
    description: input.description,
    assigneeId,
    priority: input.priority,
    storyPoints: input.storyPoints,
    dueDate: input.dueDate,
    createdById: input.createdById,
    position,
  })

  if (input.tagIds && input.tagIds.length > 0) {
    await setCardTags(card.id, input.tagIds)
  }

  await writeAudit({
    projectId: input.projectId,
    actorId: input.createdById,
    entityType: "card",
    entityId: card.id,
    action: "CREATE",
  })

  // Notifica só quando o responsável é outra pessoa: ninguém precisa ser
  // avisado de um card que acabou de criar para si mesmo.
  if (assigneeId && assigneeId !== input.createdById) {
    try {
      const project = await findProjectById(input.projectId)
      if (project) {
        await notifyCardAssigned({
          assigneeId,
          actorId: input.createdById,
          cardId: card.id,
          cardTitle: card.title,
          projectId: input.projectId,
          projectName: project.name,
          projectSlug: project.slug,
          sprintId: card.sprintId ?? null,
        })
      }
    } catch (error) {
      // Falha de notificação não invalida a criação do card, mas precisa
      // aparecer no log: é o único sinal de que o aviso não saiu.
      console.error("Falha ao notificar responsável na criação do card", error)
    }
  }

  return card
}

interface UpdateCardInput {
  cardId: string
  actorId: string
  data: {
    title?: string
    description?: string | null
    assigneeId?: string | null
    priority?: Priority
    storyPoints?: number | null
    dataInicio?: Date | null
    dueDate?: Date | null
    tagIds?: string[]
    mainActivityId?: string | null
  }
}

export async function updateCard({ cardId, actorId, data }: UpdateCardInput) {
  const card = await findCardById(cardId)
  if (!card) throw new Error("Card não encontrado")

  const { tagIds, ...rest } = data
  const updated = await updateCardRecord(cardId, rest)

  if (tagIds !== undefined) {
    await setCardTags(cardId, tagIds)
  }

  await writeAudit({
    projectId: card.projectId,
    actorId,
    entityType: "card",
    entityId: cardId,
    action: "UPDATE",
    changes: { after: data },
  })

  // Notify new assignee when assignee changes to a non-null value
  if (data.assigneeId != null && data.assigneeId !== card.assigneeId) {
    try {
      const project = await findProjectById(card.projectId)
      if (project) {
        await notifyCardAssigned({
          assigneeId: data.assigneeId,
          actorId,
          cardId,
          cardTitle: card.title,
          projectId: card.projectId,
          projectName: project.name,
          projectSlug: project.slug,
          sprintId: card.sprintId ?? null,
        })
      }
    } catch (error) {
      // Falha de notificação não invalida a atualização do card, mas precisa
      // aparecer no log: é o único sinal de que o aviso não saiu.
      console.error("Falha ao notificar novo responsável do card", error)
    }
  }

  return updated
}

interface ArchiveCardInput {
  cardId: string
  actorId: string
}

export async function archiveCard({ cardId, actorId }: ArchiveCardInput) {
  const card = await findCardById(cardId)
  if (!card) throw new Error("Card não encontrado")

  const archived = await archiveCardRecord(cardId)

  await writeAudit({
    projectId: card.projectId,
    actorId,
    entityType: "card",
    entityId: cardId,
    action: "DELETE",
  })

  return archived
}

interface MoveCardInput {
  cardId: string
  toStatus: CardStatus
  toPosition?: number
  actorId: string
}

export async function moveCard({ cardId, toStatus, toPosition, actorId }: MoveCardInput) {
  const card = await findCardById(cardId)
  if (!card) throw new Error("Card não encontrado")

  const fromStatus = card.status

  // Calculate position if not provided (append to end of target column)
  let position = toPosition
  if (position === undefined) {
    position = await countCardsByStatus(card.projectId, card.sprintId ?? "", toStatus)
  }

  await updateCardStatus(cardId, toStatus, position)

  // Record status transition (analytics-ready)
  await db.cardStatusTransition.create({
    data: {
      cardId,
      fromStatus,
      toStatus,
      sprintId: card.sprintId,
      movedById: actorId,
    },
  })

  await writeAudit({
    projectId: card.projectId,
    actorId,
    entityType: "card",
    entityId: cardId,
    action: "MOVE",
    changes: { before: { status: fromStatus }, after: { status: toStatus } },
  })
}

export async function reorderCard(cardId: string, newPosition: number) {
  return updateCardPosition(cardId, newPosition)
}
