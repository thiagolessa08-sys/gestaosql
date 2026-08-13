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
