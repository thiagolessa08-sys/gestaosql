import path from "path"
import fs from "fs/promises"
import { randomUUID } from "crypto"
import type { TipoAnexoComercial } from "@prisma/client"
import {
  createAnexo,
  findAnexoById,
  findAnexosAtivosByOportunidade,
  softDeleteAnexo,
  sumAnexoSizeByOportunidade,
} from "@/server/repositories/oportunidadeAnexos"
import {
  MAX_ATTACHMENT_FILE_SIZE as MAX_FILE_SIZE,
  MAX_ATTACHMENT_CARD_TOTAL as MAX_TOTAL,
  formatBytes,
} from "@/lib/attachments"

// Mesmo disco dos anexos de card, em subpasta própria: a raiz vem de
// ATTACHMENT_STORAGE_PATH, então um único volume atende aos dois em produção.
function getStorageRoot() {
  return process.env.ATTACHMENT_STORAGE_PATH ?? "./data/attachments"
}

export function getAnexoComercialPath(oportunidadeId: string, filename: string) {
  return path.join(getStorageRoot(), "comercial", oportunidadeId, filename)
}

export async function saveAnexoComercial(params: {
  oportunidadeId: string
  tipo: TipoAnexoComercial
  uploadedById: string
  filename: string
  mimeType: string
  buffer: Buffer
}) {
  if (params.buffer.length === 0) {
    throw new Error("Arquivo vazio.")
  }
  if (params.buffer.length > MAX_FILE_SIZE) {
    throw new Error(`Arquivo muito grande. Máximo ${formatBytes(MAX_FILE_SIZE)} por arquivo.`)
  }

  const currentTotal = await sumAnexoSizeByOportunidade(params.oportunidadeId)
  if (currentTotal + params.buffer.length > MAX_TOTAL) {
    throw new Error(`Limite de ${formatBytes(MAX_TOTAL)} de anexos por oportunidade atingido.`)
  }

  // Nome no disco: UUID + nome original sanitizado (caracteres inválidos no
  // Windows etc.). O nome de exibição é preservado no banco.
  const safeName = params.filename.replace(/[^\w.\- ]+/g, "_").slice(0, 120)
  const uniqueFilename = `${randomUUID()}-${safeName}`
  const storagePath = getAnexoComercialPath(params.oportunidadeId, uniqueFilename)

  await fs.mkdir(path.dirname(storagePath), { recursive: true })
  await fs.writeFile(storagePath, params.buffer)

  return createAnexo({
    oportunidadeId: params.oportunidadeId,
    tipo: params.tipo,
    uploadedById: params.uploadedById,
    filename: params.filename,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    storagePath,
  })
}

export async function removeAnexoComercial(anexoId: string) {
  const anexo = await findAnexoById(anexoId)
  if (!anexo) throw new Error("Anexo não encontrado")

  // Falha ao apagar do disco não é fatal: o registro some de qualquer forma.
  try {
    await fs.unlink(anexo.storagePath)
  } catch {
    // arquivo já pode ter sido removido
  }

  return softDeleteAnexo(anexoId)
}

export async function getAnexoComercialFile(anexoId: string) {
  const anexo = await findAnexoById(anexoId)
  if (!anexo || anexo.deletedAt) throw new Error("Anexo não encontrado")

  const buffer = await fs.readFile(anexo.storagePath)
  return { buffer, filename: anexo.filename, mimeType: anexo.mimeType }
}

/**
 * Apaga do disco os arquivos de uma oportunidade antes de ela ser excluída
 * (o banco faz cascade; o disco não). Erros de disco são ignorados.
 */
export async function removeArquivosDaOportunidade(oportunidadeId: string) {
  const anexos = await findAnexosAtivosByOportunidade(oportunidadeId)
  await Promise.all(
    anexos.map(async (a) => {
      try {
        await fs.unlink(a.storagePath)
      } catch {
        // ignora
      }
    })
  )
}
