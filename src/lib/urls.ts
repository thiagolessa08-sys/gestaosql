/**
 * URL onde o card é visualizado: o board da sprint quando ele está numa
 * sprint, o backlog do projeto quando não está.
 *
 * SERVER-ONLY: depende de `process.env.NEXTAUTH_URL`, que não é `NEXT_PUBLIC_`
 * e portanto é `undefined` no cliente. Importada por um client component, a
 * função cai silenciosamente no fallback `http://localhost:3000` e devolve um
 * link quebrado em produção. Use apenas em código de servidor (services,
 * server actions, route handlers, e-mails).
 */
export function buildCardUrl(projectSlug: string, sprintId: string | null): string {
  const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000"
  if (sprintId) {
    return `${base}/projetos/${projectSlug}/sprints/${sprintId}/board`
  }
  return `${base}/projetos/${projectSlug}/backlog`
}
