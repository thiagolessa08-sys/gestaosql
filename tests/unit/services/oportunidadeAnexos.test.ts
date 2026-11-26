import { describe, it, expect, vi, beforeEach } from "vitest"

const fsMock = vi.hoisted(() => ({
  mkdir: vi.fn(),
  writeFile: vi.fn(),
  unlink: vi.fn(),
  readFile: vi.fn(),
}))

vi.mock("fs/promises", () => ({ default: fsMock, ...fsMock }))
vi.mock("@/server/repositories/oportunidadeAnexos", () => ({
  createAnexo: vi.fn(),
  findAnexoById: vi.fn(),
  findAnexosAtivosByOportunidade: vi.fn(),
  softDeleteAnexo: vi.fn(),
  sumAnexoSizeByOportunidade: vi.fn(),
}))
vi.mock("@/server/db", () => ({ db: {} }))

import {
  saveAnexoComercial,
  removeAnexoComercial,
  removeArquivosDaOportunidade,
} from "@/server/services/oportunidadeAnexos"
import {
  createAnexo,
  findAnexoById,
  findAnexosAtivosByOportunidade,
  softDeleteAnexo,
  sumAnexoSizeByOportunidade,
} from "@/server/repositories/oportunidadeAnexos"
import { MAX_ATTACHMENT_FILE_SIZE, MAX_ATTACHMENT_CARD_TOTAL } from "@/lib/attachments"

function entrada(buffer = Buffer.from("conteudo")) {
  return {
    oportunidadeId: "op-1",
    tipo: "PROPOSTA" as const,
    uploadedById: "user-1",
    filename: "Proposta: ACME*2026.pdf",
    mimeType: "application/pdf",
    buffer,
  }
}

describe("saveAnexoComercial", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(sumAnexoSizeByOportunidade).mockResolvedValue(0)
    vi.mocked(createAnexo).mockImplementation(async (data) => ({ id: "anexo-1", ...data }) as never)
  })

  it("grava o arquivo em pasta própria da oportunidade e registra com o tipo", async () => {
    await saveAnexoComercial(entrada())

    const caminho = vi.mocked(fsMock.writeFile).mock.calls[0][0] as string
    expect(caminho.replace(/\\/g, "/")).toMatch(/\/comercial\/op-1\/[0-9a-f-]{36}-Proposta_ ACME_2026\.pdf$/)

    expect(createAnexo).toHaveBeenCalledWith(
      expect.objectContaining({
        oportunidadeId: "op-1",
        tipo: "PROPOSTA",
        filename: "Proposta: ACME*2026.pdf",
        sizeBytes: 8,
      })
    )
  })

  it("rejeita arquivo vazio sem tocar o disco", async () => {
    await expect(saveAnexoComercial(entrada(Buffer.alloc(0)))).rejects.toThrow("Arquivo vazio")
    expect(fsMock.writeFile).not.toHaveBeenCalled()
  })

  it("rejeita arquivo acima do limite por arquivo", async () => {
    const grande = Buffer.alloc(MAX_ATTACHMENT_FILE_SIZE + 1)
    await expect(saveAnexoComercial(entrada(grande))).rejects.toThrow("muito grande")
    expect(fsMock.writeFile).not.toHaveBeenCalled()
  })

  it("rejeita quando o total da oportunidade estouraria o limite", async () => {
    vi.mocked(sumAnexoSizeByOportunidade).mockResolvedValue(MAX_ATTACHMENT_CARD_TOTAL - 4)
    await expect(saveAnexoComercial(entrada())).rejects.toThrow("Limite de")
    expect(fsMock.writeFile).not.toHaveBeenCalled()
  })
})

describe("removeAnexoComercial", () => {
  beforeEach(() => vi.clearAllMocks())

  it("apaga do disco e faz soft delete", async () => {
    vi.mocked(findAnexoById).mockResolvedValue({ id: "a1", storagePath: "/x/a1.pdf" } as never)
    await removeAnexoComercial("a1")
    expect(fsMock.unlink).toHaveBeenCalledWith("/x/a1.pdf")
    expect(softDeleteAnexo).toHaveBeenCalledWith("a1")
  })

  it("faz soft delete mesmo se o arquivo já sumiu do disco", async () => {
    vi.mocked(findAnexoById).mockResolvedValue({ id: "a1", storagePath: "/x/a1.pdf" } as never)
    vi.mocked(fsMock.unlink).mockRejectedValueOnce(new Error("ENOENT"))
    await removeAnexoComercial("a1")
    expect(softDeleteAnexo).toHaveBeenCalledWith("a1")
  })
})

describe("removeArquivosDaOportunidade", () => {
  it("apaga cada arquivo ativo e ignora falhas de disco", async () => {
    vi.clearAllMocks()
    vi.mocked(findAnexosAtivosByOportunidade).mockResolvedValue([
      { storagePath: "/x/1.pdf" },
      { storagePath: "/x/2.pdf" },
    ] as never)
    vi.mocked(fsMock.unlink).mockRejectedValueOnce(new Error("ENOENT"))

    await expect(removeArquivosDaOportunidade("op-1")).resolves.toBeUndefined()
    expect(fsMock.unlink).toHaveBeenCalledTimes(2)
  })
})
