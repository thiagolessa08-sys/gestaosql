/**
 * URL onde o card é visualizado: o board da sprint quando ele está numa
 * sprint, o backlog do projeto quando não está.
 */
export function buildCardUrl(projectSlug: string, sprintId: string | null): string {
  const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000"
  if (sprintId) {
    return `${base}/projetos/${projectSlug}/sprints/${sprintId}/board`
  }
  return `${base}/projetos/${projectSlug}/backlog`
}
