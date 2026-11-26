import { describe, it, expect } from "vitest"
import type { UserAcesso } from "@/lib/acesso"
import { podeVerPainelGerencial, podeVerPainelProjetos, podeAcessarOportunidade } from "@/lib/acesso"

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

describe("podeAcessarOportunidade", () => {
  const op = { createdById: "criador", responsavelId: "resp" }
  const user = (id: string, perfil: string, isSystemAdmin = false) =>
    ({ id, isSystemAdmin, perfil: perfil as UserAcesso["perfil"] })

  it("permite system admin em qualquer oportunidade", () =>
    expect(podeAcessarOportunidade(user("x", "MEMBRO_PROJETO", true), op)).toBe(true))
  it("permite ADMIN_COMERCIAL em qualquer oportunidade", () =>
    expect(podeAcessarOportunidade(user("x", "ADMIN_COMERCIAL"), op)).toBe(true))
  it("permite MEMBRO_COMERCIAL que criou", () =>
    expect(podeAcessarOportunidade(user("criador", "MEMBRO_COMERCIAL"), op)).toBe(true))
  it("permite MEMBRO_COMERCIAL responsável", () =>
    expect(podeAcessarOportunidade(user("resp", "MEMBRO_COMERCIAL"), op)).toBe(true))
  it("nega MEMBRO_COMERCIAL alheio", () =>
    expect(podeAcessarOportunidade(user("outro", "MEMBRO_COMERCIAL"), op)).toBe(false))
  it("nega perfis de projeto mesmo sendo criador", () =>
    expect(podeAcessarOportunidade(user("criador", "ADMIN_PROJETO"), op)).toBe(false))
})
