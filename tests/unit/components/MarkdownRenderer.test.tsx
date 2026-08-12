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
