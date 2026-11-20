# Plano — Etapa 1 "Segmento" do assistente de campanha

## Diagnóstico (arquivos atuais)

- `SegmentStep.tsx`: Nome e Objetivo lado a lado (`grid sm:grid-cols-2` manual); `FieldError` local.
- `BranchSelector.tsx`: checkbox "Todas as filiais" + lista aninhada de checkboxes por UF, `text-xs`,
  rolagem interna `max-h-56`.
- `SegmentFilters.tsx`:
  - Cidades: `Input` de texto livre separado por vírgula (`parseCities`), `h-8 text-xs`.
  - UF: 27 `ToggleChip`s.
  - Etapa do funil: 5 `ToggleChip`s.
  - Interesse mínimo (`Select`) e "Participou da campanha" (chips com rolagem `max-h-24`) lado a lado.
- `AudiencePanel`: coluna de 300px ao lado do card da etapa (`CampaignWizard`), tipografia `text-[11px]`.
- Tudo em `text-xs`/`h-8`, fora do padrão dos formulários do CRM (`Label` padrão, campos `h-10`,
  `FORM_GRID`, largura total — regra do AGENTS.md).
- Nenhum multi-select com busca que adicione chips existe no CRM nem no Smart Desk
  (`CadastroMultiSelect` é o filtro de listas: botão + popover com checkboxes, sem chips).

## Proposta

### 1. Componentes reutilizáveis (`src/components/ui/`)

- **`multi-autocomplete.tsx`** — `MultiAutocomplete`: input com busca (fuse.js, tolerante a erro de
  digitação), lista suspensa (Popover) navegável por teclado (↑/↓/Enter/Esc), opções com
  `value`, `label`, `description?` e `group?` (cabeçalho de grupo), itens já escolhidos marcados.
  Selecionados aparecem como chips **abaixo** do input, cada um com "X" para remover; Backspace no
  input vazio remove o último. Chips entram/saem com `AnimatePresence` (Framer Motion).
  Largura total, `h-10`, pt-BR ("Nenhum resultado", "Remover SP").
- **`chip-input.tsx`** — `ChipInput` para texto livre: digita e Enter (ou botão "Adicionar")
  adiciona um chip abaixo; X remove; ignora duplicado (comparação sem acento/caixa, mesma
  normalização do filtro do servidor em `utils/audience.ts`); aceita colar "A, B; C" (divide em
  vários). Suporta `suggestions?` opcionais (ver pergunta 2).
- Os dois compartilham um `RemovableChip` (Badge + botão X com `aria-label`).

### 2. Campos da etapa

Em **todas as etapas**, o `CampaignWizard` passa de `lg:grid-cols-[minmax(0,1fr)_300px]` para
**63% / 37%** (`lg:grid-cols-[minmax(0,63fr)_minmax(0,37fr)]`): card da etapa à esquerda,
público estimado à direita (`lg:sticky lg:top-4`). Formulário em seções com título (`h3 text-sm`) e
`FORM_GRID`, todos os campos em largura total:

**Identificação**
- Nome da campanha (Input) — linha inteira.
- Objetivo (Textarea, 3 linhas, contador `n/500`) — abaixo do nome.

**Filiais**
- `OptionTabs`: "Todas as filiais" | "Escolher filiais" (hint: "Todas inclui as filiais criadas
  depois").
- Em "Escolher filiais": `MultiAutocomplete` de filiais agrupadas por UF ("Filial · Cidade"), com
  ação "Selecionar todas de MG" no cabeçalho de cada grupo; chips abaixo; aviso âmbar se vazio.

**Filtros de clientes**
- UF: `MultiAutocomplete` com sigla + nome do estado ("MG — Minas Gerais"; nova constante
  `UF_OPTIONS` em `src/lib/constants/`); chips "MG ×".
- Cidades: `ChipInput` (Enter/botão adiciona; X remove) **com sugestões** das cidades dos
  clientes da empresa enquanto digita (debounce, "Cidade — UF · N clientes"); texto livre
  continua aceito. Vazio = todas.
- Etapa do funil: chips alternáveis (5 opções fixas) no tamanho padrão dos campos (`h-9`,
  `text-sm`, ícone ✓ quando ativo, animação de troca).
- Interesse mínimo (Select, estrelas) — linha inteira.
- Participou da campanha: `MultiAutocomplete` (código + nome, busca por ambos; descrição com
  status/data) — **abaixo** de Interesse mínimo.
- Rodapé da seção: "Limpar filtros" (só se houver filtro) e texto "Campos vazios não filtram".

### 3. Público estimado (metade da largura)

`AudiencePanel` redesenhado para o espaço maior:
- Dois números grandes animados (`AnimatedNumber`): contatos com WhatsApp e clientes.
- Régua de exclusão como **funil horizontal**: Base da empresa → − fora das filiais → − fora dos
  filtros → − sem WhatsApp → − opt-out → = público, cada linha com barra proporcional animada
  (`motion.div` `scaleX`) e o número. Base = clientes + soma das exclusões (sem mudar API).
- Indicador "Atualizando…" discreto durante o debounce; erro com "Tentar novamente".
- Filtros ativos resumidos em texto ("MG, GO · 3 cidades · Lead, Venda quente").

### 4. Endpoint de sugestão de cidades

- `GET /api/{slug}/campaigns/city-suggestions?q=&ufs=` (`withCompanyRoute`, permissão
  `campaigns.edit`, igual à prévia de público; query validada com Zod: `q` 2–60 chars).
- Serviço `features/campaigns/services/city-suggestion-service.ts`: aggregate em `clients`
  filtrado por `companyId` + escopo `filial` do contexto (mesmo filtro base do
  `audience-service`), match por nome normalizado (sem acento/caixa), agrupa por cidade+UF com
  contagem, limite 10, ordenado por contagem. Se `ufs` vier, prioriza essas UFs.
- Hook `useCitySuggestions(q, ufs)` (TanStack Query, `enabled` com q ≥ 2, debounce 250 ms).
- Schema do segmento, API de prévia e serviço de público ficam iguais. Cidades continuam
  `string[]`; a normalização do servidor já ignora caixa/acento.

## Permissões

Nada novo (`campaigns.edit` já controla edição; leitura usa `disabled` nos novos componentes).

## Documentação

- `aicontext/modules/campaigns.md`: nova descrição da etapa Segmento.
- `aicontext/use-para-atualizar-tema-e-componentes-ui.md`: `MultiAutocomplete` (escolha múltipla
  em lista longa) e `ChipInput` (valores livres) como padrão; chips só para exibir/remover
  selecionados, não como seletor de lista longa.

## Testes (Vitest)

- `__tests__/features/campaigns/city-suggestions.test.ts`: filtra por `companyId` e escopo de
  filial, ignora acento/caixa, limita a 10; slug inexistente/sem acesso → 404; sem
  `campaigns.edit` → 403.

- `__tests__/components/multi-autocomplete.test.tsx`: busca filtra (inclusive com erro de
  digitação), Enter/clique adiciona chip, X remove, Backspace remove último, desabilitado.
- `__tests__/components/chip-input.test.tsx`: Enter e botão adicionam, duplicado ignorado sem
  acento/caixa, colar lista separa, X remove.
- `__tests__/features/campaigns/SegmentStep.test.tsx` (ou ajuste do `CampaignWizard.test.tsx`):
  escolher UF/cidade altera o payload da prévia (`audience-preview`), "Escolher filiais" vazio
  mostra aviso, régua do funil renderiza os números.
- Validação: tsc, eslint, vitest de campanhas e componentes.
