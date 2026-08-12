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
  beforeEach(() => {
    vi.mocked(uploadCardImage).mockReset()
  })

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
    vi.mocked(uploadCardImage).mockImplementation(() => {
      const err = new Error("Sem permissão")
      return Promise.reject(err).catch(() => {
        // Rethrow para que o catch da função de upload capture
        return Promise.reject(err)
      })
    })
    render(<Harness />)
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement
    const file = new File([new Uint8Array([1])], "foto.png", { type: "image/png" })
    pasteImage(textarea, file)

    // Esperar que o erro seja renderizado
    const errorMsg = await waitFor(() => screen.getByText("Sem permissão"))
    expect(errorMsg).toBeTruthy()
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
