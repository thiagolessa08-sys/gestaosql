import { db } from "@/server/db"
import type { TipoAnexoComercial } from "@prisma/client"

/** Include reutilizado pelas consultas de oportunidade: só anexos ativos, mais recentes primeiro. */
export const anexosAtivosInclude = {
  where: { deletedAt: null },
  orderBy: { uploadedAt: "desc" },
  select: {
    id: true,
    tipo: true,
    filename: true,
    mimeType: true,
    sizeBytes: true,
    uploadedAt: true,
    uploadedBy: { select: { id: true, name: true } },
  },
} as const

export async function findAnexoById(id: string) {
  return db.oportunidadeAnexo.findUnique({ where: { id } })
}

export async function findAnexosAtivosByOportunidade(oportunidadeId: string) {
  return db.oportunidadeAnexo.findMany({
    where: { oportunidadeId, deletedAt: null },
    orderBy: { uploadedAt: "desc" },
  })
}

export async function createAnexo(data: {
  oportunidadeId: string
  tipo: TipoAnexoComercial
  uploadedById: string
  filename: string
  mimeType: string
  sizeBytes: number
  storagePath: string
}) {
  return db.oportunidadeAnexo.create({
    data,
    select: anexosAtivosInclude.select,
  })
}

export async function softDeleteAnexo(id: string) {
  return db.oportunidadeAnexo.update({
    where: { id },
    data: { deletedAt: new Date() },
  })
}

export async function sumAnexoSizeByOportunidade(oportunidadeId: string) {
  const result = await db.oportunidadeAnexo.aggregate({
    where: { oportunidadeId, deletedAt: null },
    _sum: { sizeBytes: true },
  })
  return result._sum.sizeBytes ?? 0
}
