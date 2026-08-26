# Membro que cria card vira responsável — Design

Data: 2026-08-26

## Problema

O backlog e o board escopam a visão do membro simples aos cards atribuídos a
ele: `findBacklogCards(project.id, isMemberOnly ? session.user.id : undefined)`
em `src/app/(app)/projetos/[slug]/backlog/page.tsx`, e o equivalente no board.

Como o card nasce sem responsável por padrão, um membro que cria um card não o
vê mais. No board o caso é pior: a criação rápida em `KanbanColumn` envia apenas
o título, sem qualquer campo de responsável, então o card desaparece no instante
em que é criado.

## Regra

Ao criar um card **sem responsável informado**, se quem cria é membro simples do
projeto, o card é atribuído ao criador.

"Membro simples" é o mesmo critério que o projeto já usa para escopar a visão:
papel `MEMBER` no projeto **e** não admin de projetos (`isAdminProjetos`, que
cobre `isSystemAdmin` e o perfil `ADMIN_PROJETO`).

Responsável informado é sempre respeitado — inclusive quando o membro delega a
outra pessoa, caso em que o card sai da visão dele. Isso é coerente com o escopo
que já existe, e preserva a delegação.

## Decisões

| Questão | Decisão |
|---|---|
| Responsável já informado | Respeitado, nunca sobrescrito |
| Quem dispara a regra | Só membro simples; admin de projetos e scrum master não |
| Quem não é membro do projeto | Não dispara (não deveria criar card ali) |
| Camada | Service `createCard` |
| Formulário do backlog | Pré-seleciona o próprio membro |
| Criação rápida no board | Não muda; o servidor resolve |

## Componentes

| Arquivo | Mudança |
|---|---|
| `src/server/services/cards.ts` | `CreateCardInput` ganha `criadorEhMembroSimples?: boolean`; `createCard` atribui o criador quando ele é membro simples e nenhum responsável foi informado |
| `src/server/actions/cards.ts` | `createCardAction` calcula o booleano a partir da sessão e de `getMemberRole`, e o passa ao service |
| `src/components/cards/CardForm.tsx` | Aceita `defaultAssigneeId` e o usa como estado inicial do Select |
| `src/app/(app)/projetos/[slug]/backlog/page.tsx` | Passa `isMemberOnly ? session.user.id : undefined` como `defaultAssigneeId` |

A decisão de "quem é membro simples" fica na action, que já busca sessão e papel
para `requirePermission`. O service recebe o fato pronto e aplica a regra, sem
conhecer sessão nem permissões — o que mantém a camada limpa e o teste trivial.

## Efeito sobre a notificação

Com criador igual a responsável, `notifyCardAssigned` retorna cedo
(`if (assigneeId === actorId) return`, `src/server/services/notifications.ts`).
Ninguém recebe aviso de algo que acabou de fazer, e nenhuma `Notification` é
criada. É o comportamento desejado, e não exige mudança alguma.

## Testes

Vitest, em `src/server/services/__tests__/cards.test.ts` (repositórios mockados):

- membro simples sem responsável informado → card criado com `assigneeId` do criador
- membro simples que informou outra pessoa → responsável informado é respeitado
- criador que não é membro simples e não informou responsável → card fica sem responsável
- membro simples sem responsável → `notifyCardAssigned` não envia notificação
  (auto-atribuição), confirmando que a regra não gera e-mail de si para si

## Fora de escopo

Mudar o escopo de visão do membro; travar o campo Responsável para membro;
aplicar a regra a admin ou scrum master; retroagir a cards já criados sem
responsável.
