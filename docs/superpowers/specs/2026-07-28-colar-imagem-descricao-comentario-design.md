# Colar imagem na descrição e nos comentários do card

Data: 2026-07-28

## Objetivo

Permitir colar (Ctrl+V) uma imagem diretamente no editor de **descrição** e de
**comentário** de um card. Ao colar, a imagem é enviada como anexo do card e
inserida como markdown `![nome](/api/attachments/id)` na posição do cursor,
renderizando inline no preview e na visualização final.

## Contexto atual

- **Comentários** (`CommentList`) já usam `MarkdownEditor` (abas
  Escrever/Visualizar) para escrita e `MarkdownRenderer` (react-markdown) para
  exibição. Markdown de imagem `![](url)` já renderiza.
- **Descrição** (`CardDetailModal`) usa um `Textarea` puro, sem preview nem
  renderização de markdown.
- O upload já existe: `POST /api/attachments/upload` recebe `file` + `cardId`,
  cria um registro `Attachment`, grava o arquivo em disco e devolve
  `{ id, filename, url }` onde `url = /api/attachments/{id}`.
- O GET `/api/attachments/{id}` serve o binário com o `Content-Type` correto
  (mimeType armazenado). Imagem embutida via `<img>` funciona mesmo com o
  `Content-Disposition: attachment` atual (a diretiva não bloqueia `<img>`).
- Limites de tamanho de texto: `description` e `body` de comentário têm
  `max(5000)` no zod. Cada imagem em markdown ocupa ~65 caracteres — suficiente.

## Decisões (aprovadas)

1. A descrição passa a usar o `MarkdownEditor` (abas Escrever/Visualizar), igual
   aos comentários — necessário para exibir a imagem colada.
2. A imagem colada reutiliza o endpoint de anexos e **também** aparece na lista
   lateral "Anexos" do card. Fonte única, mais simples e robusto.
3. Escopo de entrada nesta versão: **apenas colar (Ctrl+V)**.

## Arquitetura

A lógica de paste-to-upload vive dentro do `MarkdownEditor`, de modo que
comentários e descrição herdam o recurso com uma única implementação.

### 1. Helper `uploadCardImage` — `src/lib/uploadCardImage.ts` (client)

Função `uploadCardImage(file: File, cardId: string): Promise<{ url: string; filename: string }>`.

- Valida `file.size` contra `MAX_ATTACHMENT_FILE_SIZE` (de `src/lib/attachments.ts`);
  se exceder, lança `Error` com mensagem clara em pt-BR usando `formatBytes`.
- Monta `FormData` com `file` e `cardId`, faz `POST /api/attachments/upload`.
- Trata resposta não-JSON (ex.: 413 de proxy) e status de erro, lançando `Error`
  com mensagem legível.
- Em sucesso, retorna `{ url: json.url, filename: json.filename ?? file.name }`.

### 2. `MarkdownEditor` — nova prop opcional `cardId?: string`

Interface: acrescentar `cardId?: string`.

Quando `cardId` está presente, o `Textarea` da aba "Escrever" trata `onPaste`:

- Lê `e.clipboardData.files` e filtra os que têm `type` começando em `image/`.
- Se não houver imagem, não faz nada (paste normal de texto segue o padrão).
- Havendo imagem(ns): `e.preventDefault()` e, para cada uma:
  1. Captura a posição do cursor (`selectionStart`/`selectionEnd`) via ref no
     textarea.
  2. Insere um placeholder único no cursor: `![enviando ${nome}…]()`.
  3. Chama `uploadCardImage(file, cardId)`.
  4. Sucesso: substitui o placeholder por `![${nome}](${url})`.
  5. Erro: remove o placeholder e mostra a mensagem do erro no editor.
- Estados locais: `uploading: boolean` (indicador visual/desabilita troca de aba)
  e `error: string | null` (exibido abaixo do textarea).
- A substituição do texto é feita via a prop controlada `onChange(newValue)`.
  Após a atualização, o cursor é reposicionado ao fim do markdown inserido.

