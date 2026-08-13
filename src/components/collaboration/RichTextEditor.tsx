"use client"

import { useEffect, useRef, useState } from "react"
import { buildEditorDom, serialize } from "@/lib/richText"
import { uploadCardImage } from "@/lib/uploadCardImage"

interface Props {
  value: string
  onChange: (value: string) => void
  cardId?: string
  placeholder?: string
}

export function RichTextEditor({ value, onChange, cardId, placeholder }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // Último markdown emitido por este editor — usado para distinguir uma
  // mudança externa de `value` (que deve re-renderizar o DOM) de uma mudança
  // originada da própria digitação (que não deve mexer no cursor).
  const lastEmitted = useRef<string | null>(null)

  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function renderValue(md: string) {
    const el = ref.current
    if (!el) return
    el.textContent = ""
    el.appendChild(buildEditorDom(md, document))
  }

  // Render inicial + resposta a mudanças externas de `value`.
  useEffect(() => {
    if (value === lastEmitted.current) return
    lastEmitted.current = null
    renderValue(value)
  }, [value])

  function emit() {
    const el = ref.current
    if (!el) return
    const md = serialize(el)
    lastEmitted.current = md
    onChange(md)
  }

  function insertText(text: string) {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && ref.current?.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const node = document.createTextNode(text)
      range.insertNode(node)
      range.setStartAfter(node)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      ref.current?.appendChild(document.createTextNode(text))
    }
    emit()
  }

  function insertImage(url: string, filename: string) {
    const img = document.createElement("img")
    img.setAttribute("src", url)
    img.setAttribute("alt", filename)
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && ref.current?.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0)
      range.deleteContents()
      range.insertNode(img)
      range.setStartAfter(img)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      ref.current?.appendChild(img)
    }
    emit()
  }

  async function uploadImage(file: File, targetCardId: string) {
    setUploading(true)
    setError(null)
    try {
      const { url, filename } = await uploadCardImage(file, targetCardId)
      insertImage(url, filename)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enviar a imagem.")
    } finally {
      setUploading(false)
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const images = Array.from(e.clipboardData.files).filter((f) =>
      f.type.startsWith("image/")
    )
    if (cardId && images.length > 0) {
      e.preventDefault()
      for (const file of images) void uploadImage(file, cardId)
      return
    }
    const text = e.clipboardData.getData("text/plain")
    e.preventDefault()
    if (text) insertText(text)
  }

  return (
    <div>
      <div
        ref={ref}
        role="textbox"
        aria-multiline="true"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={emit}
        onPaste={handlePaste}
        className="min-h-[6rem] w-full rounded-md border p-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground [&_img]:max-w-full [&_img]:max-h-96 [&_img]:rounded-md [&_img]:border [&_img]:my-1"
      />
      {uploading && <p className="text-xs text-muted-foreground mt-1">Enviando imagem…</p>}
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  )
}
