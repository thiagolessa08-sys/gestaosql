# Colar imagem na descrição e comentários — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir colar (Ctrl+V) uma imagem no editor de descrição e de comentário de um card; a imagem sobe como anexo e é inserida como markdown, renderizando inline.

**Architecture:** Toda a lógica de paste-to-upload vive no `MarkdownEditor`. Comentários já o usam; a descrição do card passa a usá-lo também. O upload reaproveita o endpoint existente `POST /api/attachments/upload` (que já cria o `Attachment` e grava em disco) e devolve uma URL `/api/attachments/{id}`. O `MarkdownRenderer` (react-markdown) exibe a imagem inline. Nenhuma mudança de servidor é necessária.

**Tech Stack:** Next.js 16, React 19, TypeScript, react-markdown, vitest + @testing-library/react (ambiente jsdom por arquivo de teste de componente).

## Global Constraints

- Respostas ao usuário e textos de UI em **pt-BR** com acentuação correta.
- Limite de tamanho por arquivo: `MAX_ATTACHMENT_FILE_SIZE` de `src/lib/attachments.ts` (25MB). Não redefinir o valor localmente.
- Sem `rehype-raw` no `MarkdownRenderer` (HTML cru não deve ser renderizado).
- Ambiente de teste padrão do projeto é `node`; testes de componente React usam o docblock `// @vitest-environment jsdom` no topo do arquivo.
- Escopo: **apenas colar (Ctrl+V)**. Sem drag-and-drop, sem `CardForm`.

---

## File Structure

- **Create** `src/lib/uploadCardImage.ts` — helper client que valida tamanho e faz o POST de upload, retornando `{ url, filename }`.
- **Modify** `src/components/collaboration/MarkdownEditor.tsx` — nova prop `cardId?`, handler de paste que sobe a imagem e insere markdown na posição do cursor.
- **Modify** `src/components/collaboration/MarkdownRenderer.tsx` — componente `img` custom (estilo + `loading="lazy"`).
- **Modify** `src/components/collaboration/CommentList.tsx` — passa `cardId` aos dois `MarkdownEditor`.
- **Modify** `src/components/cards/CardDetailModal.tsx` — descrição vira `MarkdownEditor`.
- **Create** `tests/unit/lib/uploadCardImage.test.ts`
- **Create** `tests/unit/components/MarkdownEditor.test.tsx`
- **Create** `tests/unit/components/MarkdownRenderer.test.tsx`

---

## Task 1: Helper `uploadCardImage`

**Files:**
- Create: `src/lib/uploadCardImage.ts`
- Test: `tests/unit/lib/uploadCardImage.test.ts`

**Interfaces:**
- Consumes: `MAX_ATTACHMENT_FILE_SIZE`, `formatBytes` de `src/lib/attachments.ts`; endpoint `POST /api/attachments/upload` que responde `{ id, filename, url }`.
- Produces: `uploadCardImage(file: File, cardId: string): Promise<{ url: string; filename: string }>` e o tipo `UploadedImage`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lib/uploadCardImage.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from "vitest"
import { uploadCardImage } from "@/lib/uploadCardImage"
import { MAX_ATTACHMENT_FILE_SIZE } from "@/lib/attachments"

describe("uploadCardImage", () => {
  afterEach(() => vi.restoreAllMocks())

  it("posts the file + cardId and returns url and filename on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ id: "a1", filename: "foto.png", url: "/api/attachments/a1" }),
        { status: 200 }
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const file = new File([new Uint8Array([1, 2, 3])], "foto.png", { type: "image/png" })
    const result = await uploadCardImage(file, "card-1")

    expect(result).toEqual({ url: "/api/attachments/a1", filename: "foto.png" })
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/attachments/upload",
      expect.objectContaining({ method: "POST" })
    )
    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get("cardId")).toBe("card-1")
    expect(body.get("file")).toBe(file)
  })

  it("rejects oversized files without calling fetch", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const big = new File([new Uint8Array([1])], "big.png", { type: "image/png" })
    Object.defineProperty(big, "size", { value: MAX_ATTACHMENT_FILE_SIZE + 1 })

    await expect(uploadCardImage(big, "card-1")).rejects.toThrow(/limite/i)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("throws a readable error on a non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Sem permissão" }), { status: 403 })
      )
    )
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    await expect(uploadCardImage(file, "card-1")).rejects.toThrow("Sem permissão")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/lib/uploadCardImage.test.ts`
Expected: FAIL (módulo `@/lib/uploadCardImage` não existe).

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/uploadCardImage.ts`:

```ts
import { MAX_ATTACHMENT_FILE_SIZE, formatBytes } from "@/lib/attachments"

export interface UploadedImage {
  url: string
  filename: string
}

export async function uploadCardImage(file: File, cardId: string): Promise<UploadedImage> {
  if (file.size > MAX_ATTACHMENT_FILE_SIZE) {
    throw new Error(
      `"${file.name}" tem ${formatBytes(file.size)}. O limite é ${formatBytes(MAX_ATTACHMENT_FILE_SIZE)} por arquivo.`
    )
  }

  const formData = new FormData()
  formData.set("file", file)
  formData.set("cardId", cardId)

  let res: Response
  try {
    res = await fetch("/api/attachments/upload", { method: "POST", body: formData })
  } catch {
    throw new Error("Falha na conexão ao enviar a imagem.")
  }

  // Respostas de infraestrutura (ex.: 413 de proxy) podem não ser JSON.
  let json: { id?: string; filename?: string; url?: string; error?: string } = {}
  try {
    json = await res.json()
  } catch {
    throw new Error(
      res.status === 413
        ? "Imagem rejeitada pelo servidor por ser muito grande."
        : `Falha ao enviar a imagem (erro ${res.status}).`
    )
  }

  if (!res.ok || !json.url) {
    throw new Error(json.error ?? `Falha ao enviar a imagem (erro ${res.status}).`)
  }

  return { url: json.url, filename: json.filename ?? file.name }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/lib/uploadCardImage.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/uploadCardImage.ts tests/unit/lib/uploadCardImage.test.ts
git commit -m "feat: helper uploadCardImage para upload de imagem colada"
```

---

## Task 2: Paste-to-upload no `MarkdownEditor`

**Files:**
- Modify: `src/components/collaboration/MarkdownEditor.tsx`
- Test: `tests/unit/components/MarkdownEditor.test.tsx`

**Interfaces:**
- Consumes: `uploadCardImage` (Task 1).
- Produces: `MarkdownEditor` com nova prop opcional `cardId?: string`. Quando presente, colar imagem no textarea sobe o arquivo e insere `![filename](url)` na posição do cursor. Sem `cardId`, comportamento inalterado.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/components/MarkdownEditor.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest"
import { useState } from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"

vi.mock("@/lib/uploadCardImage", () => ({ uploadCardImage: vi.fn() }))
import { uploadCardImage } from "@/lib/uploadCardImage"
import { MarkdownEditor } from "@/components/collaboration/MarkdownEditor"

function Harness({ cardId = "card-1" }: { cardId?: string }) {
  const [v, setV] = useState("")
  return <MarkdownEditor value={v} onChange={setV} cardId={cardId} />
}

function pasteImage(textarea: HTMLElement, file: File) {
  fireEvent.paste(textarea, {
    clipboardData: { files: [file], items: [], getData: () => "" },
  })
}

