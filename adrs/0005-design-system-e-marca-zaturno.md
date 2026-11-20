# 0005 — Design System Zaturno como base visual do CRM e marca Zaturno

- **Status:** proposto (vira aceito com a revisão do PR do M0)
- **Data:** 28/10/2026 (itens 10 a 13 acrescentados em 30/10/2026, no M4 da #191)
- **Decisores:** Eros Antunes (CRM Marketing Campanhas); visual definido pela PO (Letícia) nas issues
- **Origem:** issue #185 — "[Feature] Design System Zaturno e identidade Zaturno" (GO-DEV-867), sub-issues
  #186 a #191
- **Fonte do DS:** tokens e componentes versionados em `src/styles/zaturno` e `src/components/zaturno` (o MCP do DS original não é mais usado)
- **Padrões:** STD-009, STD-010, STD-011, STD-033, STD-038, STD-039
- **Substitui:** a proposta "0005 — Design System Zaturno como base visual do CRM, com a marca de cada empresa pelo
  whitelabel do DS" da branch exploratória `feat/go-dev-743-aplicacao-do-design-system` (nunca integrada à
  `dev`). Este ADR herda dela o diagnóstico e as adaptações locais e diverge em: fonte (Inter, não Instrument
  Sans), acabamento (o de hoje), barra superior (neutra), gráficos (recharts) e animação (só Framer Motion).

## Contexto e problema

O CRM foi construído com Shadcn/Tailwind, cores do Tailwind (`text-green-600`, `bg-amber-50`…), um tema
próprio em HSL (`src/lib/companies/theme.ts`) e uma moldura própria (`AppShell`/`AppSidebar`). O Grupo Zaturno
formalizou o **Design System Zaturno** para todos os produtos, distribuído por MCP: tokens `--sp-*`,
componentes React, regras (nenhuma cor fixa, ícones aprovados, Shell padrão) e um whitelabel que gera a marca
de cada empresa cliente a partir de uma cor, com contraste AA.

Ao mesmo tempo, a plataforma passa a se chamar **Zaturno** (login, moldura, hub, aba do navegador). A PO
desenhou o resultado no protótipo da branch `produto` e o especificou nas issues #186–#191. Em vários pontos
as issues pedem algo diferente do padrão do DS (barra superior neutra, menu recolhido em trilho de ícones,
acabamento visual de hoje, fonte Inter).

O CRM é multiplicador de CRM: cada empresa tem a própria identidade, aplicada pela URL (`/[slug]`). A adoção
não pode quebrar isso, mudar regra de negócio nem exigir trocar todas as telas num PR só.

## Decisão

1. **Ordem de precedência:** decisões deste ADR > issues #185–#191 > Design System Zaturno > protótipo da branch
   `produto`. O protótipo é gabarito visual e fonte de ideias, não fonte de código.
2. **O DS é a base visual.** Tokens em `src/styles/zaturno/tokens/`, componentes em `src/components/zaturno/` e
   utilitários em `src/lib/zaturno/`, obtidos pelo MCP. Os tokens copiados não são editados; adaptações do CRM
   ficam em arquivos próprios. Toda adaptação de componente copiado é registrada e vira pedido ao time do DS.
3. **Acabamento e moldura vêm da issue:** fonte Inter (mono para números e códigos), botões e campos de 36px com
   raio de 6px, avisos sólidos, abas segmentadas, barra superior sempre neutra, menu lateral por áreas que recolhe
   em trilho de ícones de 64px, "Sair" só no menu do usuário.
4. **Stack do AGENTS.md prevalece sobre a do DS:**
   - **gráficos** continuam no recharts (`src/components/ui/chart.tsx`); os gráficos SVG do DS não são usados;
   - **animação só com Framer Motion**, inclusive nos componentes copiados do DS (as animações em CSS deles são
     reescritas com `motion`/`AnimatePresence`); `tw-animate-css` não é instalado;
   - **toasts** continuam no sonner, com as cores dos tokens;
   - os pacotes `cn` e `shadcn` não entram como dependência: o `cn` do DS é feito com `clsx` + `tailwind-merge`
     (`extendTailwindMerge` com as classes de tipografia dos tokens).
5. **Radix pelo pacote único `radix-ui`** (o mesmo que os componentes do DS importam). Os 13 pacotes
   `@radix-ui/react-*` saem do `package.json` quando os componentes de `src/components/ui` forem migrados.
   O `radix-ui` usa as mesmas versões dos pacotes individuais, então não há código duplicado.
