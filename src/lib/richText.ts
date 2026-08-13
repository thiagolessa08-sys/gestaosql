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
