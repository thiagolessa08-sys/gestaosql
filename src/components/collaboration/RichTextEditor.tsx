"use client"

import { useEffect, useRef } from "react"
import { buildEditorDom, serialize } from "@/lib/richText"

interface Props {
  value: string
  onChange: (value: string) => void
  cardId?: string
  placeholder?: string
}

export function RichTextEditor({ value, onChange, placeholder }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // Último markdown emitido por este editor — usado para distinguir uma
  // mudança externa de `value` (que deve re-renderizar o DOM) de uma mudança
  // originada da própria digitação (que não deve mexer no cursor).
  const lastEmitted = useRef<string | null>(null)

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

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    // Colar texto sempre como texto puro (remove formatação/HTML).
    // Imagem entra na Task 3.
    const text = e.clipboardData.getData("text/plain")
    e.preventDefault()
    if (text) insertText(text)
  }

  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={emit}
      onPaste={handlePaste}
      className="min-h-[6rem] w-full rounded-md border p-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
    />
  )
}
