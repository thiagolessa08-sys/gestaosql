"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { FileText, Paperclip, X } from "lucide-react"
import type { TipoAnexoComercial } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { MAX_ATTACHMENT_FILE_SIZE, formatBytes } from "@/lib/attachments"
import { TIPOS_ANEXO_COMERCIAL, type AnexoComercialResumo } from "@/lib/anexosComerciais"

interface Props {
  oportunidadeId: string
  anexos: AnexoComercialResumo[]
}

/** `uploadedAt` é um timestamp real: exibido no fuso do leitor (não é data sem hora). */
function formatarEnviadoEm(valor: Date | string): string {
  return new Date(valor).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
}

/**
 * Proposta comercial e contrato da oportunidade. Cada tipo tem seu próprio
 * botão de upload e lista; os arquivos são persistidos na hora (não dependem
 * do botão Salvar do modal), como as atividades realizadas.
 */
export function AnexosComerciaisSection({ oportunidadeId, anexos: initial }: Props) {
  const router = useRouter()
  const [anexos, setAnexos] = useState<AnexoComercialResumo[]>(initial)
  const [enviando, setEnviando] = useState<TipoAnexoComercial | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const inputRefs = useRef<Partial<Record<TipoAnexoComercial, HTMLInputElement | null>>>({})

  async function handleFileChange(tipo: TipoAnexoComercial, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const input = e.target
    if (!file) return

    // Validação antecipada: feedback imediato, sem upload à toa.
    if (file.size > MAX_ATTACHMENT_FILE_SIZE) {
      setErro(
        `"${file.name}" tem ${formatBytes(file.size)}. O limite é ${formatBytes(MAX_ATTACHMENT_FILE_SIZE)} por arquivo.`
      )
      input.value = ""
      return
    }

    setEnviando(tipo)
    setErro(null)

    const formData = new FormData()
    formData.set("file", file)
    formData.set("oportunidadeId", oportunidadeId)
    formData.set("tipo", tipo)

    try {
      const res = await fetch("/api/comercial/anexos/upload", { method: "POST", body: formData })

      // Respostas de infraestrutura (ex.: 413 de um proxy) podem não ser JSON.
      let json: Partial<AnexoComercialResumo> & { error?: string } = {}
      try {
        json = await res.json()
      } catch {
        setErro(
          res.status === 413
            ? "Arquivo rejeitado pelo servidor por ser muito grande."
            : `Falha no upload (erro ${res.status}).`
        )
        return
      }

      if (!res.ok || !json.id) {
        setErro(json.error ?? `Erro ao fazer upload (${res.status}).`)
        return
      }

      setAnexos((prev) => [
        {
          id: json.id!,
          tipo,
          filename: json.filename ?? file.name,
          mimeType: json.mimeType ?? file.type ?? "application/octet-stream",
          sizeBytes: json.sizeBytes ?? file.size,
          uploadedAt: json.uploadedAt ? new Date(json.uploadedAt) : new Date(),
          uploadedBy: json.uploadedBy ?? null,
        },
        ...prev,
      ])
      router.refresh()
    } catch {
      setErro("Falha na conexão ao fazer upload.")
    } finally {
      setEnviando(null)
      input.value = ""
    }
  }

  async function handleDelete(anexo: AnexoComercialResumo) {
    if (!confirm(`Excluir "${anexo.filename}"?`)) return
    setErro(null)

    try {
      const res = await fetch(`/api/comercial/anexos/${anexo.id}`, { method: "DELETE" })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        setErro(json.error ?? "Erro ao excluir anexo.")
        return
      }
      setAnexos((prev) => prev.filter((a) => a.id !== anexo.id))
      router.refresh()
    } catch {
      setErro("Falha na conexão ao excluir anexo.")
    }
  }

  return (
    <div className="space-y-3">
      <span className="text-sm font-medium">Documentos</span>

      {erro && <p className="text-xs text-destructive">{erro}</p>}

      {TIPOS_ANEXO_COMERCIAL.map((tipoConfig) => {
        const doTipo = anexos.filter((a) => a.tipo === tipoConfig.enum)
        const enviandoEste = enviando === tipoConfig.enum
        return (
          <div key={tipoConfig.enum} className="rounded-md border border-border p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {tipoConfig.label}
                {doTipo.length > 0 && ` (${doTipo.length})`}
              </span>
              <input
                ref={(el) => { inputRefs.current[tipoConfig.enum] = el }}
                type="file"
                className="hidden"
                onChange={(e) => handleFileChange(tipoConfig.enum, e)}
                disabled={enviando !== null}
              />
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => inputRefs.current[tipoConfig.enum]?.click()}
                disabled={enviando !== null}
              >
                <Paperclip className="w-3.5 h-3.5 mr-1" />
                {enviandoEste ? "Enviando..." : tipoConfig.acao}
              </Button>
            </div>

            {doTipo.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum arquivo anexado.</p>
            ) : (
              <ul className="space-y-1">
                {doTipo.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 group">
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <a
                        href={`/api/comercial/anexos/${a.id}`}
                        download={a.filename}
                        className="text-sm font-medium hover:underline truncate block"
                        title={a.filename}
                      >
                        {a.filename}
                      </a>
                      <p className="text-[10px] text-muted-foreground">
                        {formatBytes(a.sizeBytes)}
                        {a.uploadedBy?.name && ` · ${a.uploadedBy.name}`}
                        {" · "}
                        {formatarEnviadoEm(a.uploadedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(a)}
                      className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity shrink-0"
                      aria-label={`Excluir ${a.filename}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}
