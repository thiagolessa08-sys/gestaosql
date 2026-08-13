// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest"
import { useState } from "react"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { RichTextEditor } from "@/components/collaboration/RichTextEditor"
import { uploadCardImage } from "@/lib/uploadCardImage"

vi.mock("@/lib/uploadCardImage", () => ({ uploadCardImage: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
})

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
