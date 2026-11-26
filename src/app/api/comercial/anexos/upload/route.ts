import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/server/auth/config"
import { isTipoAnexoComercial } from "@/lib/anexosComerciais"
import { carregarOportunidadeAcessivel } from "@/server/services/oportunidadeAcesso"
import { saveAnexoComercial } from "@/server/services/oportunidadeAnexos"

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user.id) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  }

  try {
    const formData = await request.formData()
    const file = formData.get("file") as File | null
    const oportunidadeId = formData.get("oportunidadeId") as string | null
    const tipo = formData.get("tipo")

    if (!file || !oportunidadeId) {
      return NextResponse.json({ error: "Arquivo e oportunidadeId são obrigatórios" }, { status: 400 })
    }
    if (!isTipoAnexoComercial(tipo)) {
      return NextResponse.json({ error: "Tipo de anexo inválido" }, { status: 400 })
    }

    const op = await carregarOportunidadeAcessivel(session.user, oportunidadeId)
    if (op === null) {
      return NextResponse.json({ error: "Oportunidade não encontrada" }, { status: 404 })
    }
    if (op === "forbidden") {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    const anexo = await saveAnexoComercial({
      oportunidadeId,
      tipo,
      uploadedById: session.user.id,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      buffer,
    })

    return NextResponse.json(anexo)
  } catch (error) {
    console.error("[comercial/anexos/upload] falha ao salvar anexo:", error)
    const message = error instanceof Error ? error.message : "Erro ao fazer upload"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
