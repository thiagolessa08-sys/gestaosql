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