describe("MarkdownEditor — colar imagem", () => {
  beforeEach(() => vi.mocked(uploadCardImage).mockReset())

  it("sobe a imagem colada e insere o markdown", async () => {
    vi.mocked(uploadCardImage).mockResolvedValue({
      url: "/api/attachments/a1",
      filename: "foto.png",
    })
    render(<Harness />)
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    pasteImage(textarea, file)

    await waitFor(() =>
      expect(textarea.value).toContain("![foto.png](/api/attachments/a1)")
    )
    expect(textarea.value).not.toContain("enviando")
  })

  it("remove o placeholder e mostra erro quando o upload falha", async () => {
    vi.mocked(uploadCardImage).mockRejectedValue(new Error("Sem permissão"))
    render(<Harness />)
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    pasteImage(textarea, file)

    await waitFor(() => expect(screen.getByText("Sem permissão")).toBeTruthy())
    expect(textarea.value).not.toContain("enviando")
    expect(textarea.value).toBe("")
  })

  it("ignora paste sem arquivo de imagem", () => {
    render(<Harness />)
    const textarea = screen.getByRole("textbox")
    fireEvent.paste(textarea, {
      clipboardData: { files: [], items: [], getData: () => "olá" },
    })
    expect(uploadCardImage).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/components/MarkdownEditor.test.tsx`
Expected: FAIL (o `MarkdownEditor` ainda não trata paste nem aceita `cardId`).

- [ ] **Step 3: Write minimal implementation**

Replace o conteúdo de `src/components/collaboration/MarkdownEditor.tsx` por:

```tsx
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/components/MarkdownEditor.test.tsx`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/MarkdownEditor.tsx tests/unit/components/MarkdownEditor.test.tsx
git commit -m "feat: colar imagem no MarkdownEditor sobe anexo e insere markdown"
```

---

## Task 3: Renderização inline da imagem no `MarkdownRenderer`

**Files:**
- Modify: `src/components/collaboration/MarkdownRenderer.tsx`
- Test: `tests/unit/components/MarkdownRenderer.test.tsx`

**Interfaces:**
- Consumes: nada novo.
- Produces: `MarkdownRenderer` que renderiza `![alt](src)` como `<img>` com `src`/`alt` corretos, `loading="lazy"` e classe `max-w-full max-h-96 rounded-md border`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/components/MarkdownRenderer.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect } from "vitest"
import { render } from "@testing-library/react"
import { MarkdownRenderer } from "@/components/collaboration/MarkdownRenderer"

describe("MarkdownRenderer", () => {
  it("renderiza imagem markdown como <img> com src e alt", () => {
    const { container } = render(
      <MarkdownRenderer content={"![foto](/api/attachments/a1)"} />
    )
    const img = container.querySelector("img")
    expect(img).not.toBeNull()
    expect(img?.getAttribute("src")).toBe("/api/attachments/a1")
    expect(img?.getAttribute("alt")).toBe("foto")
    expect(img?.getAttribute("loading")).toBe("lazy")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/components/MarkdownRenderer.test.tsx`
Expected: FAIL (o `loading="lazy"` ainda não é aplicado; a asserção de `loading` falha — ou o teste falha por ausência do atributo).

- [ ] **Step 3: Write minimal implementation**

Replace o conteúdo de `src/components/collaboration/MarkdownRenderer.tsx` por:

```tsx
"use client"

import ReactMarkdown from "react-markdown"

interface Props {
  content: string
}

export function MarkdownRenderer({ content }: Props) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none">
      <ReactMarkdown
        components={{
          img: ({ node, ...props }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...props}
              alt={props.alt ?? ""}
              loading="lazy"
              className="max-w-full max-h-96 rounded-md border"
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/components/MarkdownRenderer.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/MarkdownRenderer.tsx tests/unit/components/MarkdownRenderer.test.tsx
git commit -m "feat: renderizar imagem markdown inline no MarkdownRenderer"
```

---

## Task 4: Ligar `cardId` nos comentários e converter a descrição

**Files:**
- Modify: `src/components/collaboration/CommentList.tsx`
- Modify: `src/components/cards/CardDetailModal.tsx`

**Interfaces:**
- Consumes: `MarkdownEditor` com prop `cardId` (Task 2).
- Produces: descrição e comentários com colar-imagem habilitado no modal do card.

- [ ] **Step 1: Passar `cardId` aos editores de comentário**

Em `src/components/collaboration/CommentList.tsx`, os dois usos de `MarkdownEditor` recebem `cardId`.

Edição (dentro do bloco `editingId === comment.id`):

```tsx
<MarkdownEditor
  value={editBody}
  onChange={setEditBody}
  cardId={cardId}
  rows={3}
/>
```

Novo comentário (perto do fim do componente):

```tsx
<MarkdownEditor
  value={newBody}
  onChange={setNewBody}
  cardId={cardId}
  placeholder="Escreva um comentário..."
  rows={3}
/>
```

- [ ] **Step 2: Converter a descrição do card para `MarkdownEditor`**

Em `src/components/cards/CardDetailModal.tsx`:

Adicionar o import (junto aos demais imports de `@/components/collaboration/...`):

```tsx
import { MarkdownEditor } from "@/components/collaboration/MarkdownEditor"
```

Substituir o bloco atual da descrição:

```tsx
<Textarea
  value={description}
  onChange={(e) => setDescription(e.target.value)}
  rows={4}
  maxLength={5000}
  placeholder="Adicione uma descrição..."
  className="resize-none text-sm"
/>
```

por:

```tsx
<MarkdownEditor
  value={description}
  onChange={setDescription}
  cardId={card.id}
  rows={4}
  placeholder="Adicione uma descrição..."
/>
```

Remover o import de `Textarea` em `CardDetailModal.tsx` **se ele não for mais usado** no arquivo (a descrição era o único uso; conferir com uma busca por `Textarea` no arquivo antes de remover, para não quebrar o build por import não utilizado).

- [ ] **Step 3: Verificar tipos e lint**

Run: `npx tsc --noEmit`
Expected: sem erros (nenhum import não utilizado, props compatíveis).

- [ ] **Step 4: Rodar toda a suíte de testes**

Run: `npx vitest run`
Expected: PASS em toda a suíte (incluindo os testes das Tasks 1–3).

- [ ] **Step 5: Commit**

```bash
git add src/components/collaboration/CommentList.tsx src/components/cards/CardDetailModal.tsx
git commit -m "feat: habilitar colar imagem na descrição e comentários do card"
```

---

## Verificação manual (após todas as tasks)

1. `npm run dev`, abrir um card, na **Descrição** colar um print (Ctrl+V) → aparece "Enviando imagem…", depois o markdown `![...]()`; aba **Visualizar** mostra a imagem; a imagem aparece também em **Anexos**.
2. Repetir num **comentário** novo e num comentário em edição.
3. Colar um arquivo muito grande (> 25MB) → mensagem de erro clara, sem inserir markdown.
4. Salvar o card / enviar o comentário e reabrir → a imagem continua renderizada.

---

## Self-Review (feito pelo autor do plano)

- **Cobertura do spec:** helper de upload (Task 1) ✓; paste-to-upload no MarkdownEditor com placeholder/cursor/erros (Task 2) ✓; renderização inline sem rehype-raw (Task 3) ✓; descrição vira MarkdownEditor + comentários com cardId (Task 4) ✓; reuso de anexos (endpoint existente, sem mudança de servidor) ✓; escopo só-colar ✓.
- **Placeholders:** nenhum "TBD/TODO"; todo passo tem código concreto.
- **Consistência de tipos:** `uploadCardImage(file, cardId) → { url, filename }` usado igual na Task 2; prop `cardId?: string` idêntica em MarkdownEditor, CommentList e CardDetailModal.
