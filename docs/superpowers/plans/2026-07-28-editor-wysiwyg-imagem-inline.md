# Editor WYSIWYG com imagem inline — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o editor de markdown com abas (Escrever/Visualizar) por um editor visual de superfície única onde o texto é digitado normalmente e a imagem colada aparece inline (como no Word), na descrição e nos comentários do card.

**Architecture:** Um `contenteditable` **não-controlado** (`RichTextEditor`): inicializa a partir do `value` (markdown), o DOM é a fonte da verdade durante a edição, e a cada mudança serializa DOM→markdown e emite `onChange`. O núcleo (markdown↔DOM) fica em funções puras isoladas. Sem dependência nova; o armazenamento continua markdown (nada migra no banco).

**Tech Stack:** Next.js 16.2, React 19.2, TypeScript, `contenteditable` + Range API, vitest + @testing-library/react (ambiente jsdom por arquivo de teste).

## Global Constraints

- Textos de UI/erro em **pt-BR** com acentuação correta.
- Armazenamento continua **markdown**; sem migração de dados; exibição read-only do comentário continua no `MarkdownRenderer` (inalterado).
- Escopo mínimo: **texto + imagem inline apenas**. Sem barra de formatação (negrito/itálico/listas/títulos/links/código/tabelas).
- Sem dependência nova (abordagem contenteditable).
- Reuso do upload existente: `uploadCardImage(file, cardId)` de `src/lib/uploadCardImage.ts` (não reimplementar).
- Segurança: construir o DOM a partir do markdown **via API do DOM** (createElement/createTextNode/setAttribute), nunca via `innerHTML` com string interpolada — evita injeção a partir de valores armazenados.
- Ambiente de teste padrão do vitest é `node`; testes de componente/DOM usam o docblock `// @vitest-environment jsdom` no topo do arquivo.
- Escopo: apenas descrição e comentários do card. `CardForm` (criação) fica fora.

---

## File Structure

- **Create** `src/lib/richText.ts` — funções puras: `buildEditorDom(md, doc)` (markdown → DocumentFragment de texto/img/br) e `serialize(root)` (DOM → markdown).
- **Create** `src/components/collaboration/RichTextEditor.tsx` — o editor visual não-controlado (superfície única, colar imagem).
- **Modify** `src/components/collaboration/CommentList.tsx` — trocar os dois `MarkdownEditor` por `RichTextEditor` com `cardId`.
- **Modify** `src/components/cards/CardDetailModal.tsx` — trocar a descrição de `MarkdownEditor` para `RichTextEditor` com `cardId={card.id}`.
- **Delete** `src/components/collaboration/MarkdownEditor.tsx` e `tests/unit/components/MarkdownEditor.test.tsx` — sem consumidores após a troca.
- **Create** `tests/unit/lib/richText.test.ts`
- **Create** `tests/unit/components/RichTextEditor.test.tsx`
- **Unchanged**: `src/components/collaboration/MarkdownRenderer.tsx` (exibição read-only), `src/lib/uploadCardImage.ts`, rotas de anexo/permissão.

**Modelo de conteúdo (contrato entre as funções e o componente):** o editor é uma superfície inline única. O conteúdo do `contenteditable` é composto só de: nós de **texto**, elementos **`<img>`** (com `src` e `alt`), e **`<br>`** (quebra de linha). Navegadores podem embrulhar linhas em `<div>`/`<p>` ao teclar Enter — o serializer trata esses como quebra de linha. Markdown suportado: texto puro, `![alt](src)` para imagem, `\n` para quebra de linha.

---

## Task 1: Núcleo de serialização markdown ↔ DOM

