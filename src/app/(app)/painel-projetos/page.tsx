import { redirect } from "next/navigation"
import { getRequiredSession } from "@/server/auth/helpers"
import { podeVerPainelGerencial, isAdminProjetos, areaPadrao } from "@/lib/acesso"
import { getProjetosDashboard } from "@/server/services/projetosDashboard"
import { GerencialView } from "@/components/projetos/dashboard/GerencialView"

export default async function PainelProjetosGerencialPage() {
  const session = await getRequiredSession()
  if (!podeVerPainelGerencial(session.user)) {
    redirect(areaPadrao(session.user))
  }

  const scopeUserId = isAdminProjetos(session.user) ? undefined : session.user.id
  const data = await getProjetosDashboard(scopeUserId)

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Painel Projetos Gerencial</h1>
      <GerencialView data={data} />
    </div>
  )
}
