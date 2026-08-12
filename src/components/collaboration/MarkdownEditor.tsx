"use client"

import { useEffect, useRef, useState } from "react"
import { Textarea } from "@/components/ui/textarea"
import { MarkdownRenderer } from "./MarkdownRenderer"
import { uploadCardImage } from "@/lib/uploadCardImage"

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  rows?: number
  cardId?: string
}

type Tab = "write" | "preview"

export function MarkdownEditor({ value, onChange, placeholder, rows = 4, cardId }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("write")
  const [pendingCount, setPendingCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Mantém o valor mais recente acessível dentro dos callbacks assíncronos
  // de upload (o componente é controlado; o closure de value ficaria obsoleto).
  const valueRef = useRef(value)
  useEffect(() => {
    valueRef.current = value
  }, [value])

  const uploading = pendingCount > 0

  async function uploadAndInsert(file: File, targetCardId: string) {
    const token = Math.random().toString(36).slice(2)
    const placeholderText = `![enviando ${file.name}…](uploading:${token})`

    // Insere o placeholder na posição atual do cursor.
    const ta = textareaRef.current
    const start = ta?.selectionStart ?? valueRef.current.length
    const end = ta?.selectionEnd ?? valueRef.current.length
    const withPlaceholder =
      valueRef.current.slice(0, start) + placeholderText + valueRef.current.slice(end)
    valueRef.current = withPlaceholder
    onChange(withPlaceholder)

    setPendingCount((n) => n + 1)
    setError(null)
    try {
      const { url, filename } = await uploadCardImage(file, targetCardId)
      const next = valueRef.current.replace(placeholderText, `![${filename}](${url})`)
      valueRef.current = next
      onChange(next)
    } catch (err) {
      const next = valueRef.current.replace(placeholderText, "")
      valueRef.current = next
      onChange(next)
      setError(err instanceof Error ? err.message : "Falha ao enviar a imagem.")
    } finally {
      setPendingCount((n) => n - 1)
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (!cardId) return
    const images = Array.from(e.clipboardData.files).filter((f) =>
      f.type.startsWith("image/")
    )
    if (images.length === 0) return
    e.preventDefault()
    for (const file of images) void uploadAndInsert(file, cardId)
  }

  return (
    <div className="border rounded-md overflow-hidden">
      {/* Tabs */}
      <div className="flex border-b bg-muted/40">
        <button
          type="button"
          onClick={() => setActiveTab("write")}
          className={`px-3 py-1.5 text-sm font-medium transition-colors ${
            activeTab === "write"
              ? "bg-background text-foreground border-b-2 border-primary -mb-px"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Escrever
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("preview")}
          className={`px-3 py-1.5 text-sm font-medium transition-colors ${
            activeTab === "preview"
              ? "bg-background text-foreground border-b-2 border-primary -mb-px"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Visualizar
        </button>
      </div>

      {/* Content */}
      <div className="p-2">
        {activeTab === "write" ? (
          <div>
            <Textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onPaste={handlePaste}
              placeholder={placeholder}
              rows={rows}
              className="border-none shadow-none resize-none focus-visible:ring-0 p-0"
            />
            {uploading && (
              <p className="text-xs text-muted-foreground mt-1">Enviando imagem…</p>
            )}
            {error && <p className="text-xs text-destructive mt-1">{error}</p>}
          </div>
        ) : (
          <div className="min-h-[6rem] py-1 px-1">
            {value.trim() ? (
              <MarkdownRenderer content={value} />
            ) : (
              <p className="text-sm text-muted-foreground italic">Nada para visualizar.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
