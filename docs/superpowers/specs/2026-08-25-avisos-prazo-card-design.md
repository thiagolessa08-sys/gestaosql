# Avisos de prazo de card por e-mail — Design

Data: 2026-08-25

## Problema

A plataforma já envia e-mail em atribuição de card, comentário, menção, sprint e
entrada em projeto, mas não avisa nada sobre prazo. Quem tem card vencendo ou
atrasado só descobre olhando o quadro. Além disso, a notificação de atribuição
tem um furo: `createCard` aceita `assigneeId` e não avisa o responsável — só
`updateCard` chama `notifyCardAssigned`.

## Objetivo

1. Corrigir a atribuição na criação do card.
2. Enviar um e-mail diário para cada responsável com seus cards que vencem
   amanhã e os que estão atrasados.

## Escopo

Somente cards de projeto (`Card.dueDate`), avisando o responsável
(`Card.assigneeId`).

Fora de escopo, deliberadamente: oportunidades comerciais
(`Oportunidade.prazoFechamento`), aviso de fim de sprint, antecedência
configurável em N dias, resumo semanal, tela de "meus atrasados".

## Decisões

| Questão | Decisão |
|---|---|
| Frequência do aviso de atraso | Diária, enquanto o card seguir atrasado |
| Granularidade | Um e-mail por pessoa por dia, com a lista de cards |
| Tipos de notificação | Dois: `CARD_DUE_SOON` e `CARD_OVERDUE`, com toggle independente |
| Sininho in-app | Uma `Notification` por card, clicável |
| Agendamento | Rota HTTP protegida + serviço cron do Railway |
| Horário | 08:00 de Brasília (`0 11 * * *` em UTC) |
| Idempotência | Derivada da tabela `Notification`, sem tabela nova |
| `dueDate == hoje` | Não gera aviso — não é "1 dia do fim" nem atraso |
| Cards excluídos | `status = DONE`, `archivedAt != null`, projeto arquivado |
| Cards incluídos | `VALIDATION` e cards de backlog (sem sprint) entram |

### Por que a idempotência vem de `Notification`

Com cobrança diária, o job precisa saber se já avisou a pessoa hoje; sem isso,
um retry do Railway, um redeploy ou um disparo manual da rota geram e-mail
duplicado. `Notification` já é o registro canônico de "o usuário foi avisado
disto", então a checagem é uma consulta por card + tipo + data, sem estrutura
nova. Uma tabela dedicada com constraint única protegeria contra concorrência
que não existe aqui — o cron é único e sequencial.

A `Notification` é criada mesmo quando a preferência de e-mail está desligada
(como fazem os outros `notify*` do projeto). Isso mantém o dedupe correto para
quem só quer o sininho.

## Modelo de dados

Uma migration:

- `NotificationType` ganha `CARD_DUE_SOON` e `CARD_OVERDUE`.
- `Notification` ganha `@@index([recipientId, type, entityId, createdAt])`,
  que serve à consulta de dedupe do dia.

`Card.dueDate` (`@db.Date`), `EmailLog` e `UserNotificationPreference` já
existem e não mudam.

## Componentes

| Arquivo | Responsabilidade |
|---|---|
| `src/lib/dates.ts` (novo) | `hojeEmSaoPaulo()`, `amanhaEmSaoPaulo()`, `inicioDoDiaEmSaoPaulo()` — data-only, isolando o fato de o servidor rodar em UTC |
| `src/server/repositories/cards.ts` | `findCardsComPrazoAteAmanha(amanha)` — uma query, trazendo `assignee`, `project` e `sprintId` |
| `src/server/repositories/notifications.ts` | `findAvisosDePrazoDoDia(cardIds, inicioDoDia)` — as notificações de prazo já criadas hoje |
| `src/server/services/due-dates.ts` (novo) | `notificarPrazos({ hoje })` — classifica, deduplica, agrupa e notifica |
| `src/server/email/templates/card-due-digest.tsx` (novo) | Template com duas seções condicionais, no estilo dos existentes |
| `src/app/api/cron/prazos/route.ts` (novo) | `POST`, valida `CRON_SECRET`, chama o service, devolve o resumo |
| `scripts/cron-prazos.sh` (novo) | O `curl` que o serviço cron do Railway executa |
| `src/server/services/cards.ts` | `createCard` passa a chamar `notifyCardAssigned` |
| `src/app/(app)/configuracoes/notificacoes/page.tsx` | Rótulos e descrições dos dois tipos novos |

Cada peça tem uma responsabilidade só: o repositório não sabe o que é "atrasado",
o service não sabe de HTTP, a rota não sabe de card. `services/due-dates.ts` é
arquivo separado porque `services/notifications.ts` já passa de 300 linhas.

