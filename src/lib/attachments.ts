// Limites de anexos — compartilhados entre cliente (validação antecipada)
// e servidor (validação autoritativa em src/server/services/attachments.ts).
// Sem dependências de servidor para poder ser importado em componentes "use client".

export const MAX_ATTACHMENT_FILE_SIZE = 25 * 1024 * 1024 // 25MB por arquivo
export const MAX_ATTACHMENT_CARD_TOTAL = 100 * 1024 * 1024 // 100MB no total por card

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return (bytes / 1024 / 1024).toFixed(1).replace(".", ",") + " MB"
  }
  return Math.round(bytes / 1024) + " KB"
}