**Files:**
- Create: `src/lib/richText.ts`
- Test: `tests/unit/lib/richText.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `buildEditorDom(md: string, doc: Document): DocumentFragment` — constrói nós de texto / `<img>` / `<br>` a partir do markdown, via API do DOM.
  - `serialize(root: Node): string` — percorre os filhos de `root` e devolve markdown (texto → texto; `<img>` → `![alt](src)`; `<br>` → `\n`; `<div>`/`<p>` → quebra de linha antes do conteúdo).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lib/richText.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect } from "vitest"
import { buildEditorDom, serialize } from "@/lib/richText"

function container(md: string): HTMLElement {
  const div = document.createElement("div")
  div.appendChild(buildEditorDom(md, document))
  return div
}

describe("richText", () => {
  it("buildEditorDom cria <img> a partir de markdown de imagem", () => {
    const div = container("![foto.png](/api/attachments/a1)")
    const img = div.querySelector("img")
    expect(img).not.toBeNull()
    expect(img?.getAttribute("src")).toBe("/api/attachments/a1")
    expect(img?.getAttribute("alt")).toBe("foto.png")
  })

  it("buildEditorDom cria texto literal, sem interpretar HTML", () => {
    const div = container("<b>oi</b> & <i>tchau</i>")
    expect(div.querySelector("b")).toBeNull()
    expect(div.textContent).toBe("<b>oi</b> & <i>tchau</i>")
  })

  it("buildEditorDom converte quebras de linha em <br>", () => {
    const div = container("linha1\nlinha2")
    expect(div.querySelectorAll("br").length).toBe(1)
  })

  it("serialize devolve markdown de texto + imagem", () => {
    const div = document.createElement("div")
    div.appendChild(document.createTextNode("antes "))
    const img = document.createElement("img")
    img.setAttribute("src", "/api/attachments/a1")
    img.setAttribute("alt", "foto.png")
    div.appendChild(img)
    div.appendChild(document.createTextNode(" depois"))
    expect(serialize(div)).toBe("antes ![foto.png](/api/attachments/a1) depois")
  })

  it("serialize trata <br> e <div> como quebra de linha", () => {
    const div = document.createElement("div")
    div.appendChild(document.createTextNode("l1"))
    div.appendChild(document.createElement("br"))
    div.appendChild(document.createTextNode("l2"))
    const block = document.createElement("div")
    block.appendChild(document.createTextNode("l3"))
    div.appendChild(block)
    expect(serialize(div)).toBe("l1\nl2\nl3")
  })

  it("round-trip preserva texto e imagem", () => {
    const md = "veja ![p.png](/api/attachments/x) aqui"
    const div = container(md)
    expect(serialize(div)).toBe(md)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/lib/richText.test.ts`
Expected: FAIL (módulo `@/lib/richText` não existe).

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/richText.ts`:

```ts
// Núcleo de serialização entre markdown (armazenamento) e o DOM do editor
// visual. Escopo restrito: texto, imagem inline (![alt](src)) e quebra de linha.

const IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g

/**
 * Constrói um DocumentFragment com nós de texto, <img> e <br> a partir do
 * markdown. Usa a API do DOM (sem innerHTML) para não injetar HTML a partir
 * de valores armazenados.
 */
export function buildEditorDom(md: string, doc: Document): DocumentFragment {
  const frag = doc.createDocumentFragment()

  const appendTextWithBreaks = (text: string) => {
    const parts = text.split("\n")
    parts.forEach((part, i) => {
      if (i > 0) frag.appendChild(doc.createElement("br"))
      if (part) frag.appendChild(doc.createTextNode(part))
    })
  }

  let lastIndex = 0
  md.replace(IMAGE_RE, (match, alt: string, src: string, offset: number) => {
    appendTextWithBreaks(md.slice(lastIndex, offset))
    const img = doc.createElement("img")
    img.setAttribute("src", src)
    img.setAttribute("alt", alt)
    frag.appendChild(img)
    lastIndex = offset + match.length
    return match
  })
  appendTextWithBreaks(md.slice(lastIndex))

  return frag
}

/**
 * Percorre os filhos de `root` e devolve markdown.
 * - nó de texto → o próprio texto
 * - <img> → ![alt](src)
 * - <br> → \n
 * - <div>/<p> (linhas criadas pelo Enter) → \n antes do conteúdo
 * - outros elementos → apenas o conteúdo recursivo
 */
