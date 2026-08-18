import { describe, it, expect } from "vitest"
import type { UserAcesso } from "@/lib/acesso"
import { podeVerPainelGerencial, podeVerPainelProjetos } from "@/lib/acesso"

const u = (isSystemAdmin: boolean, perfil: string): UserAcesso =>
  ({ isSystemAdmin, perfil: perfil as UserAcesso["perfil"] })

describe("podeVerPainelGerencial", () => {
  it("permite system admin", () => expect(podeVerPainelGerencial(u(true, "MEMBRO_COMERCIAL"))).toBe(true))
  it("permite ADMIN_PROJETO", () => expect(podeVerPainelGerencial(u(false, "ADMIN_PROJETO"))).toBe(true))
  it("permite MEMBRO_PROJETO", () => expect(podeVerPainelGerencial(u(false, "MEMBRO_PROJETO"))).toBe(true))
  it("nega MEMBRO_COMERCIAL", () => expect(podeVerPainelGerencial(u(false, "MEMBRO_COMERCIAL"))).toBe(false))
})

describe("podeVerPainelProjetos (TV) segue admin-only", () => {
  it("nega MEMBRO_PROJETO", () => expect(podeVerPainelProjetos(u(false, "MEMBRO_PROJETO"))).toBe(false))
  it("permite ADMIN_PROJETO", () => expect(podeVerPainelProjetos(u(false, "ADMIN_PROJETO"))).toBe(true))
})
