import React from "react"
import type { NotificationType } from "@prisma/client"
import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"
import {
  createNotification,
  getEmailPreference,
  findAvisosDePrazoDoDia,
} from "@/server/repositories/notifications"
import { sendEmail } from "@/server/email/send"
import {
  CardDueDigestEmail,
  type CardResumoEmail,
} from "@/server/email/templates/card-due-digest"
import { hojeEmSaoPaulo, amanhaEmSaoPaulo, inicioDoDiaEmSaoPaulo } from "@/lib/dates"
import { buildCardUrl } from "@/lib/urls"

export interface ResumoPrazos {
  cardsAvaliados: number
  dueSoon: number
  overdue: number
  emailsEnviados: number
  falhas: string[]
}

type CardComPrazo = Awaited<ReturnType<typeof findCardsComPrazoAteAmanha>>[number]

type TipoDePrazo = Extract<NotificationType, "CARD_DUE_SOON" | "CARD_OVERDUE">

interface AvisoPendente {
  card: CardComPrazo
  tipo: TipoDePrazo
}

/** dd/mm/aaaa a partir de uma coluna `@db.Date`, que chega em meia-noite UTC. */
function formatarPrazo(data: Date): string {
  const dia = String(data.getUTCDate()).padStart(2, "0")
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0")
  return `${dia}/${mes}/${data.getUTCFullYear()}`
}

function paraResumoEmail(card: CardComPrazo): CardResumoEmail {
  return {
    cardId: card.id,
    titulo: card.title,
    projetoNome: card.project.name,
    prazo: formatarPrazo(card.dueDate!),
    url: buildCardUrl(card.project.slug, card.sprintId),
  }
}

function montarAssunto(qtdAtrasados: number, qtdVencemAmanha: number): string {
  const partes: string[] = []
  if (qtdAtrasados > 0) {
    partes.push(qtdAtrasados === 1 ? "1 card atrasado" : `${qtdAtrasados} cards atrasados`)
  }
  if (qtdVencemAmanha > 0) {
    partes.push(
      qtdVencemAmanha === 1 ? "1 card vence amanhã" : `${qtdVencemAmanha} cards vencem amanhã`
    )
  }
  return `Seus prazos: ${partes.join(" e ")}`
}

const UM_DIA_MS = 24 * 60 * 60 * 1000

/**
 * "Vence amanhã" e "atrasado" são as duas únicas situações avisadas. Card que
 * vence hoje fica de fora: o aviso de véspera já saiu ontem e o de atraso sai
 * amanhã.
 *
 * A véspera é testada por faixa (`>= amanhã && < depois de amanhã`) em vez de
 * igualdade exata de timestamp. `Card.dueDate` é `@db.Date` e hoje chega
 * cravado em meia-noite UTC, mas se o driver algum dia devolver meia-noite
 * local a igualdade deixaria de casar e a véspera pararia de disparar sem erro
 * nenhum — o ramo de atraso, sendo `<`, continuaria funcionando. A faixa
 * preserva exatamente a semântica atual nos dois cenários.
 */
function classificar(card: CardComPrazo, hoje: Date, amanha: Date): TipoDePrazo | null {
  if (!card.dueDate || !card.assignee) return null
  const prazo = card.dueDate.getTime()
  const inicioDeAmanha = amanha.getTime()
  if (prazo >= inicioDeAmanha && prazo < inicioDeAmanha + UM_DIA_MS) return "CARD_DUE_SOON"
  if (prazo < hoje.getTime()) return "CARD_OVERDUE"
  return null
}

