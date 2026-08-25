import { notificarPrazos } from "@/server/services/due-dates"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) {
    // Falha alto: sem o segredo configurado, a rota ficaria aberta
    console.error("[cron/prazos] CRON_SECRET não configurada")
    return Response.json({ error: "CRON_SECRET não configurada" }, { status: 503 })
  }

  if (request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return Response.json({ error: "Não autorizado" }, { status: 401 })
  }

  try {
    const resumo = await notificarPrazos()
    console.log("[cron/prazos] concluído:", resumo)
    return Response.json({ ok: true, ...resumo })
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : String(error)
    console.error("[cron/prazos] falhou:", error)
    return Response.json({ error: mensagem }, { status: 500 })
  }
}
