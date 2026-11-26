import type { Session } from "next-auth"
import { findOportunidadeById } from "@/server/repositories/oportunidades"
import { podeAcessarOportunidade } from "@/lib/acesso"

/**
 * Resolve a oportunidade e aplica a regra de acesso do usuário logado.
 * Devolve `null` quando ela não existe e `"forbidden"` quando existe mas o
 * usuário não a alcança — para as rotas responderem 404 ou 403.
 */
export async function carregarOportunidadeAcessivel(
  user: Session["user"],
  oportunidadeId: string
) {
  const op = await findOportunidadeById(oportunidadeId)
  if (!op) return null
  if (!podeAcessarOportunidade(user, op)) return "forbidden" as const
  return op
}
