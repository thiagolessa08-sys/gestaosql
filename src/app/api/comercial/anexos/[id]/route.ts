import { NextRequest, NextResponse } from "next/server"
import type { Session } from "next-auth"
import { auth } from "@/server/auth/config"
import { findAnexoById } from "@/server/repositories/oportunidadeAnexos"
import { carregarOportunidadeAcessivel } from "@/server/services/oportunidadeAcesso"
import { getAnexoComercialFile, removeAnexoComercial } from "@/server/services/oportunidadeAnexos"

interface Params {
  params: Promise<{ id: string }>
}

/** Localiza o anexo e checa acesso à oportunidade dona; devolve a resposta de erro pronta, se houver. */
async function autorizarAnexo(user: Session["user"], id: string) {
  const anexo = await findAnexoById(id)
  if (!anexo || anexo.deletedAt) {
    return { erro: NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 }) }
  }
  const op = await carregarOportunidadeAcessivel(user, anexo.oportunidadeId)
  if (op === null) {
    return { erro: NextResponse.json({ error: "Oportunidade não encontrada" }, { status: 404 }) }
  }
  if (op === "forbidden") {
    return { erro: NextResponse.json({ error: "Sem permissão" }, { status: 403 }) }
  }
  return { anexo }
}

export async function GET(request: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session?.user.id) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  }

  const { id } = await params
  const acesso = await autorizarAnexo(session.user, id)
  if ("erro" in acesso) return acesso.erro

  try {
    const { buffer, filename, mimeType } = await getAnexoComercialFile(id)
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
        "Content-Length": buffer.length.toString(),
      },
    })
  } catch {
    return NextResponse.json({ error: "Arquivo não disponível" }, { status: 404 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const session = await auth()
  if (!session?.user.id) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  }

  const { id } = await params
  const acesso = await autorizarAnexo(session.user, id)
  if ("erro" in acesso) return acesso.erro

  await removeAnexoComercial(id)
  return NextResponse.json({ success: true })
}
