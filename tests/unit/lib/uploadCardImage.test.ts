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