6. **`lucide-react` ^1.x**, a versão que o DS pede. Ícones novos seguem o registro aprovado do DS.
7. **Tema da pessoa:** Padrão, Claro e Escuro, aplicados por `data-theme` no `<html>` e lidos de cookie no
   servidor (sem piscar); `@custom-variant dark` passa a seguir `data-theme`. Sem `next-themes`.
8. **Marca da plataforma:** paleta `zaturno` (azul escuro `#233362` no claro, ciano `#00A99F` no escuro) como
   bloco local `[data-brand="zaturno"]` até o time do DS incorporá-la. Vale fora dos CRMs (login, hub,
   administração); dentro de um CRM vale a cor da empresa, pelo whitelabel do DS.
9. **Migração gradual por área** (#191), um PR por marco. Ao final, nenhuma tela usa `src/components/ui`.
10. **Tabelas: a tabela do CRM.** As listas mantêm a tabela própria do CRM (estrutura, cabeçalho e paginação de
    hoje); dentro dela, botões, dicas, status e etiquetas são os do DS. O `DataTable` e o `Pagination` do DS não são
    copiados. As linhas entram só esmaecendo (`tableRow` em `src/components/motion/presets.ts`): deslocadas, passavam
    da área de rolagem da tabela e faziam a barra piscar.
11. **Abas: o `Tabs` do DS, adaptado** ao controle segmentado da issue, com a aba ativa **preenchida com a cor da
    empresa** (`bg-brand-bold`, texto `text-inverse`), como as abas do CRM antes da migração — o DS usa texto e traço
    de 2px na cor da marca; decisão do responsável em 2026-11-05, preferindo a cor da empresa ao cartão branco —, com
    o ponto vermelho na aba com erro
    ("Com erro" para o leitor de tela), degradê e rolagem quando não cabem, largura dividida (formulário em modal)
    e ativação manual nas abas com confirmação de descarte. Substitui `ui/tabs`, `ui/page-tab-list` e o
    `FormTabTrigger` de `ui/form-tabs` (removido no M5) nas telas migradas.
12. **Componentes próprios do CRM em `src/components/crm/`** (`form-grid`, `option-tabs`, `toggle-card`, filtro de
    período, `search-picker`, `multi-autocomplete`, `combobox`, `coordinates-input`, `color-token-select`,
    `icon-action`, `useFormTabErrors`; no M5, os campos com máscara sobre a caixa do DS, data, sliders, chips, selos,
    listas e a tabela do CRM; no M6, o seletor de horário e a lista de horários): saem de `src/components/ui` para separar o que é do CRM do shadcn antigo,
    com a mesma API, montados sobre as peças do DS. Composição que não existe no DS mora aqui.
13. **Extensões locais dos componentes do DS**, registradas como pedido ao time do DS:
    - `Card` com `icon` antes do título; `Tooltip` com conteúdo de várias linhas (até 320px), que só abre com mouse
      ou foco de teclado (o foco movido pelo sistema, ao abrir ou fechar um modal, não abre a dica);
    - `TextField`, `TextArea` e `Select` com `isRequired` (asterisco só visual, sem a validação nativa do navegador);
    - `Modal` com tamanho `xl`, cabeçalho próprio (`header`), `onEscapeKeyDown` e ícone na cor da marca à esquerda do
      título (`icon`, como antes da migração); sem campos no corpo, o foco inicial vai ao painel, não ao botão Fechar;
    - `ActionMenu` com descrição por opção (uma linha abaixo do rótulo, ícone na cor da marca), cabeçalho acima das
      opções (`header`) e largura (`width`), para os menus de exportar e importar;
    - `icon` de `Tabs`, `Modal`, `ActionMenu`, `Button` (`iconBefore`/`iconAfter`) e `IconButton` aceita, além do
      registro, um componente do lucide enquanto o registro não tem o ícone (`AnyIcon` em `icons/icon.tsx`);
    - `Modal` com `isDanger`: o ícone do título fica vermelho nas confirmações destrutivas (abortar campanha);
    - `Select` mostra o rótulo da opção escolhida com a lista fechada (a lista só existe aberta, para o Framer
      Motion animar a saída);
    - `Tabs` com a aba ativa preenchida com a cor da empresa sobre o trilho cinza (item 11), no lugar do texto e do
      traço na cor da marca;
    - `Skeleton` circular só com altura fica redondo;
    - `Switch` liga o rótulo também por `aria-labelledby` (a tela não repete o nome em `aria-label`);
    - listas, menus e dicas de `src/components/ui` abrem na camada do DS (`z-popover`/`z-tooltip`), acima do
      `Modal` do DS, enquanto convivem com ele;
    - dentro do menu lateral, os tokens do DS seguem as cores do menu (`.crm-side-tokens` em `crm.css`), para o
      seletor do tema acompanhar o fundo escolhido.
14. **Data e slider: os do CRM.** O seletor de data (calendário do react-day-picker, sem digitação) e os sliders com
    marcas clicáveis e trilho colorido por faixa ficam em `src/components/crm`, com a caixa de campo, o `Popover` e os
    tokens do DS. O `DatePicker` e o `Slider` do DS não são copiados (decisão do responsável, 04/11/2026).

## Alternativas consideradas

- **Retomar a branch exploratória `feat/go-dev-743`** (26 commits, 777 arquivos, parada em 21/10). Descartada:
  está centenas de commits atrás da `dev`, usa outra fonte e outro acabamento, e o custo de conflito supera o
  de refazer.
- **Mesclar a branch `produto`.** Descartada: 415 arquivos mudaram nos dois lados, ela traz mudanças de regra
  fora do escopo (vendas em campo, acesso versionado, nova regra de cotação) e uma cópia antiga do DS.
- **Manter o Shadcn e só aplicar as regras do DS** (sem tokens nem componentes). Descartada: o grupo padroniza
  os produtos no DS, e a #191 pede que nenhuma tela use mais os componentes antigos.
- **`DataTable` do DS nas listas** (item 10). Descartada pelo responsável: a tabela do CRM é a referência das
  listas aprovadas; as peças dentro dela (ações, status, etiquetas) já vêm do DS.
- **Manter as abas do CRM** (item 11). Considerada e desfeita no mesmo dia pelo responsável: o `Tabs` do DS,
  adaptado ao visual de hoje, cobre o que as abas do CRM faziam e segue o padrão do grupo.
- **Deixar os componentes próprios do CRM em `src/components/ui`** (item 12). Descartada: misturados ao shadcn
  antigo, não haveria como saber o que ainda falta migrar.
- **Seguir o DS ao pé da letra** (gráficos SVG, animação em CSS, toasts do DS, barra na cor da marca).
  Descartada: contraria o AGENTS.md (recharts, Framer Motion, sonner) e o visual aprovado pela PO.

## Consequências

**Positivas**
- O CRM passa a seguir o mesmo padrão de interface dos outros produtos do grupo (tokens, componentes, ícones).
- Cores só por tokens: tema claro/escuro e marca da empresa sem variantes `dark:` nem cor fixa por tela.
- Marca da empresa com contraste AA garantido pelo whitelabel do DS, em vez de cair para neutro.
- Uma só versão de Radix para manter; ícones na mesma versão do DS.

**Negativas**
- Cada componente copiado do DS custa mais (trocar a animação em CSS por Framer Motion e aplicar o
  acabamento da issue), e atualizar um componente pelo MCP exige reaplicar essas adaptações.
- Durante a migração (#191) convivem `src/components/ui` e `src/components/zaturno`, com dois jeitos de fazer a
  mesma tela até a área ser migrada.
- Os desvios dependem do time do DS para deixarem de ser adaptação local; até lá, divergem do padrão do grupo.
- As abas do Radix trocam no `mousedown` e pelo teclado: testes que simulam a troca usam `fireEvent.mouseDown`,
  não `click` (para quem usa, o clique continua igual).

**Neutras**
- O teste `__tests__/app/no-exploratory-ui.test.ts` passa a aceitar `src/components/zaturno` e `src/components/crm`
  e continua proibindo `references/`.
- O guia `aicontext/use-para-atualizar-tema-e-componentes-ui.md` e o AGENTS.md passam a citar o DS como base
  da UI.
- Pendências com o time do DS: paleta `zaturno`, barra neutra independente do menu, trilho de ícones no
  Shell, "Sair" fora do pé do menu, seletor de áreas, componentes sem animação em CSS e as extensões do item 13.