export function serialize(root: Node): string {
  let out = ""

  const walk = (node: Node, isBlockBoundary: boolean) => {
    if (isBlockBoundary && out.length > 0 && !out.endsWith("\n")) out += "\n"

    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? ""
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return

    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()

    if (tag === "br") {
      out += "\n"
      return
    }
    if (tag === "img") {
      const alt = el.getAttribute("alt") ?? ""
      const src = el.getAttribute("src") ?? ""
      out += `![${alt}](${src})`
      return
    }

    const isBlock = tag === "div" || tag === "p"
    node.childNodes.forEach((child, i) => walk(child, isBlock && i === 0))
  }

  root.childNodes.forEach((child) => walk(child, false))
  return out
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/lib/richText.test.ts`
Expected: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/richText.ts tests/unit/lib/richText.test.ts
git commit -m "feat: núcleo de serialização markdown<->DOM do editor visual"
```

---

## Task 2: Componente `RichTextEditor` (superfície única, sem imagem ainda)

**Files:**
- Create: `src/components/collaboration/RichTextEditor.tsx`
- Test: `tests/unit/components/RichTextEditor.test.tsx`

**Interfaces:**
- Consumes: `buildEditorDom`, `serialize` (Task 1).
- Produces: componente `RichTextEditor` com props
  `{ value: string; onChange: (value: string) => void; cardId?: string; placeholder?: string }`.
  Superfície `contenteditable` não-controlada: inicializa do `value`, emite markdown por `onChange` no input, re-renderiza o DOM quando `value` muda externamente (ex.: reset para ""), e cola texto como texto puro. (Colar imagem entra na Task 3.)

- [ ] **Step 1: Write the failing test**

Create `tests/unit/components/RichTextEditor.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest"
import { useState } from "react"
import { render, screen, fireEvent } from "@testing-library/react"
import { RichTextEditor } from "@/components/collaboration/RichTextEditor"

function Harness({ initial = "" }: { initial?: string }) {
  const [v, setV] = useState(initial)
  return (
    <div>
      <RichTextEditor value={v} onChange={setV} />
      <span data-testid="md">{v}</span>
    </div>
  )
}

describe("RichTextEditor", () => {
  it("renderiza a imagem inline a partir do markdown inicial (não a URL)", () => {
    render(<Harness initial={"![foto](/api/attachments/a1)"} />)
    const editor = screen.getByRole("textbox")
    const img = editor.querySelector("img")
    expect(img?.getAttribute("src")).toBe("/api/attachments/a1")
    expect(editor.textContent).not.toContain("/api/attachments/a1")
  })

  it("emite markdown por onChange ao editar (evento input)", () => {
    render(<Harness />)
    const editor = screen.getByRole("textbox")
    editor.appendChild(document.createTextNode("olá mundo"))
    fireEvent.input(editor)
    expect(screen.getByTestId("md").textContent).toBe("olá mundo")
  })

  it("mostra o placeholder quando vazio", () => {
    render(<RichTextEditor value="" onChange={() => {}} placeholder="Escreva..." />)
    const editor = screen.getByRole("textbox")
    expect(editor.getAttribute("data-placeholder")).toBe("Escreva...")
  })

  it("cola texto como texto puro (sem HTML)", () => {
    const onChange = vi.fn()
    render(<RichTextEditor value="" onChange={onChange} />)
    const editor = screen.getByRole("textbox")
    fireEvent.paste(editor, {
      clipboardData: { files: [], getData: (t: string) => (t === "text/plain" ? "abc" : "") },
    })
    // O handler insere texto puro e emite markdown "abc"
    expect(onChange).toHaveBeenCalledWith("abc")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/components/RichTextEditor.test.tsx`
Expected: FAIL (componente não existe).

- [ ] **Step 3: Write minimal implementation**

Create `src/components/collaboration/RichTextEditor.tsx`:

```tsx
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/components/RichTextEditor.test.tsx`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/RichTextEditor.tsx tests/unit/components/RichTextEditor.test.tsx
git commit -m "feat: RichTextEditor contenteditable (texto, sem formatação)"
```

---

## Task 3: Colar imagem no `RichTextEditor`

**Files:**
- Modify: `src/components/collaboration/RichTextEditor.tsx`
- Test: `tests/unit/components/RichTextEditor.test.tsx`

**Interfaces:**
- Consumes: `uploadCardImage(file, cardId)` de `src/lib/uploadCardImage.ts` → `{ url, filename }`.
- Produces: ao colar imagem com `cardId` presente, sobe o arquivo e insere um `<img>` inline; emite markdown com `![filename](url)`. Estados `uploading` (indicador "Enviando imagem…") e `error` (mensagem abaixo do editor). Sem `cardId`, colar imagem é ignorado.

- [ ] **Step 1: Write the failing test**

Adicionar ao `tests/unit/components/RichTextEditor.test.tsx` (no topo, o mock; e um novo bloco de testes):

```tsx
vi.mock("@/lib/uploadCardImage", () => ({ uploadCardImage: vi.fn() }))
```

```tsx
import { waitFor } from "@testing-library/react"
import { uploadCardImage } from "@/lib/uploadCardImage"

describe("RichTextEditor — colar imagem", () => {
  it("sobe a imagem colada e insere a imagem inline (markdown com url)", async () => {
    vi.mocked(uploadCardImage).mockResolvedValue({ url: "/api/attachments/a1", filename: "foto.png" })
    const onChange = vi.fn()
    render(<RichTextEditor value="" onChange={onChange} cardId="card-1" />)
    const editor = screen.getByRole("textbox")
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    fireEvent.paste(editor, { clipboardData: { files: [file], getData: () => "" } })

    await waitFor(() => expect(uploadCardImage).toHaveBeenCalledWith(file, "card-1"))
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("![foto.png](/api/attachments/a1)"))
    )
  })

  it("mostra erro quando o upload falha e não insere imagem", async () => {
    vi.mocked(uploadCardImage).mockRejectedValue(new Error("Sem permissão"))
    render(<RichTextEditor value="" onChange={() => {}} cardId="card-1" />)
    const editor = screen.getByRole("textbox")
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    fireEvent.paste(editor, { clipboardData: { files: [file], getData: () => "" } })

    await waitFor(() => expect(screen.getByText("Sem permissão")).toBeTruthy())
    expect(editor.querySelector("img")).toBeNull()
  })

  it("sem cardId, colar imagem não chama upload", () => {
    render(<RichTextEditor value="" onChange={() => {}} />)
    const editor = screen.getByRole("textbox")
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    fireEvent.paste(editor, { clipboardData: { files: [file], getData: () => "" } })
    expect(uploadCardImage).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/components/RichTextEditor.test.tsx`
Expected: FAIL (colar imagem ainda não sobe nem insere; `uploading`/`error` inexistentes).

- [ ] **Step 3: Write minimal implementation**

Editar `src/components/collaboration/RichTextEditor.tsx`:

1. Ajustar imports e adicionar estado:

```tsx
import { useEffect, useRef, useState } from "react"
import { buildEditorDom, serialize } from "@/lib/richText"
import { uploadCardImage } from "@/lib/uploadCardImage"
```

Dentro do componente, após `lastEmitted`:

```tsx
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
```

2. Adicionar a inserção de imagem e o upload (após `insertText`):

```tsx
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
```

3. Atualizar `handlePaste` para tratar imagem antes do texto:

```tsx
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
```

4. Ler `cardId` das props (atualizar a desestruturação):

```tsx
export function RichTextEditor({ value, onChange, cardId, placeholder }: Props) {
```

5. Renderizar indicador e erro. Trocar o `return` para envolver o editor:

```tsx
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/components/RichTextEditor.test.tsx`
Expected: PASS (todos os testes do arquivo, incluindo os 3 de imagem).

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/RichTextEditor.tsx tests/unit/components/RichTextEditor.test.tsx
git commit -m "feat: colar imagem inline no RichTextEditor (upload + <img>)"
```

---

## Task 4: Ligar nos comentários e na descrição; remover o MarkdownEditor

**Files:**
- Modify: `src/components/collaboration/CommentList.tsx`
- Modify: `src/components/cards/CardDetailModal.tsx`
- Delete: `src/components/collaboration/MarkdownEditor.tsx`, `tests/unit/components/MarkdownEditor.test.tsx`

**Interfaces:**
- Consumes: `RichTextEditor` (Tasks 2–3).
- Produces: descrição e comentários usando o editor visual de superfície única.

- [ ] **Step 1: Trocar o editor nos comentários**

Em `src/components/collaboration/CommentList.tsx`:

Trocar o import:

```tsx
import { RichTextEditor } from "./RichTextEditor"
```

(remover a linha `import { MarkdownEditor } from "./MarkdownEditor"`).

Uso na edição de comentário:

```tsx
<RichTextEditor
  value={editBody}
  onChange={setEditBody}
  cardId={cardId}
/>
```

Uso no novo comentário:

```tsx
<RichTextEditor
  value={newBody}
  onChange={setNewBody}
  cardId={cardId}
  placeholder="Escreva um comentário..."
/>
```

(`MarkdownRenderer` continua sendo usado para exibir o comentário salvo — não mexer.)

- [ ] **Step 2: Trocar o editor na descrição**

Em `src/components/cards/CardDetailModal.tsx`:

Trocar o import de `MarkdownEditor` por:

```tsx
import { RichTextEditor } from "@/components/collaboration/RichTextEditor"
```

Substituir o bloco atual da descrição (`<MarkdownEditor ... />`) por:

```tsx
<RichTextEditor
  value={description}
  onChange={setDescription}
  cardId={card.id}
  placeholder="Adicione uma descrição..."
/>
```

- [ ] **Step 3: Remover o MarkdownEditor**

```bash
git rm src/components/collaboration/MarkdownEditor.tsx tests/unit/components/MarkdownEditor.test.tsx
```

- [ ] **Step 4: Verificar tipos e suíte**

Run: `npx tsc --noEmit`
Expected: sem erros (nenhuma referência remanescente a `MarkdownEditor`).

Run: `npx vitest run`
Expected: PASS em toda a suíte.

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/CommentList.tsx src/components/cards/CardDetailModal.tsx
git commit -m "feat: usar o editor visual (RichTextEditor) na descrição e comentários"
```

---

## Verificação manual (após todas as tasks)

1. `npm run dev`, abrir um card. A **Descrição** é uma superfície única (sem abas). Digitar texto funciona; colar (Ctrl+V) um print mostra a **imagem inline** ali mesmo (não a URL).
2. Salvar, reabrir o card → a imagem continua aparecendo inline na descrição.
3. Repetir num **comentário** novo e num comentário em edição. Enviar → o comentário salvo exibe a imagem (via `MarkdownRenderer`).
4. Colar imagem grande (> 25MB) → mensagem de erro clara, sem inserir imagem.
5. Comentários antigos (markdown já salvo) continuam exibindo corretamente.

---

## Self-Review (feito pelo autor do plano)

- **Cobertura do spec:** superfície única sem abas (Task 2) ✓; imagem inline ao colar, não URL (Task 3) ✓; armazenamento continua markdown via round-trip (Task 1) ✓; descrição + comentários usam o novo editor e MarkdownEditor é removido (Task 4) ✓; exibição read-only via MarkdownRenderer inalterada ✓; erros de upload/limite reaproveitando uploadCardImage (Task 3) ✓; sem formatação rica, sem CardForm, sem drag-and-drop (fora de escopo) ✓.
- **Placeholders:** nenhum "TBD/TODO"; todo passo tem código concreto.
- **Consistência de tipos:** `buildEditorDom(md, doc)`/`serialize(root)` usados igual na Task 2; props `{ value, onChange, cardId?, placeholder? }` idênticas em RichTextEditor, CommentList e CardDetailModal; `uploadCardImage(file, cardId) → { url, filename }` consistente com a Task 3.
- **Nota de teste (jsdom):** a seleção/Range em jsdom pode não posicionar cursor como no navegador; por isso `insertText`/`insertImage` têm fallback de `appendChild` quando não há seleção dentro do editor, e os testes asseguram o markdown emitido conter a imagem (não a posição exata do cursor). A posição do cursor no navegador real é coberta pela verificação manual.
```
