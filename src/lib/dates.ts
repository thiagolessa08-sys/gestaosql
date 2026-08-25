const FUSO_NEGOCIO = "America/Sao_Paulo"

/** Diferença entre a meia-noite em São Paulo e a meia-noite UTC do mesmo dia. */
const HORAS_ATRAS_DE_UTC = 3 // UTC-3, sem horário de verão no Brasil desde 2019

/**
 * Data do dia corrente no fuso do negócio, normalizada em meia-noite UTC — o
 * mesmo formato em que o Prisma devolve colunas `@db.Date`, o que torna a
 * comparação com `Card.dueDate` direta.
 */
export function hojeEmSaoPaulo(agora: Date = new Date()): Date {
  // Os componentes são lidos por nome, via formatToParts, e não por posição na
  // string formatada: um runtime com ICU reduzido pode ignorar o locale pedido
  // e formatar como M/D/YYYY, o que faria um split por posição devolver
  // Invalid Date silenciosamente — e toda comparação de prazo passaria a ser
  // falsa, com o job respondendo 200 sem avisar ninguém.
  const formatador = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_NEGOCIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })

  const partes = formatador.formatToParts(agora)
  const ano = Number(partes.find((p) => p.type === "year")?.value)
  const mes = Number(partes.find((p) => p.type === "month")?.value)
  const dia = Number(partes.find((p) => p.type === "day")?.value)

  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) {
    throw new Error(
      `Não foi possível obter a data em ${FUSO_NEGOCIO}: ` +
        `ano=${ano}, mês=${mes}, dia=${dia}. Verifique o suporte a Intl/ICU do runtime.`
    )
  }

  return new Date(Date.UTC(ano, mes - 1, dia))
}

/** Data do dia seguinte no fuso do negócio, em meia-noite UTC. */
export function amanhaEmSaoPaulo(agora: Date = new Date()): Date {
  const hoje = hojeEmSaoPaulo(agora)
  return new Date(hoje.getTime() + 24 * 60 * 60 * 1000)
}

/**
 * Instante UTC em que o dia corrente começou em São Paulo. Usado para saber
 * o que já foi notificado "hoje" na visão do usuário, não na do servidor.
 */
export function inicioDoDiaEmSaoPaulo(agora: Date = new Date()): Date {
  return new Date(hojeEmSaoPaulo(agora).getTime() + HORAS_ATRAS_DE_UTC * 60 * 60 * 1000)
}
