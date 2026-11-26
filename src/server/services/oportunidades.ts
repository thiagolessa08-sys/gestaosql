import * as repo from "@/server/repositories/oportunidades"
import type { OportunidadeInput } from "@/lib/schemas/oportunidades"
import type { EtapaComercial, AtividadeComercial } from "@prisma/client"
import { getEtapaDaAtividade, getPrimeiraAtividade } from "@/lib/comercial"
import { removeArquivosDaOportunidade } from "@/server/services/oportunidadeAnexos"

export async function findAllOportunidades() {
  return repo.findAllOportunidades()
}

export async function createOportunidade(data: OportunidadeInput, createdById: string) {
  return repo.createOportunidade({ ...data, createdById })
}

export async function updateOportunidade(id: string, data: OportunidadeInput) {
  const existing = await repo.findOportunidadeById(id)
  if (!existing) throw new Error("Oportunidade não encontrada")
  return repo.updateOportunidade(id, data)
}

/**
 * Move bidirecional:
 * - payload.atividade → grava atividade + etapa derivada da atividade
 * - payload.etapa (drag) → grava etapa + primeira atividade da coluna (null p/ Concluído/Perdido)
 */
export async function moveOportunidade(
  id: string,
  payload: { atividade: AtividadeComercial } | { etapa: EtapaComercial }
) {
  if ("atividade" in payload) {
    return repo.moveOportunidade(id, {
      atividade: payload.atividade,
      etapa: getEtapaDaAtividade(payload.atividade),
    })
  }
  return repo.moveOportunidade(id, {
    etapa: payload.etapa,
    atividade: getPrimeiraAtividade(payload.etapa),
  })
}

export async function deleteOportunidade(id: string) {
  const existing = await repo.findOportunidadeById(id)
  if (!existing) throw new Error("Oportunidade não encontrada")
  // O banco apaga os registros de anexo em cascata; os arquivos só saem do
  // disco se forem removidos antes.
  await removeArquivosDaOportunidade(id)
  return repo.deleteOportunidade(id)
}

export async function addSubitem(oportunidadeId: string, texto: string, criadoEm?: Date) {
  return repo.addSubitem(oportunidadeId, texto, criadoEm)
}

export async function updateSubitemData(id: string, criadoEm: Date) {
  return repo.updateSubitemData(id, criadoEm)
}

export async function toggleSubitem(id: string) {
  return repo.toggleSubitem(id)
}

export async function deleteSubitem(id: string) {
  return repo.deleteSubitem(id)
}