## Fluxo

1. Serviço `cron-prazos` no Railway — mesmo repo, Cron Schedule `0 11 * * *`,
   start command `sh scripts/cron-prazos.sh`. O cron do Railway executa um
   comando, não chama uma URL, daí o serviço separado; ele vive segundos por dia.
2. `POST /api/cron/prazos` valida `Authorization: Bearer $CRON_SECRET`.
   Secret errado → `401`. Env `CRON_SECRET` ausente → `503` (falha alto em vez
   de aceitar qualquer requisição).
3. O service resolve `hoje` e `amanhã` em São Paulo e busca cards com
   `dueDate <= amanhã`, `assigneeId != null`, `status != DONE`,
   `archivedAt = null`, `project.archivedAt = null`.
4. Classifica cada card:
   - `dueDate == amanhã` → `CARD_DUE_SOON`
   - `dueDate < hoje` → `CARD_OVERDUE`
   - `dueDate == hoje` → nenhum aviso
5. Descarta os cards que já têm notificação do mesmo tipo criada hoje.
6. Agrupa o restante por responsável. Para cada pessoa: cria uma `Notification`
   por card e consulta as duas preferências de e-mail.
7. Monta **um** e-mail com as seções cujo toggle está ligado, com projeto, prazo
   e link por card. Nenhuma seção ligada, ou nenhum card sobrando → nenhum
   e-mail.
8. Responde `200` com
   `{ cardsAvaliados, dueSoon, overdue, emailsEnviados, falhas }`.

O link de cada card segue o `buildCardUrl` que já existe em
`services/notifications.ts`: board da sprint quando há `sprintId`, backlog do
projeto quando não há.

## Tratamento de erro

Falha em um destinatário não derruba os outros — cada pessoa roda em seu próprio
`try/catch` e entra na contagem de `falhas`. `sendEmail` já grava em `EmailLog`
e não relança, então erro de Resend não aborta o job. `500` apenas se a query
inicial falhar. O corpo do `200` é o log de execução: abrir a resposta no
Railway mostra quantos e-mails saíram.

## Configuração

Env nova: `CRON_SECRET`. `RESEND_API_KEY`, `RESEND_FROM` e `NEXTAUTH_URL` já
estão em uso pelo `sendEmail` e pelo `buildCardUrl`.

## Testes

Vitest, no padrão de `src/server/services/__tests__/notifications.test.ts`
(repositórios e `sendEmail` mockados).

Service (regra de negócio, com os repositórios mockados):

- classificação nos quatro casos: vence amanhã, atrasado, vence hoje, sem prazo
- dedupe: card com notificação do mesmo tipo criada hoje **para o mesmo
  destinatário** não entra; entra de novo se o aviso de hoje foi de outro tipo
  ou foi para outro destinatário (reatribuição no meio do dia)
- agrupamento com duas pessoas, sem vazamento de card entre elas
- um tipo desligado remove só aquela seção do e-mail
- ambos desligados: nenhum e-mail, mas as `Notification` continuam sendo criadas
- falha no envio de uma pessoa não impede as demais

Repositório (contrato da query, com o Prisma mockado):

A exclusão de `DONE`, de card arquivado e de card em projeto arquivado é feita
na cláusula `where` de `findCardsComPrazoAteAmanha`, não no service — então é lá
que ela é verificada. O mesmo vale para "card em `VALIDATION` e card de backlog
entram", que depende de a query **não** filtrar por sprint e de `DONE` ser a
única exclusão por status.

- filtro de prazo, exigência de responsável e as três exclusões acima
- ausência de filtro por sprint (backlog entra) e `status: { not: "DONE" }`
  (`VALIDATION` entra)
- `select` traz responsável, projeto, prazo e sprint, necessários para o e-mail
- `findAvisosDePrazoDoDia` traz `recipientId`, que o dedupe usa

**Limitação conhecida:** os testes de repositório mockam o Prisma e verificam a
query construída. Eles provam que os filtros exigidos estão presentes, não que o
SQL gerado está correto — não há Postgres local nesta máquina (sem Docker) e o
único banco acessível é o de produção. A tradução para SQL fica coberta pelo
primeiro deploy.

Rota:

- `401` sem header e com secret errado
- `503` sem `CRON_SECRET` no ambiente
- `200` com o secret correto

Atribuição na criação:

- `createCard` com `assigneeId` notifica
- `createCard` sem `assigneeId` não notifica
- `createCard` em que o autor se atribui não notifica (regra já existente em
  `notifyCardAssigned`)