async function notificarUsuario(itens: AvisoPendente[]): Promise<boolean> {
  const usuario = itens[0].card.assignee!

  // DECISÃO CONSCIENTE: as `Notification` são gravadas ANTES do envio do
  // e-mail, o que faz o aviso ser at-most-once, não at-least-once. Se o
  // `sendEmail` abaixo falhar, o erro é registrado em `falhas`, mas estas
  // notificações já estão no banco com `createdAt` de hoje — e o dedupe diário
  // vai suprimir estes mesmos cards em qualquer nova execução do job hoje.
  // Consequência por tipo:
  //   - CARD_OVERDUE: custa um dia; amanhã o card continua atrasado e o aviso
  //     sai de novo.
  //   - CARD_DUE_SOON: o aviso é PERDIDO DEFINITIVAMENTE. Amanhã o card vence
  //     hoje, que por decisão de produto não gera aviso, e depois de amanhã já
  //     entra como atraso — a véspera nunca mais acontece para aquele card.
  // Inverter a ordem (enviar e só então gravar) trocaria isso por risco de
  // e-mail duplicado. A escolha entre os dois ainda não foi tomada pelo dono do
  // projeto; até que seja, o comportamento aqui é intencional.
  for (const { card, tipo } of itens) {
    const ehVespera = tipo === "CARD_DUE_SOON"
    await createNotification({
      recipientId: usuario.id,
      type: tipo,
      title: ehVespera ? "Card vence amanhã" : "Card atrasado",
      body: ehVespera
        ? `O card "${card.title}" vence amanhã.`
        : `O card "${card.title}" está com o prazo vencido.`,
      entityType: "card",
      entityId: card.id,
    })
  }

  const [vesperaHabilitada, atrasoHabilitado] = await Promise.all([
    getEmailPreference(usuario.id, "CARD_DUE_SOON"),
    getEmailPreference(usuario.id, "CARD_OVERDUE"),
  ])

  const atrasados = atrasoHabilitado
    ? itens.filter((i) => i.tipo === "CARD_OVERDUE").map((i) => paraResumoEmail(i.card))
    : []
  const vencemAmanha = vesperaHabilitada
    ? itens.filter((i) => i.tipo === "CARD_DUE_SOON").map((i) => paraResumoEmail(i.card))
    : []

  if (atrasados.length === 0 && vencemAmanha.length === 0) return false

  // Sem notificationId: o e-mail cobre vários cards, então não há vínculo 1:1
  // com uma notificação. O EmailLog fica ligado só ao destinatário.
  const enviou = await sendEmail({
    to: usuario.email,
    subject: montarAssunto(atrasados.length, vencemAmanha.length),
    template: React.createElement(CardDueDigestEmail, {
      recipientName: usuario.name,
      atrasados,
      vencemAmanha,
    }),
    recipientId: usuario.id,
  })

  // sendEmail nunca relança — se o provedor falhou, propagamos como erro para
  // que o resumo registre a falha em vez de contar um e-mail que não saiu.
  if (!enviou) {
    throw new Error(`Falha ao enviar e-mail para ${usuario.email}`)
  }

  return true
}

/**
 * Varre os cards com prazo e envia, para cada responsável, um único e-mail com
 * os seus cards atrasados e os que vencem amanhã. Idempotente por dia: cards
 * que já receberam o mesmo tipo de aviso desde a meia-noite de São Paulo são
 * descartados, então rodar o job duas vezes não duplica e-mail.
 */
export async function notificarPrazos(agora: Date = new Date()): Promise<ResumoPrazos> {
  const hoje = hojeEmSaoPaulo(agora)
  const amanha = amanhaEmSaoPaulo(agora)
  const inicioDoDia = inicioDoDiaEmSaoPaulo(agora)

  const cards = await findCardsComPrazoAteAmanha(amanha)

  const classificados: AvisoPendente[] = []
  for (const card of cards) {
    const tipo = classificar(card, hoje, amanha)
    if (tipo) classificados.push({ card, tipo })
  }

  const jaAvisados = await findAvisosDePrazoDoDia(
    classificados.map((c) => c.card.id),
    inicioDoDia
  )
  // A chave inclui o destinatário: o dedupe é por pessoa, não por card. Se o
  // responsável mudar no meio do dia, o aviso que já foi para a pessoa anterior
  // não pode suprimir o aviso da pessoa atual.
  const chavesAvisadas = new Set(
    jaAvisados.map((n) => `${n.entityId}:${n.type}:${n.recipientId}`)
  )
  const pendentes = classificados.filter(
    (c) => !chavesAvisadas.has(`${c.card.id}:${c.tipo}:${c.card.assignee!.id}`)
  )

  const porUsuario = new Map<string, AvisoPendente[]>()
  for (const item of pendentes) {
    const usuarioId = item.card.assignee!.id
    const lista = porUsuario.get(usuarioId) ?? []
    lista.push(item)
    porUsuario.set(usuarioId, lista)
  }

  const resumo: ResumoPrazos = {
    cardsAvaliados: cards.length,
    dueSoon: pendentes.filter((p) => p.tipo === "CARD_DUE_SOON").length,
    overdue: pendentes.filter((p) => p.tipo === "CARD_OVERDUE").length,
    emailsEnviados: 0,
    falhas: [],
  }

  // Sequencial e isolado por pessoa: falha de um destinatário não derruba os outros
  for (const [usuarioId, itens] of porUsuario) {
    try {
      const enviou = await notificarUsuario(itens)
      if (enviou) resumo.emailsEnviados += 1
    } catch (error) {
      resumo.falhas.push(
        `${usuarioId}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  return resumo
}
