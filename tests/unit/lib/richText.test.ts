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
