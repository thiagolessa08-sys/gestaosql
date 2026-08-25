import { db } from "@/server/db"
import type { NotificationType } from "@prisma/client"

export async function createNotification(data: {
  recipientId: string
  type: NotificationType
  title: string
  body: string
  entityType?: string
  entityId?: string
}) {
  return db.notification.create({ data })
}

export async function findNotificationsByUser(
  userId: string,
  opts?: { limit?: number; offset?: number }
) {
  const limit = opts?.limit ?? 20
  const offset = opts?.offset ?? 0

  return db.notification.findMany({
    where: { recipientId: userId },
    orderBy: [{ readAt: "asc" }, { createdAt: "desc" }],
    take: limit,
    skip: offset,
  })
}

export async function countUnreadNotifications(userId: string) {
  return db.notification.count({
    where: { recipientId: userId, readAt: null },
  })
}

export async function markNotificationRead(id: string) {
  await db.notification.update({
    where: { id },
    data: { readAt: new Date() },
  })
}

export async function markAllNotificationsRead(userId: string) {
  await db.notification.updateMany({
    where: { recipientId: userId, readAt: null },
    data: { readAt: new Date() },
  })
}

export async function getEmailPreference(
  userId: string,
  type: NotificationType
): Promise<boolean> {
  const pref = await db.userNotificationPreference.findUnique({
    where: { userId_notificationType: { userId, notificationType: type } },
  })
  return pref?.emailEnabled ?? true
}

/**
 * Avisos de prazo já criados desde o início do dia, usados para não repetir
 * o mesmo aviso quando o job roda mais de uma vez.
 *
 * O `recipientId` faz parte do resultado porque o dedupe é por destinatário, e
 * não por card: se o responsável do card mudar no meio do dia, o aviso de hoje
 * enviado à pessoa anterior não pode suprimir o aviso da pessoa atual.
 */
export async function findAvisosDePrazoDoDia(cardIds: string[], inicioDoDia: Date) {
  if (cardIds.length === 0) return []

  return db.notification.findMany({
    where: {
      type: { in: ["CARD_DUE_SOON", "CARD_OVERDUE"] },
      entityType: "card",
      entityId: { in: cardIds },
      createdAt: { gte: inicioDoDia },
    },
    select: { type: true, entityId: true, recipientId: true },
  })
}