Observação de implementação: o editor é controlado (`value`/`onChange`). Para
substituir o placeholder de forma robusta mesmo com edições concorrentes,
usar um marcador único por upload (ex.: incluir um token aleatório no texto do
placeholder) e fazer `replace` sobre o valor mais recente dentro do `onChange`
funcional. Introduzir estado interno adicional apenas se necessário.

### 3. Descrição vira `MarkdownEditor` — `CardDetailModal`

Trocar o bloco `Textarea` da descrição por:

```tsx
<MarkdownEditor
  value={description}
  onChange={setDescription}
  cardId={card.id}
  rows={4}
  placeholder="Adicione uma descrição..."
/>
```

O `card.id` sempre existe neste modal (card já persistido). Mantém o mesmo
`description`/`setDescription` e o `handleSave` atual.

### 4. Comentários passam `cardId` — `CommentList`

Passar `cardId={cardId}` aos dois usos de `MarkdownEditor` (novo comentário e
edição de comentário). Nenhuma outra mudança.

### 5. Renderização inline — `MarkdownRenderer`

Adicionar um componente `img` custom ao `ReactMarkdown` com classe utilitária
(`max-w-full`, `max-h-96`, `rounded-md`, `border`) e `loading="lazy"`, para a
imagem não estourar o layout. **Não** adicionar `rehype-raw` — HTML cru continua
não sendo renderizado (mantém a superfície de segurança atual).

## Fluxo de dados

```
Ctrl+V (imagem) no MarkdownEditor
  → onPaste detecta image/*
  → insere placeholder no cursor
  → uploadCardImage(file, cardId)
      → POST /api/attachments/upload  (cria Attachment + grava disco)
      → { url }
  → onChange substitui placeholder por ![nome](url)
  → usuário salva (descrição via updateCardAction / comentário via createComment)
  → texto persistido contém a URL
  → MarkdownRenderer exibe <img src="/api/attachments/id">  (auth por cookie same-origin)
```

## Tratamento de erros

- Imagem acima de `MAX_ATTACHMENT_FILE_SIZE`: mensagem imediata no editor, sem
  upload (validação no `uploadCardImage`, refletida no `MarkdownEditor`).
- Falha de upload/rede/permissão (403)/resposta não-JSON: o placeholder é
  removido e a mensagem do erro é exibida abaixo do textarea.
- `cardId` ausente: paste de imagem simplesmente não é interceptado (comporta-se
  como colar texto). Não ocorre nos pontos deste escopo (descrição e comentário
  sempre têm card persistido).

## Testes (vitest + @testing-library/react)

- `MarkdownEditor`:
  - Colar uma imagem chama o upload e insere `![...](url)` na posição do cursor
    (mock de `uploadCardImage`).
  - Colar imagem acima do limite não chama o upload e mostra a mensagem de erro.
  - Erro de upload remove o placeholder e exibe a mensagem.
  - Colar texto (sem imagem) segue o comportamento padrão (não intercepta).
- `uploadCardImage`:
  - Monta o `FormData` correto e retorna `{ url, filename }` em sucesso (fetch
    mockado).
  - Lança erro com mensagem legível em status de erro e em resposta não-JSON.

Sem novo teste e2e (custo alto); cobertura por unit + typecheck.

## Fora de escopo (YAGNI)

- Arrastar-e-soltar (drag-and-drop) de imagem no editor.
- Colar imagem na criação de card (`CardForm`, que ainda não tem card persistido).
- Servir anexo com `Content-Disposition: inline` / abrir imagem em nova aba sem
  baixar.
- Redimensionar/comprimir a imagem no cliente antes do upload.

## Observações

- O limite de 5000 caracteres em descrição/comentário comporta dezenas de
  imagens; não será alterado.
- Excluir a imagem em "Anexos" quebra a imagem inline (soft-delete → GET 404).
  Comportamento aceito nesta versão.
