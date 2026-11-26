# Proposta e contrato anexados ao card comercial — Design

Data: 2026-11-26

## Objetivo

Permitir anexar, em cada oportunidade do Kanban comercial, os dois documentos
que marcam o avanço da venda: a **proposta comercial** e o **contrato**. Hoje
só os cards de sprint têm anexos (`Attachment`, preso a `cardId` e a projeto);
a oportunidade não tem lugar para guardar arquivo nenhum.

## Decisões

| Questão | Decisão |
|---|---|
| Modelo | Tabela própria `oportunidade_anexos`, não reaproveita `attachments` (que exige `cardId`/projeto e cujas rotas checam permissão de projeto) |
| Tipos | Enum `TipoAnexoComercial { PROPOSTA, CONTRATO }`; cada arquivo tem um tipo |
| Quantidade | Vários arquivos por tipo (proposta revisada, aditivo de contrato); o mais recente aparece primeiro |
| Quando anexar | Só com a oportunidade salva (modo edição), como os subitens; no modo criar, aviso "Salve a oportunidade primeiro" |
| Persistência | Imediata, pela rota de upload — não depende do botão Salvar do modal |
| Armazenamento | Mesmo disco dos anexos de card (`ATTACHMENT_STORAGE_PATH`), em `comercial/<oportunidadeId>/<uuid>-<nome>` |
| Limites | Os mesmos de card: 25 MB por arquivo, 100 MB por oportunidade (`src/lib/attachments.ts`) |
| Exclusão de anexo | Soft delete + remoção do arquivo; qualquer usuário com acesso à oportunidade |
| Exclusão da oportunidade | O service apaga os arquivos do disco antes do `delete` (o banco faz cascade nos registros) |
| Acesso | `podeAcessarOportunidade`: admin total e admin comercial alcançam todas; membro comercial só as que criou ou pelas quais responde — o mesmo escopo que `/comercial` aplica à listagem |

## Banco de dados

```prisma
enum TipoAnexoComercial { PROPOSTA CONTRATO }

model OportunidadeAnexo {
  id             String             @id @default(uuid())
  oportunidadeId String             // onDelete: Cascade
  tipo           TipoAnexoComercial
  uploadedById   String
  filename       String             // nome original, para exibição
  mimeType       String
  sizeBytes      Int
  storagePath    String             // caminho no disco; nunca vai ao cliente
  uploadedAt     DateTime
  deletedAt      DateTime?          // soft delete

  @@index([oportunidadeId, deletedAt])
}
```

Relações inversas: `Oportunidade.anexos` e `User.anexosComerciais`.
Migração: `prisma/migrations/20261126120000_anexos_comerciais`.

## Componentes

| Arquivo | Papel |
|---|---|
| `src/lib/anexosComerciais.ts` | Config dos tipos (label, texto do botão), type guard do enum e `AnexoComercialResumo` (forma que a UI recebe, sem `storagePath`) |
| `src/lib/acesso.ts` | `podeAcessarOportunidade(user, oportunidade)` |
| `src/server/repositories/oportunidadeAnexos.ts` | CRUD + `anexosAtivosInclude`, reutilizado pelo include da oportunidade |
| `src/server/services/oportunidadeAnexos.ts` | Validação de limites, gravação/remoção em disco, limpeza na exclusão da oportunidade |
| `src/server/services/oportunidadeAcesso.ts` | `carregarOportunidadeAcessivel`: resolve a oportunidade e devolve `null` (404) ou `"forbidden"` (403) |
| `src/app/api/comercial/anexos/upload/route.ts` | `POST` multipart: `file`, `oportunidadeId`, `tipo` |
| `src/app/api/comercial/anexos/[id]/route.ts` | `GET` (download) e `DELETE` |
| `src/components/comercial/AnexosComerciaisSection.tsx` | Seção "Documentos" do modal: um bloco por tipo com botão de upload e lista |
| `src/components/comercial/OportunidadeModal.tsx` | Renderiza a seção abaixo das atividades realizadas (modo edição) |
| `src/components/comercial/ComercialCard.tsx` | Indicador "Proposta · Contrato" com ícone quando há arquivo do tipo |

As rotas HTTP (e não server actions) seguem o padrão dos anexos de card: upload
multipart e download com `Content-Disposition`.

## Testes

- `tests/unit/lib/acesso.test.ts`: regra `podeAcessarOportunidade` por perfil
  (admin total, admin comercial, membro criador, membro responsável, membro
  alheio, perfis de projeto).
- `tests/unit/services/oportunidadeAnexos.test.ts` (fs e repositório
  mockados): caminho em pasta da oportunidade com nome sanitizado, rejeição de
  arquivo vazio / acima do limite / estouro do total, soft delete mesmo sem
  arquivo no disco, limpeza na exclusão tolerante a falha.

## Fora de escopo

Pré-visualização inline; versionamento explícito (marcar "proposta vigente");
exigir contrato para mover a Concluído; migrar os anexos de card para o novo
modelo; restringir exclusão de anexo ao autor ou ao admin.
