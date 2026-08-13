# Editor WYSIWYG com imagem inline (descrição e comentários)

Data: 2026-07-28

## Objetivo

Substituir o editor de markdown com abas (Escrever/Visualizar) por um editor
**visual (WYSIWYG)** de superfície única, onde o usuário digita texto normal e,
ao colar (Ctrl+V) uma imagem, ela **aparece inline como imagem** (não como a URL
em markdown), como colar no Word. Vale para a **descrição** e os **comentários**
do card.

## Motivação

O editor atual (`MarkdownEditor`) mostra o markdown cru (`![nome](url)`) na aba
"Escrever" e só exibe a imagem na aba "Visualizar". O usuário quer ver a imagem
inline enquanto edita, numa única superfície, sem abas e sem a URL visível.

## Contexto atual

- **Comentários** (`CommentList`): editados via `MarkdownEditor`, exibidos
  (read-only) via `MarkdownRenderer` (react-markdown).
- **Descrição** (`CardDetailModal`): editada via `MarkdownEditor`. **Nunca** é
  renderizada read-only em lugar nenhum (board/backlog só passam a string para o
  modal). Confirmado por busca no código.
- **Criação de card** (`CardForm`): descrição é um `<textarea>` simples
  (`name="description"`), sem markdown e sem card ainda persistido.
- Armazenamento: `description` e `body` de comentário são strings markdown
  (`max(5000)` no zod). Imagens são `![](/api/attachments/id)`.
- Upload já existe: `uploadCardImage(file, cardId)` (client) →
  `POST /api/attachments/upload` → `{ url, filename }`. Servir imagem via
  `GET /api/attachments/id` (same-origin, autenticado). Permissão já corrigida
  para admins (`canAccessProject`).

## Decisões (aprovadas)

1. **Escopo mínimo:** superfície única, texto + imagem inline. **Sem** barra de
   formatação (negrito/itálico/listas/etc.).
2. **Armazenamento continua markdown.** Nada migra no banco; comentários antigos
   seguem funcionando; a exibição read-only do comentário continua no
   `MarkdownRenderer`. Só a *superfície de edição* vira visual.
3. **Abordagem A (recomendada): TipTap.** Editor robusto (cursor/colar/desfazer
   resolvidos), configurado só para parágrafo + texto + quebra + imagem, com
   round-trip markdown. Primeira etapa do plano é um **spike de compatibilidade**
   com React 19.2 / Next 16.2. Se o spike falhar, **fallback para Abordagem B**.
4. **Abordagem B (fallback): `contenteditable` caseiro leve.** `div` editável;
   imagem colada vira `<img>` inline; serializa para markdown ao salvar e
   converte markdown → DOM ao abrir. Sem dependência nova.

## Arquitetura

Independente de A ou B, a fronteira pública é a mesma:

### Componente `RichTextEditor` (novo)

Interface (mesma forma do `MarkdownEditor` atual, para troca direta):

```ts
interface Props {
  value: string          // markdown
  onChange: (value: string) => void  // markdown
  cardId?: string        // quando presente, habilita colar imagem
  placeholder?: string
}
```

Comportamento:
- Superfície única editável (sem abas).
- `value` (markdown) é convertido para a representação do editor ao montar e
  quando muda externamente; `onChange` recebe markdown serializado a cada edição.
- **Colar imagem:** intercepta o paste; para cada arquivo `image/*`:
  1. Insere um marcador/nó de "enviando" na posição do cursor.
  2. Sobe via `uploadCardImage(file, cardId)`.
  3. Sucesso: troca o marcador por uma imagem inline com `src = url` e
     `alt = filename` (serializa para `![filename](url)`).
  4. Erro: remove o marcador e mostra a mensagem abaixo do editor.
- **Colar texto:** inserido como texto simples.
- Sem `cardId`: colar imagem é ignorado (comporta como texto), superfície de
  edição normal.
- Estados locais: `uploading` (indicador "Enviando imagem…") e `error`.

### Substituições

- `CommentList`: os dois `MarkdownEditor` (novo comentário + edição) viram
  `RichTextEditor`, passando `cardId`.
- `CardDetailModal`: a descrição vira `RichTextEditor`, passando `cardId={card.id}`.
- `MarkdownEditor` é removido (nenhum outro consumidor).

### Sem mudança

- `MarkdownRenderer` (exibição read-only do comentário) — inalterado; já mostra
  a imagem inline.
- Endpoints de upload/serve/permissão — inalterados.
- `CardForm` (criação) — inalterado (fora de escopo).

## Round-trip markdown ↔ editor

O editor lida apenas com **parágrafos de texto** e **imagens** inline.

- **markdown → editor:** parseia o markdown em uma sequência de blocos de texto
  e imagens `![alt](src)`. (Abordagem A: via serializer de markdown do TipTap
  restrito a esses nós. Abordagem B: parser simples próprio.)
- **editor → markdown:** texto vira texto; imagem inline vira `![alt](src)`;
  quebras de parágrafo/linha viram `\n`.

Limitação aceita: como o armazenamento é markdown e o comentário é exibido pelo
`MarkdownRenderer`, sintaxe markdown digitada como texto (ex.: `**x**`) continua
sendo interpretada na exibição — **mesmo comportamento de hoje** (o editor atual
já é markdown), portanto sem regressão.

## Fluxo de dados

```
Ctrl+V (imagem) no RichTextEditor
  → paste detecta image/*
  → nó "enviando" no cursor
  → uploadCardImage(file, cardId) → POST /api/attachments/upload → { url }
  → troca por imagem inline (src = url)
  → onChange serializa para markdown ( ...![nome](url)... )
  → salvar persiste o markdown (updateCardAction / createCommentAction)
  → comentário exibido pelo MarkdownRenderer mostra a imagem
```

## Tratamento de erros

- Imagem acima do limite / falha de upload / permissão: o nó "enviando" é
  removido e a mensagem do erro aparece abaixo do editor (reaproveita as
  mensagens já lançadas por `uploadCardImage`).
- Sem `cardId`: paste de imagem é ignorado.

## Testes (vitest + @testing-library/react, ambiente jsdom por arquivo)

- `RichTextEditor`:
  - Montar com markdown contendo `![a](u)` mostra uma imagem inline (um `<img>`
    com `src=u`), não o texto da URL.
  - Colar imagem chama `uploadCardImage` e, ao resolver, o markdown emitido por
    `onChange` contém `![filename](url)` na posição do cursor.
  - Colar imagem acima do limite / erro de upload: `onChange` não mantém o
    marcador e a mensagem de erro aparece.
  - Colar texto simples vira texto (sem chamar upload).
  - Round-trip: `value` markdown de entrada, após uma edição trivial, serializa
    de volta preservando texto e imagens.
- `MarkdownRenderer` / exibição read-only: sem novos testes (inalterado).

## Fora de escopo (YAGNI)

- Formatação rica (negrito, itálico, listas, títulos, links, código, tabelas).
- Colar imagem na criação de card (`CardForm`).
- Arrastar-e-soltar (drag-and-drop).
- Redimensionar/comprimir imagem no cliente.
- Migração de dados (não há — armazenamento continua markdown).

## Riscos e mitigação

- **Compatibilidade da biblioteca (Abordagem A) com React 19.2 / Next 16.2:**
  mitigado por um spike de compatibilidade como primeira etapa do plano; se
  falhar, usar a Abordagem B (sem dependência nova).
- **Quirks de `contenteditable` (Abordagem B):** escopo restrito a texto +
  imagem reduz a superfície; coberto por testes de round-trip e de paste.
