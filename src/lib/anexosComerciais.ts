// Tipos de documento que uma oportunidade comercial pode ter anexados.
// Sem dependências de servidor: importado por componentes "use client".

import { TipoAnexoComercial } from "@prisma/client"

export interface TipoAnexoConfig {
  enum: TipoAnexoComercial
  label: string
  /** Texto do botão de upload ("Anexar proposta") */
  acao: string
}

export const TIPOS_ANEXO_COMERCIAL: TipoAnexoConfig[] = [
  { enum: TipoAnexoComercial.PROPOSTA, label: "Proposta Comercial", acao: "Anexar proposta" },
  { enum: TipoAnexoComercial.CONTRATO, label: "Contrato", acao: "Anexar contrato" },
]

export function getTipoAnexoConfig(tipo: TipoAnexoComercial): TipoAnexoConfig {
  const config = TIPOS_ANEXO_COMERCIAL.find((t) => t.enum === tipo)
  if (!config) throw new Error(`Tipo de anexo desconhecido: ${tipo}`)
  return config
}

export function isTipoAnexoComercial(value: unknown): value is TipoAnexoComercial {
  return typeof value === "string" && TIPOS_ANEXO_COMERCIAL.some((t) => t.enum === value)
}

/** Forma mínima de um anexo que a UI precisa (sem storagePath, que é interno). */
export interface AnexoComercialResumo {
  id: string
  tipo: TipoAnexoComercial
  filename: string
  mimeType: string
  sizeBytes: number
  uploadedAt: Date
  uploadedBy: { id: string; name: string } | null
}
