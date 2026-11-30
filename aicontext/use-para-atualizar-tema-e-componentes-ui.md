# Use Para Atualizar Tema e Componentes UI

Guia de tema, componentes, animações e padrões de interface do Zaturno CRM. Adaptado
do guia equivalente do Smart Desk.

> Este documento descreve as diretrizes; ao criar um
> componente ou utilitário compartilhado novo, registre aqui o caminho real.

Referências (ver `AGENTS.md`, seção 3):

- **Implementação**: `references/smart-desk` (link simbólico local opcional, ignorado pelo git; pode não
  existir) orienta como o código é feito (componentes, animações, hooks). Leia e copie adaptando; nunca
  importe nem altere. Se ele não existir, siga os padrões já presentes neste repositório.

## Design System Zaturno

O Design System Zaturno (DS) é a base visual: tokens `--sp-*`, componentes e regras, versionados neste
repositório. Ordem de precedência: as divergências do CRM listadas abaixo > DS. O DS é a referência
visual.

- **Divergências do CRM em relação ao DS** (decisões vigentes; qualquer nova adaptação de componente copiado
  do DS é registrada nesta seção):
  - **Acabamento**: fonte Inter (mono para números e códigos), botões e campos de 36px com raio de 6px, avisos
    sólidos, abas segmentadas, neutros derivados da cor primária da plataforma (integração Tema) no lugar dos
    esverdeados do DS;
  - **Moldura**: barra superior neutra (no tema Claro, fora de um CRM, no verde do painel da plataforma), menu
    lateral por áreas que recolhe em trilho de ícones de 64px,
    "Sair" só no menu do usuário (o `Shell` do DS não é usado);
  - **Stack**: gráficos no recharts, animação só com Framer Motion (as animações em CSS dos componentes copiados
    são reescritas com `motion`/`AnimatePresence`), toasts no sonner, `cn` com `clsx` + `tailwind-merge`;
  - **Marca**: paleta `zaturno` derivada da cor primária da integração **Tema** (de fábrica, o verde neon
    `#29FA94`) em `[data-brand="zaturno"]` fora dos CRMs (login, hub, administração) e nas empresas sem cor;
    dentro de um CRM com cor vale a cor da empresa, pelo whitelabel do DS;
  - **Peças do CRM no lugar das do DS**: tabela, abas preenchidas com a cor da empresa, seletor de data e sliders
    (detalhes nos itens abaixo).

- **Tokens**: `src/styles/zaturno/tokens/*.css`, copiados do DS **sem edição** (ajustes do CRM vão em
  `crm.css`). Utilitários Tailwind dos tokens (`bg-surface`, `text-subtle`,
  `p-200`, `rounded-200`, `z-modal`…) vêm de `tokens/tailwind.css`.
- **Adaptações do CRM**: `src/styles/zaturno/crm.css`, importado depois dos tokens: fonte Inter, o **tema da
  plataforma** (ver "Tema da plataforma"), a paleta `zaturno` e a **ponte do shadcn** (`--primary`,
  `--background`, `--border`… apontam para os tokens, redeclarada em `:root, [data-brand], [data-theme]`).
  Bordas suaves de aviso sem token no DS: `--crm-border-{warning,success,information,discovery}`.
- **Componentes próprios do CRM**: `src/components/crm/` reúne os componentes do CRM que não existem no DS
  (`OptionTabs`, `ToggleCard`, `Combobox`, `SearchPicker`, `MultiAutocomplete`, `PresetDateRangeFilter`,
  `IconAction`, `CoordinatesInput`, `ColorTokenSelect`, `FORM_GRID`, `useFormTabErrors`, e a base dos campos
  do M5: `Field`/`FieldMessage`/`useFieldControl`/`INVALID_CONTROL`/`INVALID_RING`, `DateRangeCalendar`,
  `AutocompleteList`, `ChipList` (e `ChipBadges`, a variante só de leitura, sem "X" nem animação, com o mesmo
  `CHIP_CLASS`); e os da etapa 3 do M5: `BoxInput` — a caixa de campo do DS sem rótulo, base de
  `PhoneInput`, `MoneyInput` e `NumberInput` —, `DatePicker` e `Calendar`, `TimePicker` e `TimeSlotList` (M6), `Slider` e `RangeSlider`, `ChipInput`,
  `StatusBadge`, `StatusPill`, `InterestFlames`, `ExpandableList`, `InfiniteRowList`, `SelectionCheckbox`,
  `FormFooter` e a `Table` do CRM), montados sobre as peças de `src/components/zaturno` e os tokens do DS (erro em
  `text-danger`/`border-danger`, dica em `text-subtlest`); `src/components/ui` fica com o shadcn antigo, em
  migração, e `crm/` não importa nada dele. Busca é o `Search` do DS (o `SearchInput` saiu).
- **Data e slider do CRM, não do DS** (decisão de 04/11/2026): o seletor de data (só calendário, sem digitação) e
  os sliders com marcas clicáveis e trilho colorido por faixa continuam os do CRM; o `DatePicker` e o `Slider` do DS
  não são copiados.
- **Componentes do DS no CRM** (`src/components/zaturno/`): botão e `IconButton`, `TextField`,
  `TextArea`, `Select`, `Checkbox`, `Switch`, `Search`, `Card`, `Modal`, `ConfirmDialog`, `Drawer`, `Popover`,
  `ActionMenu`, `Tooltip`, `Tabs`, `Lozenge` (status), `Tag` (categoria), `Badge` (só contador), `Alert`,
  `Skeleton`, `EmptyState` e outros. Já vêm com o acabamento de hoje (36px, cantos de 6px, desabilitado em 50%) e
  animação em Framer Motion. Regras ao usar:
  - **Tabelas**: a tabela do CRM; o `DataTable`/`Pagination` do DS não existem aqui. Linhas animadas usam o preset
    `tableRow` (só esmaece), nunca o `listItem`: deslocada, a linha faz a barra de rolagem da tabela piscar.
  - **Abas**: `Tabs` do DS (controle segmentado, aba ativa preenchida com a cor da empresa — divergência do DS). Itens com `hasError` ganham o ponto vermelho; `fullWidth` divide a
    largura; `activationMode="manual"` em abas com confirmação de descarte; o conteúdo vem em `TabsPanel` (com
    `forceMount` + `hidden` para manter o painel montado). Em teste, a troca de aba é `fireEvent.mouseDown`.
    O contador (`count`) já fica centralizado na vertical com o rótulo e o ícone (filho direto da aba, que é `items-center`). `SortableList` (`src/components/crm`)
    aceita `handleTooltip` (dica na alça de arrastar habilitada).
  - **Campos**: o rótulo faz parte do campo (`label`); obrigatório só no visual é `isRequired` (não use `required`
    nativo num form sem `noValidate`). `Select` sem valor usa uma opção própria ("Sem filial"), porque o Radix não
    aceita valor vazio.
  - **Liga/desliga**: `Switch` quando vale na hora; `Checkbox` com `helperText` quando só vale ao salvar.
  - **Extensões locais**: `Card` com `icon`; `Tooltip` com conteúdo de várias linhas, que não abre com foco movido
    pelo sistema; `Modal` com `size="xl"`, `header` próprio, `onEscapeKeyDown` e `icon` (ícone na cor da marca à
    esquerda do título: `user-plus`/`pencil`/`plus` em cadastros, `file-text` na prévia de importação); `ActionMenu`
    com `description` por opção, `header` e `width` (menus Exportar e Importar). O `icon` de `Tabs`, `Modal`,
    `ActionMenu`, `Button` e `IconButton` aceita um componente do lucide enquanto o registro não tem o ícone (`AnyIcon`);
    `Modal` com `isDanger` deixa o ícone do título vermelho (abortar campanha). Componentes
    do DS dentro do menu lateral ficam num elemento com `crm-side-tokens`, para acompanharem as cores do menu.
  - **Camadas**: listas, menus e dicas de `src/components/ui` usam `z-popover`/`z-tooltip`, para abrirem acima do
    `Modal` do DS (`z-modal`). Diálogos, alertas e gavetas (`dialog`, `alert-dialog`/`ConfirmDialog`, `sheet`) usam
    fundo em `z-blanket` e conteúdo em `z-modal`, como o `Modal`/`Drawer` do DS; nunca `z-50` ou outro número solto
    (com `z-50` a confirmação abria atrás do chat do assistente). Guarda: `__tests__/components/ui/dialog-layers.test.tsx`.
- **Utilitários do DS**: `src/lib/zaturno/` (`whitelabel.ts`, `theme-mode.ts`, `nav-appearance.ts`). Única
  adaptação até aqui: variável sem uso removida do `whitelabel.ts` (o `tsc` do projeto não aceita).
- **Stack do CRM prevalece**: gráficos no recharts, animação só com Framer Motion (sem `tw-animate-css`),
  toasts no sonner, Radix pelo pacote único `radix-ui` (`import { Dialog as DialogPrimitive } from
  "radix-ui"`), sem os pacotes `cn` e `shadcn`.
- **Fontes**: Inter (`--font-inter`) na interface; JetBrains Mono (`--font-jetbrains-mono`, classe
  `font-mono`) para números e códigos. Carregadas no `src/app/layout.tsx`.

## Tema da plataforma (integração Tema, ZC-3)

- **Origem**: decisão do dono no planejamento da ZC-3 (issue #3, 21/11/2026) de tornar a paleta configurável a
  partir de uma cor primária, com logos e ícones enviados — registro completo em `modules/integrations.md`, "Tema".
- **Uma cor só**: a cor primária da integração Tema (Administração › Integrações › Tema; de fábrica, o neon
  `#29FA94` da tela de referência). `derivePlatformTheme` (`src/lib/platform-theme/derive.ts`, OKLCH) tira dela.
  Desde a ZC-79 o cálculo é o `deriveTheme` do módulo `/tema` da `@nandobfer/integracoes` (v0.11.0), com
  `defaultPrimary` = `DEFAULT_PLATFORM_PRIMARY` e `hueShift` = `PLATFORM_HUE_SHIFT` (`{ reference: 155, neutral: 80,
  panel: 38 }`); `derive.ts` só troca o prefixo `--tema-` da lib por `--zt-` (o `THEME_BRIDGE_CSS` da lib não é usado:
  a ponte do CRM continua em `crm.css`). Os utilitários de cor do whitelabel (`normalizeHex`, `contrastRatio`,
  `hexToOklch`, `oklchToHex`, `reachContrast`, `brandFromPair`) e a paleta dos gráficos (`chartPalette`) também vêm
  da lib; `src/lib/zaturno/whitelabel.ts` guarda só a marca por empresa (`brandFromColor`, `brandStyle`, `brandCss`),
  com o cálculo dos 5 valores local porque a lib não o expõe. Testes de regressão fixam os valores de antes
  (fábrica = `:root` de `crm.css`, tema `#1C5D7A` e a marca de algumas cores de empresa). O cálculo:
  - **marca** (5 valores por tema): no Escuro, a própria primária (o neon é preservado; só clareia se o texto
    escuro sobre ela não der 4,5:1; muito clara, hovered/pressed escurecem); no Claro, a mesma matiz escurecida até
    4,5:1 com o branco (`#00844A` de fábrica);
  - **neutros** dos dois temas (`--sp-text*`, `--sp-icon*`, `--sp-border*`, `--sp-background-neutral*`,
    `--sp-background-disabled`, `--sp-elevation-surface*`, `--sp-text-inverse`): croma baixo numa matiz vizinha
    à da primária (+80°), com luminosidades calibradas pela referência (fundo `#040E15`, campo `#0C161B`);
    primária quase cinza deixa os neutros cinza;
  - **painel** (`--zaturno-painel`, `--zaturno-painel-brilho`): o verde muito escuro da barra e do menu no tema
    Claro fora de um CRM e o brilho da entrada; `--zaturno-destaque` = o destaque do Escuro;
  - **gráficos** (`--chart-1..6`), pela mesma regra das empresas.
- As variáveis saem como `--zt-*`; `crm.css` monta os tokens com `light-dark(var(--zt-…-light), var(--zt-…-dark))`.
  O bloco `:root { --zt-… }` de `crm.css` (e o `--chart-*` do `globals.css`) é o tema de fábrica — um teste
  confere que bate com o cálculo. Com cor salva, o layout raiz injeta `:root:root { --zt-… }` (vence sem depender
  da ordem; só hex calculados).
- Prévia na tela da integração: o trecho recebe as `--zt-*` no `style` junto de `data-theme`/`data-brand`, e os
  tokens se recalculam dentro dele.

## Marca da plataforma e marca da empresa

- O `<html>` sai com `data-brand="zaturno"`: paleta da plataforma (o tema acima), usada no login, no hub, na
  administração e nas empresas sem cor própria.
- Dentro de um CRM vale a **marca da empresa pelo whitelabel do DS** (`src/lib/companies/theme.ts`): a cor
  cadastrada vira os 5 valores de marca (`--sp-brand-{bold,bold-hovered,bold-pressed,subtlest,text}-{light,dark}`),
  mantendo o tom e ajustando só a luminosidade para o contraste AA. Cor inválida → paleta da plataforma.
- O layout de `src/app/[slug]/` aplica a marca duas vezes: no contêiner (`data-brand="empresa"` +
  `style` de `companyThemeStyle`) e no `<html>` (`<style>` com `companyThemeCss`, regra
  `:root[data-brand]`), porque diálogos, popovers, tooltips e toasts são renderizados no `<body>`. Os
  valores são só hex calculados, nunca o texto digitado. A prévia do cadastro usa só o contêiner e avisa
  "Ajustada para #XXXXXX no tema claro" quando a cor precisou mudar.
- Tokens de cor que dependem de variáveis (`--color-primary: var(--primary)`, sidebar, background etc.)
  ficam em **`@theme inline`** no `globals.css`; com `@theme` normal o Tailwind 4 resolve uma vez no
  `:root` e a marca de um contêiner não aparece (teste `__tests__/lib/companies/theme-css.test.ts`). Cores
  fixas de dado (etapas do funil, SLA, WhatsApp) seguem no `@theme` normal e não mudam por empresa.
- Componentes usam **apenas tokens**; nunca cor de marca fixa (`bg-[#0a5]`, `text-green-600` para a marca).
- Gráficos: `--chart-1..6` continuam gerados da cor da marca (`chart-palette.ts`), já ajustada pelo whitelabel. No
  dashboard, `companyChartStyle` só fixa a paleta da empresa quando ela tem cor válida; sem cor, o contêiner herda
  do `<html>` a paleta do tema salvo da plataforma (nunca a do verde de fábrica).
- **FAB do Agente Assistente usa o Ícone transparente da integração Tema** (`iconeTransparente`, o claro), pelo
  `AssistantMark` (`src/features/assistant/components/AssistantMark.tsx` → `ZaturnoLogo variant="symbol"
  tone="negative"`, 32 px, o mínimo do símbolo), sobre o fundo escolhido na integração do assistente (preto ou o
  gradiente da marca, `--primary`). Nunca ícone genérico do lucide (`Bot`) nem o favicon `icone` (tem fundo
  quadrado). Sem envio no Tema, vale o arquivo de fábrica. A imagem é decorativa (`aria-hidden`): o nome acessível é
  o do botão. A mesma marca substitui o robô no cabeçalho do chat (`tone="auto"`, sobre a superfície do tema), no
  chat vazio (disco na cor do FAB) e no **avatar das respostas** (ZC-32, `AssistantAvatar`), que é configurável em
  Integrações › IA › Agente Assistente › Geral (tamanho, marca, espaçamentos, fundo/contorno e opacidade; padrão
  28 px, marca de 15 px). Nessa superfície decorativa a marca é dimensionada pela largura e pode ficar abaixo do
  piso de 32 px: `ZaturnoLogo` aceita `minHeight` (padrão 32, preservado nos demais usos) e o avatar passa 0.

## Tema de cada pessoa

- **Só Claro e Escuro** (ZC-79, decisão do dono): o modo da pessoa é o do módulo `/tema` da lib (`ThemeMode`,
  `resolveThemeMode`, `themeModeAttributes`, `useThemeMode` de `/tema/react`), guardado no cookie e no localStorage
  `sp-theme-mode` (o mesmo do DS) e **lido no servidor** (`resolveStoredThemeMode` em `src/lib/zaturno/theme-mode.ts`,
  `src/app/layout.tsx`): o `<html>` já sai com `data-theme-mode`, `data-theme` (`light`/`dark`) e `color-scheme`, sem
  piscar. Sem `next-themes`. O layout raiz não usa o `themeModeScript` da lib (só a página offline).
- **Claro = visual do antigo Padrão**: conteúdo claro com a barra superior e o menu lateral na cor da marca (fora de
  um CRM, o painel da plataforma com o item ativo no destaque; dentro, a cor da empresa e o "Fundo do menu"). O Claro
  neutro de antes deixou de existir. `themeModeAppearance` = `{ light: "brand", dark: "dark" }`.
- **Migração do valor guardado**: `default` (Padrão) → `light`, `light` → `light`, `dark` → `dark`. O servidor traduz o
  cookie (`resolveStoredThemeMode`) e um script `beforeInteractive` do layout raiz (`legacyThemeModeScript`) regrava o
  `default` como `light` no localStorage e no cookie, sem mexer na página; na página offline ele vem antes do
  `themeModeScript` da lib, que ignora valores fora de light/dark.
- O modo escuro do Tailwind segue `data-theme` (`@custom-variant dark` em `tokens/tailwind.css`), não mais
  a classe `.dark`.
- **Escuro é o padrão** (ZC-3): `THEME_MODES` da lib = Claro e Escuro; sem escolha ou com valor inválido no cookie,
  vale o Escuro. O seletor fica no menu do usuário (avatar na barra superior), acima de "Meu perfil"
  (`ThemeMenuGroup`, ZC-18; `useThemeMode("sp-theme-mode")` da lib): troca na hora no `<html>` e guarda no
  localStorage e no cookie.
- Telas não usam cor fixa clara sem par escuro: aviso/estado usa os tokens (`bg-warning`/`text-warning`,
  `bg-danger`/`text-danger`, `bg-success`, `bg-information`, `bg-discovery`, `border-danger`,
  `border-[var(--crm-border-warning)]`…). A paleta do WhatsApp Web (`--color-wa-*` no `globals.css`) tem o par do
  modo escuro do próprio WhatsApp. Ficam fixas de propósito só peças sempre escuras (console de logs, vídeo) ou
  sempre brancas (logo da empresa no selo).

## Tela de login (`/sign-in`), cadastro (`/sign-up`), "Esqueci minha senha" e erro

- Sempre a marca **Zaturno** e sempre o **tema escuro** (`main` com `data-brand="zaturno"`, `data-theme="dark"` e
  `color-scheme: dark`), independente da preferência: mostrar a marca de uma empresa revelaria que o slug existe.
- Layout da referência da ZC-3 (componentes em `src/features/auth/components/`):
  - `AuthLayout`: a partir de `xl`, coluna esquerda (44%) com o logo com nome (link para `/`) e o conteúdo, com o
    respiro lateral padrão `PAGE_GUTTER_X` (o formulário fica com até 30rem), e a arte na direita;
    abaixo de `xl`, o logo acima do conteúdo e a arte oculta (some antes de apertar o formulário). Fundo
    `HeroBackdrop` (brilhos do painel e do destaque). Entrada do conteúdo com Framer Motion.
  - `AuthHeroArt` (decorativa, `aria-hidden`), em camadas de baixo para cima: `hero/HeroParticles` (rede de nós e
    linhas em **tsParticles**, ZC-8), `hero/HeroGlobe` (SVG do globo com paralelos, meridianos e borda brilhante),
    `hero/HeroDashboard` (painel inclinado com indicadores, linhas e barras) e `hero/HeroFloatingCards` (usuário, meta,
    aperto de mãos, dólar e gráfico flutuando devagar; parados com movimento reduzido). Cores só das variáveis do
    tema (`--zaturno-destaque`, `--zaturno-painel*`).
  - Rede de partículas (`hero/HeroParticles` + `hero/hero-particles-options.ts`, `@tsparticles/react` + `slim` +
    `plugin-manual-particles`, versões exatas e iguais):
    - nasce nos 13 nós da arte original (`HERO_SEED_NODES`, em % da área) mais 6 partículas soltas; linhas tênues
      por distância (170 px, opacidade 0,22), na cor de `--zaturno-destaque` lida do próprio elemento (sem o token,
      não desenha; nada de cor fixa);
    - deriva lenta (velocidade 0,35, `bounce` nas bordas) e, com o cursor sobre a arte, `grab` (liga o cursor às
      partículas próximas). Sem ação no clique. O ponteiro só é lido no canvas (`detectsOn: "canvas"`);
    - só a camada do canvas tem `pointer-events-auto`: a raiz da arte e o globo, o painel e os cartões por cima
      continuam `pointer-events-none`, e a coluna da arte não sobrepõe o formulário;
    - com `prefers-reduced-motion`, as partículas ficam paradas nas posições originais e o cursor não interage;
    - só no cliente (`next/dynamic` com `ssr: false`) e só a partir de `xl` (`useMediaQuery("(min-width: 1280px)")`,
      `null` no servidor e na hidratação): abaixo disso nem o pacote é baixado. Entra com fade de 250 ms (Framer
      Motion), sem fade com movimento reduzido;
    - desempenho: 30 fps, `detectRetina`, pausa com a aba sem foco (`pauseOnBlur`) e fora da tela
      (`pauseOnOutsideViewport`); as opções são memorizadas (nenhum estado do React por quadro) e não há
      requisição externa.
  - Verificação da arte da entrada: os testes Vitest (`__tests__/features/auth/hero-particles.test.tsx`,
    `auth-layout.test.tsx`) cobrem opções, estrutura das camadas e classes, **não** leiaute nem ponteiro — o
    happy-dom não calcula leiaute, não desenha canvas e não herda `pointer-events` no estilo calculado. Ao mexer na
    arte, meça no navegador (Chromium, `next dev`):
    - medido na ZC-8 (21/11/2026), em `/sign-in` (e `/sign-up`/`/forgot-password` com a mesma rede):
      - 1280, 1440 e 1920 px: canvas do tamanho da coluna da arte, 19 partículas na cor `#29fa94` do token,
        animando; sem rolagem horizontal, sem erro de console nem requisição externa;
      - estilo calculado: raiz da arte, globo, painel e cartões `pointer-events: none`; camada e canvas `auto`;
        `elementFromPoint` no centro do painel, de um cartão e na base do globo devolve o canvas, e o engine
        registra o cursor (`pointermove`, `inside`);
      - formulário: `elementFromPoint` no e-mail e no botão de entrar devolve o próprio controle; clique e
        digitação funcionam; o canvas não tem `tabindex`;
      - `prefers-reduced-motion: reduce`: sementes paradas nas posições originais e o `grab` sem efeito;
      - 1024, 390 e 360 px: coluna da arte oculta, sem canvas e sem o pacote carregado;
    - **pendente de conferência visual por uma pessoa** (a medição foi numérica, por script, sem olhar a tela):
      a rede parecida com o desenho original e integrada ao globo, ao painel e aos cartões; a intensidade da deriva
      e das linhas do `grab` ao passar o cursor; o formulário clicável com mouse real; a arte parada com movimento
      reduzido; a tela de erro (`src/app/(auth)/error.tsx`, mesma moldura, não aberta); o uso de CPU com a aba
      visível; Safari e Firefox (só o Chromium foi medido).
  - `AuthHeading` (título grande + subtítulo `AUTH_SUBTITLE`), `AuthCard` (conteúdo direto sobre o fundo),
    `auth-styles.ts` (campos de 48px e o botão neon com degradê), `PasswordToggle` (olho "Mostrar senha"/"Ocultar
    senha"), `GoogleSignInButton` (divisor "ou" + "Entrar com Google", marca "G" em `GoogleLogo`, exceção ao
    lucide por ser logotipo), `AuthFormError` e `SignUpUnavailable`.
  - "Esqueci minha senha" e nova senha (ZC-78): os formulários vêm do módulo `/auth` da biblioteca; o CRM troca as peças
    por `slots` (`password-reset-slots.tsx`: `AuthCard`, `AuthHeading`, `TextField` com ícone e `PasswordToggle`, o
    botão neon de `auth-styles.ts`, `AuthFormError` e `Link`), montadas em `PasswordResetScreens.tsx` (cliente) com o
    aviso de indisponível na mesma moldura.
  - Regras de entrada, "Lembrar meu acesso", `/forgot-password` e `/reset-password` em `modules/users-access.md`,
    "Autenticação".
- Logo: `src/components/brand/ZaturnoLogo.tsx` (`variant` `symbol` = ícone transparente; `horizontal`/`crm` = logo
  com nome; `tone` `negative` = versão clara para fundo escuro, `positive` = versão para fundo claro — sem ela, a
  clara escurecida por filtro —, `auto` = as duas, e `crm.css` mostra uma pelo fundo: `.zt-logo-light`/
  `.zt-logo-dark`, inclusive na barra no painel verde; o estilo calculado de cada combinação — Claro/Escuro,
  barra do hub ou de um CRM — é conferido em `__tests__/styles/logo-swap-css.test.ts`, que injeta as regras de
  `crm.css`). Os arquivos vêm da integração Tema pelo
  `PlatformBrandProvider` do layout raiz; de fábrica, `public/brand/` (`zaturno-logo-nome*.webp`,
  `zaturno-icone-transparente*.webp`, versões escuras geradas dos anexos). O símbolo tem no mínimo 32px.
- Favicon (desvio de `src/app/icon.png`/`apple-icon.png` pedido na issue #3, aceito junto da decisão da integração
  Tema): por `generateMetadata` no layout raiz (`icons`), não por `src/app/icon.*` (a convenção de arquivo do
  Next venceria o enviado): o ícone com fundo enviado na integração Tema ou, de fábrica,
  `public/brand/zaturno-favicon-512.png` e `zaturno-apple-icon-180.png`. Com ícone enviado, o do iOS é o PNG 180 × 180
  gerado pela rota dos ícones do app instalável (`apple-180`).
- **App instalável (PWA, ZC-49)**: manifest, ícones, service worker e página offline em `modules/pwa.md`. O
  `generateViewport` do layout raiz sai com `viewport-fit=cover` e `theme-color` igual à barra superior no tema da
  pessoa (Claro = painel; Escuro = superfície elevada); o `ThemeColorSync` atualiza a cor na troca de tema.
- **Margens do notch e da barra de gestos** (`env(safe-area-inset-*)`): utilitários `safe-area`, `safe-area-x`,
  `safe-area-y`, `safe-area-t/-b/-l/-r` (`globals.css`; o nome foge de `p*-*` para o `cn()` não descartar um `pt-*`
  vizinho). Valem 0 fora do app instalado. Aplique em quem encosta na borda e não tem padding próprio naquele lado
  (a regra substitui o padding); com padding próprio, some o recuo com `calc(... + env(...))`. Já aplicados: moldura
  (`AppShell`), gaveta do menu (`AppSidebar` com `onClose`), `Drawer` do DS, `Sheet`, altura máxima do `Modal`,
  painel e FAB do assistente, visualizador de mídia do atendimento (`MediaViewer`), barra de ações em lote
  (`BulkActionBar`), página de apresentação com o topo fixo (`LandingHeader`) e moldura de entrada. Elemento `fixed`
  não herda o recuo do pai: tela nova que encoste na borda fora da moldura precisa do mesmo cuidado. O contrato de
  classe fica em `__tests__/components/safe-area-contract.test.tsx` (e nos testes da moldura, da entrada e da landing).
- O login só aponta para `/sign-up` quando o cadastro está aberto (perfil padrão válido na integração
  Autenticação); `src/app/(auth)/error.tsx` é a fronteira de erro das telas de entrada.

## Página de apresentação (`/`, ZC-9)

- Mesmo clima da entrada (escura, `data-brand="zaturno"`, `HeroBackdrop`) e as peças da arte da entrada no início
  (`HeroGlobe`, `HeroDashboard`, `HeroFloatingCards`). Só tokens/utilitários do DS; contêiner único
  `LANDING_CONTAINER` (largura toda, com `PAGE_GUTTER_X`). Detalhes (seções, botões pela sessão, conteúdo pela integração Landing Page) em `modules/landing.md`.
- **tsParticles fora da entrada (exceção registrada no `AGENTS.md`)**: dois climas: `dust` no fundo único da página
  inteira (fixo na janela) e `constellation` no início e no convite final (ZC-13); `next/dynamic` sem SSR, montagem só
  perto da tela (`useInView`), teto de 120 qps, `detectRetina` desligado, pausa própria fora da tela e sem foco, metade
  das partículas no celular e **nenhum canvas com movimento reduzido** (a entrada
  mantém a versão parada). Plugins pela função única `registerParticlesPlugins` (`src/components/particles/`): o
  `ParticlesProvider` exige o mesmo `init` em todo o app — nunca registre uma função própria.
- Botão só com ícone sem `Tooltip` no topo da página (menu do celular): a dica do `IconButton` divergia na hidratação
  dessa página; o nome fica no `aria-label`.
- Markdown (termos e privacidade): `Markdown` e `MarkdownField` em `src/components/crm/` (cópia do Ciliar sem envio de
  mídia), com os tokens do DS; o `MarkdownField` usa as abas do DS (Escrever/Visualizar) e o `TextArea` do DS.

## Componentes UI (Shadcn/Radix)

- Componentes base ficam em `src/components/ui/` (gerados pelo CLI do Shadcn).
- Crie variações por **composição** ou `class-variance-authority` em vez de reescrever o
  componente base.
- Use `cn()` (`clsx` + `tailwind-merge`, em `src/lib/utils.ts`) para combinar classes.
- Ícones: somente `lucide-react`. Exceção ao registro aprovado (pedido do dono, ZC-22): o ícone da empresa pode ser
  qualquer ícone do lucide, desenhado pelo `CompanyIconGlyph` (`lucide-react/dynamic` num pedaço `next/dynamic`,
  `company-dynamic-icon.tsx`, para a casca não levar o mapa de 2 mil `import()`). Não use o `DynamicIcon` fora dele.
- Toasts: somente `sonner` (`<Toaster />` no layout raiz; `toast.success`, `toast.error`,
  `toast.promise`).
  - Posição: à direita, começando **abaixo da barra superior** da casca (empresa, hub e
    Administração), sem cobrir "Visualizar como", seletor de empresa, caminho nem menu. O
    `AppShell` mede o topo (faixa "Visualizar como" + cabeçalho) com `useToastTopOffset` e grava
    `--app-toast-top`; o wrapper `src/components/ui/toast.tsx` usa essa variável em `offset` e
    `mobileOffset`. Sem a casca (login, 404), vale a distância padrão.
  - Abaixo de 768px o aviso ocupa a largura da tela com 12px de margem nas laterais (regra em
    `globals.css` que estende o modo celular do sonner, que nativamente só vale abaixo de 600px;
    revise-a ao atualizar o sonner).
  - Vale para todos os avisos (sucesso, erro, com Desfazer); vários avisos ficam agrupados no
    padrão do sonner, o mais novo em cima. Não passe `offset`/`position` fixos ao `<Toaster />`.
- Datas: `date-fns` com locale `ptBR`; seletor de datas com `react-day-picker` (`DatePicker`,
  `Calendar`).
- **Nunca use os seletores nativos do navegador** `<input type="time">` e `<input type="range">`
  (não seguem o tema da empresa). Use:
  - `TimePicker` (`ui/time-picker.tsx`): botão no desenho do `DatePicker` + popover com horários;
  - `TimeSlotList` (`ui/time-slot-list.tsx`): lista de horários (`min`, `max`, `step` em minutos,
    `isDisabled`), escolhido com a cor primária, `listbox` com setas/Home/End — para painéis inline;
  - `Slider` (`crm/slider.tsx`, `@radix-ui/react-slider`): trilho `muted`, preenchimento e polegar
    `primary`, polegar animado (Framer Motion), `marks` clicáveis, `formatValue` (`aria-valuetext`) e `classNames` (cores do trilho, do preenchimento e do polegar);
  - `RangeSlider` (`crm/range-slider.tsx`): dois pontos (faixa `[de, até]`) no mesmo visual, com
    `collision="push"` (padrão: encostando, um ponto empurra o outro) ou `"swap"` (passa pelo outro e
    trocam de lugar), `minGap`, `thumbs` (rótulo e classes de cada ponto), `segments` (classes das três
    faixas do trilho; padrão muted/primary/muted), `marks` e `formatValue`. Arrastar, clicar no trilho
    ou numa marca move o ponto mais próximo; teclado: setas, PageUp/PageDown (~10%), Home/End. A regra
    está em `moveRangeThumb`. Não usa o Radix Slider, que só sabe trocar os pontos de lugar.
  (A tela de Crons das integrações ainda usa `type="time"`; migrar quando for mexida.)
- Componentes com responsabilidade única e até ~200 linhas; lógica em hooks da feature.
- **Tailwind 4: variável CSS em valor arbitrário exige `var()`** — `max-h-[var(--radix-select-content-available-height)]`,
  nunca `max-h-[--radix-...]` (sintaxe do Tailwind 3, que o 4 ignora em silêncio: a lista do Select
  crescia além da tela, sem rolagem). Vale ao copiar componentes do Shadcn/Smart Desk antigos.
- Popover (ex.: `Combobox`) dentro de `Dialog` usa `modal`: sem isso, o Dialog bloqueia a rolagem
  da lista pela roda do mouse (a lista é renderizada fora dele). `SearchPicker` aceita `modal`.
- `SearchPicker` com `boundaryId` (ex.: `"main-content"`): a lista não sai dessa área — desliza para
  dentro dela e, sem espaço abaixo, abre acima. Use quando o gatilho fica na área de conteúdo e a lista
  poderia cobrir o menu lateral (Adicionar produto da oferta).
- **Escolha de origem** (`SourcePicker`, `ui/source-picker/`): escolhe uma origem e, quando ela
  tem campos, um campo dela. As opções vêm por parâmetro como objeto de objetos
  (`options: { [origem]: { label, icon, fields?: { [campo]: rótulo } } }`, na ordem das chaves);
  origem sem `fields` é escolhida direto. `onPick` devolve `{ tipo, campo? }`. Variações
  (`variant`):
  - `padrao`: botão de largura total com a origem atual (`value`) que expande, abaixo dele, o
    painel em dois níveis com busca (origens em cards de 2 colunas → campos da origem, com
    "Voltar para origens"); no 1º nível a busca também lista campos ("Cliente · Cidade");
  - `completa`: só um botão "+" (`addLabel`, padrão "Adicionar origem") que expande o mesmo
    painel abaixo dele;
  - `reduzida`: só o botão "+", que abre um popover (`SearchPicker`) com a busca entre todas as
    opções finais; `modal` dentro de `Dialog`.
  As variações com "+" são ação de adicionar: escolhem, fecham e não mostram nem destacam valor.
  Busca por trecho sem acento/caixa (`normalizeText`); Enter escolhe quando sobra um item; Esc
  limpa a busca e, vazia, fecha devolvendo o foco. `open`/`onOpenChange` controlam o aberto
  (ex.: um seletor por vez) nas inline; sem `open`, o componente controla. Funções puras em
  `source-options.ts`. Sem uso no app ainda: o seletor de variáveis de campanha e de Nova conversa é o de `features/whatsapp/template-mapping/` (ver `modules/campaigns.md`).

### Reutilize antes de criar (regra do projeto)

Antes de escrever qualquer componente de UI, procure o equivalente já implementado no CRM (e no
Smart Desk) e **reutilize-o**; se estiver acoplado a outra tela, **extraia** para um componente
compartilhado e use nos dois lugares. Fugir do padrão de UX já implementado é retrabalho (a
primeira entrega da Nova conversa criou stepper, seletor de cliente e etapa de
template próprios e precisou ser refeita). Componentes que já existem:

- **Etapas de assistente**: `WizardStepper` (`src/components/wizard/`), com `maxReachable` e
  clique para voltar — campanha e Nova conversa. Nunca um indicador de etapas próprio. Com a prop
  opcional `status` (`"done" | "pending" | "todo"` por etapa) cada etapa aparece num estado só:
  ✓ verde, alerta âmbar com tooltip "N pendências" (contadas em `pending`) ou o número da etapa;
  sem `status`, vale o comportamento por posição (✓ antes da atual + selo de campos pendentes).
- **Seleção única por etapa avança sozinha**: escolher o item da lista (cliente, contato…) já leva
  à próxima etapa; sem botão "Avançar". O bloqueio (ex.: opt-out) mantém o item escolhido com o
  aviso e não avança.
- **Busca de cliente**: `ClientSearchPicker` (`features/clients/components/picker/`) — Novo lead,
  Vincular, Nova conversa, campo Cliente da agenda e das tarefas e simulador do Agente Vendedor. O
  seletor contém a própria largura (`min-w-0` + `contain-inline-size`): razão social longa aparece
  cortada com reticências e nunca alarga o diálogo que o hospeda.
- **Template com variáveis**: o mapa de `features/whatsapp/template-mapping/` (lista de
  Configurações em modo seleção + `TemplateVariablesForm`/`SourcePicker` com o catálogo de origens
  de quem usa + `HeaderMediaField` + `TemplateMappingPreview`) — campanha e Nova conversa.
- **Listas que mudam** (busca, filtro, inclusão/remoção): `AnimatePresence` + `listItem` +
  `layout="position"` (desligado com movimento reduzido), como em `ContactsSection`.
- **Paginação no servidor**: `ListPagination` (`src/components/ui/list-pagination.tsx`) — "1–50 de
  1.240", Anterior/Próxima, números com reticências (página ativa desliza com `layoutId`) e itens por
  página opcional. Visão Lista do funil.
- **Seleção de linhas/cards**: `SelectionCheckbox` (`src/components/crm/selection-checkbox.tsx`,
  copiado do Opex) com estado parcial (`"mixed"`) e o evento do clique (Shift marca o intervalo); não
  propaga clique para a linha.
- **Barra de lote**: `BulkActionBar` (`src/components/bulk/`), base do `BulkAssignBar` do funil (que
  aceita outras ações como `children`) e do `ConversationBulkBar`. A largura acompanha o conteúdo
  (`w-fit`, centralizada, até a largura da tela) e muda animada (`layout`, desligado com movimento
  reduzido); em telas estreitas as ações quebram para uma segunda linha dentro da barra, nunca
  vazam. Listas reservam `BULK_BAR_CLEARANCE` no fim enquanto a barra está aberta.
- **Preferência de quem usa no navegador** (visão Cards/Lista, Kanban/Lista, colunas, itens por
  página): `useStoredPreference` (`src/hooks/useStoredPreference.ts`), nunca `localStorage` solto.
- **Avatares com iniciais**: regra única `initials` (`src/lib/text/initials.ts`) —
  primeira letra das duas primeiras palavras, em maiúsculas, ignorando palavras que começam com
  número ou símbolo (`12.345.678 JOSE ALVES` → `JA`). O conteúdo do avatar é o `InitialsText`
  (`src/components/ui/initials-text.tsx`): sem nenhuma letra, ícone de pessoa (`UserRound`) ou de
  empresa (`fallback="company"`, `Building2`). Usado em `ContactAvatar`, `CompanyAvatar`, marca e
  rodapé da sidebar e ranking de vendedores; nunca reimplemente iniciais no componente. Exceção: a
  prévia de template do WhatsApp (`WhatsAppPreview`) imita o avatar do app.

## Layout das páginas (padrão do Smart Desk)

- Toda página autenticada renderiza **dentro do shell** (`AppShell`: barra superior + menu lateral +
  conteúdo; ver "Moldura"), que define o espaçamento externo único: `<main>` com
  `py-6` e o respiro lateral `PAGE_GUTTER_X` (`src/components/crm/page-gutter.ts`: `px-200 md:px-300 lg:px-400`,
  16/24/32px, igual ao `DashboardShell` do Smart Desk), sem largura máxima, e o rodapé
  **"ZATURNO · {ano}"** no fim de toda página (fora das telas cheias, como o Atendimento).
- **Telas fora do shell usam o mesmo respiro lateral** (`PAGE_GUTTER_X`, sem `mx-auto max-w-*` na página): a página de
  apresentação (`LANDING_CONTAINER`), a moldura de entrada (`AuthLayout`) e `/termos`/`/privacidade` (ZC-9). Limites de
  largura só valem para o comprimento de um bloco de texto ou do formulário de entrada, nunca como margem da página.
- **Nenhuma página define margem, padding ou largura máxima externos** (`mx-auto`, `max-w-*xl`,
  `p-*` na raiz). A raiz da página é só `flex flex-col gap-6`; cartões e tabelas ocupam a largura.
- Rota prevista e ainda não implementada tem **página própria** dentro do shell, com a mesma
  permissão do item de menu e o bloco `InDevelopment` (`src/components/feedback/InDevelopment.tsx`)
  — nunca a 404, que tira o usuário do layout. Para marcar um controle isolado use
  `InDevelopmentBadge` (`src/features/layout/components/ModulePlaceholder.tsx`).
- Endereço desconhecido numa área válida (`/administracao/*`, `/{slug}/*` com empresa acessível)
  cai no `ShellNotFound` dentro do shell. Slug inexistente/sem acesso continua na 404 genérica da
  raiz, sem shell (não revela a empresa).
- Toda rota do menu tem arquivo de página (teste `__tests__/app/in-development-pages.test.tsx`).
- **Cabeçalho de toda página: `PageHeader`** (`src/features/layout/components/PageHeader.tsx`):
  título `h1` (18px no celular, 24px a partir de 768px) com selo/status ao lado (`titleAdornment`),
  ações à direita na mesma linha (`actions`) e descrição abaixo. No detalhe, `trail` é a lista de volta:
  num CRM entra no **caminho da moldura** (ver "Caminho no topo da tela"); fora dele (administração), vira
  a trilha em letra pequena acima do título ("Integrações › {título}"). O link volta à lista com os
  filtros que estavam aplicados (`useUrlFilters` guarda a query string por caminho na sessão,
  `src/features/layout/utils/list-return.ts`). Quando o detalhe volta a uma lista específica que não é a da
  trilha (ex.: provedor de IA → aba Provedores, ZC-67), `back` (`{ href, label }`) põe um link só de ícone
  (`ArrowLeft`, aparência `subtle` sm do DS, anel de foco, `aria-label` e `Tooltip` com o mesmo `label`)
  imediatamente à esquerda do `h1`, num grupo que não quebra linha (o título quebra por dentro); sem `back`, o
  título fica como sempre. Os cabeçalhos das áreas só montam o `PageHeader`:
  `CadastroHeader` (listas), `CampaignPageHeader`, `CatalogPageHeader`, `DetailHeader`
  (integrações), `ClientPageHeader`, empresa e Configurações. Ainda com cabeçalho próprio (migram
  com o DS): formulário de perfil, template do WhatsApp e a ficha do funil. Conteúdo em cards. Espaçamento `gap-6` entre as seções da página E
  entre cards lado a lado (ex.: `CompanyForm`, assistente de campanha); cards com `p-6`.
- Ações do formulário ficam num **rodapé em linha**, nunca em barra flutuante/`sticky`:
  `flex flex-wrap justify-end gap-2 border-t pt-6` com todos os botões à direita
  (`FormFooter` de `src/components/crm/form-footer.tsx`, `DetailActions`, `TabFooter`). Em página
  com card + painel lateral, o rodapé vai abaixo da grade em largura total.
- Escolha múltipla em lista longa (UFs, filiais, campanhas) usa `MultiAutocomplete`
  (`src/components/crm/multi-autocomplete.tsx`): busca tolerante (fuse.js), teclado (↑/↓/Enter/Esc,
  Backspace remove o último), grupos com "Selecionar todas" opcional e os escolhidos como chips
  com "X" **abaixo** do campo. Valores livres (ex.: cidades) usam `ChipInput`
  (`chip-input.tsx`): Enter ou "Adicionar" cria o chip, repetidos ignorados sem acento/caixa,
  colar lista separa, sugestões opcionais. Não use grade de chips como seletor de lista longa;
  chips alternáveis só para poucas opções fixas (ex.: etapas do funil).
- Nível de interesse (0–5) é sempre `InterestFlames` (`src/components/crm/interest-flames.tsx`,
  "foguinhos"; significados em `INTEREST_LABELS`): `size="sm"` em cards e perfis,
  `size="md"` em formulários. Com `onChange` vira botões com prévia ao passar o mouse; clicar na
  chama do nível atual baixa um nível; `disabled` para leitura. Nunca select nem estrelas.
- Assistentes em etapas usam o `WizardStepper` de `src/components/wizard/` (cópia do wizard
  "Gerar contrato" do Smart Desk com as cores da empresa): etapas `{ id, label, icon }`,
  `maxReachable` (como no Smart Desk, todas as etapas ficam livres: passe a última etapa),
  `pending` (alerta com os campos pendentes por etapa, calculados o tempo todo a partir dos
  valores com o schema Zod) e trilha animada. Avançar/voltar não validam; só o envio final exige
  todas as etapas completas. Troca de etapa com `AnimatePresence mode="wait"` (`tabSwap`).
- Abas de página (Configurações, Minha carteira, integrações, sub-abas) usam sempre o
  `PageTabList` (`src/components/ui/page-tab-list.tsx`) com `PAGE_TAB_CLASS_NAME` em cada aba:
  - uma linha só, com rolagem horizontal quando as abas não cabem (nunca quebram linha nem vazam
    da página);
  - a aba ativa (`active`) rola até ficar visível;
  - um degradê animado nas bordas indica que há mais abas para os lados.
  O `IntegrationTabs` já usa o `PageTabList`.
- **Celular (ZC-57)** — regras para nada cortar nem rolar a página na lateral entre 360 e 430 px, sem mudar o
  computador (variantes `max-sm:`/`sm:` ou o ponto de corte de 768 px):
  - **Cabeçalho do `Card`**: abaixo de 640 px o `<header>` tem `max-sm:flex-wrap` e a coluna do título reserva 12rem
    (`max-sm:flex-[1_1_12rem]`): ação larga ("Total possível …", dois botões, "Repetir configuração automática")
    desce para baixo do título em vez de espremer; botão pequeno continua na linha. Contrato em
    `__tests__/components/zaturno/card.test.tsx`.
  - **Seletores segmentados** (`OptionTabs`, `SegmentedField` das integrações): opções que não cabem **rolam na
    horizontal dentro do próprio seletor** (escolha do dono), com degradê nas bordas (`ScrollEdgeFades`) e a opção
    marcada rolando até ficar visível; o rótulo nunca quebra (`min-w-max whitespace-nowrap`) e, onde cabe, as opções
    seguem dividindo a largura (`flex-1`). O `OptionTabs` ganhou uma raiz (`relative min-w-0`) em volta do
    `radiogroup`, e o `className` de quem usa é dividido (`splitOptionTabsClassName`): largura, encolhimento,
    exibição (`hidden md:flex`), grade e margens vão para a raiz, que é o item do layout do pai; altura, alinhamento,
    espaçamento interno e `[&>button]:…` ficam no `radiogroup`. A opção marcada rola pela posição na tela
    (`getBoundingClientRect`), somando só o que falta à rolagem atual. A lógica de bordas é o hook único `useScrollEdges`
    (`src/hooks/`), o mesmo das abas do DS; nos seletores ele rola só a faixa (`stripOnly`), nunca a página.
  - **Todo `<fieldset>` leva `min-w-0`**: por padrão o navegador não o deixa encolher abaixo do conteúdo e ele corta
    a página (editores da Landing e dos Guias).
  - **Linhas com ações à direita** (critério e motivo do Garimpeiro, plano, rotina dos Crons, revisão do lote):
    abaixo de 640 px o texto fica na largura toda (sem `truncate`, que vira `sm:truncate`) e as ações descem para uma
    linha própria (`max-sm:flex-wrap` + `max-sm:w-full`). Alça de arrastar leva `touch-none`.
  - **Tabelas densas viram cards abaixo de 768 px** (usuários, perfis, auditoria): `useMediaQuery(WIDE_LIST_QUERY)`
    (`src/components/crm/wide-list.ts`) escolhe um dos dois — nunca os dois no DOM escondidos por CSS. Com `null`
    (hidratação), fica o esqueleto. Os cards repetem as informações essenciais e as **mesmas** ações e bloqueios
    (peças comuns entre tabela e card), entram com `listItem` e não têm rolagem lateral. Nos testes, mocke
    `@/hooks/useMediaQuery` (o happy-dom simula 1024 px e mostra a tabela).
  - Verificação: o happy-dom não calcula layout; ao mexer nessas telas, meça no navegador (390 e 360 px, menu aberto e
    fechado) `document.documentElement.scrollWidth <= innerWidth`.
- Seção de configuração em card usa o `SectionShell`
  (`src/features/sales-agent/components/settings/SectionShell.tsx`):
  - ações da seção ("Sugerir…", selo "Sugerido pela IA") vão em `action`, **à direita na linha do
    título**, nunca numa linha própria abaixo dele;
  - sem `onSave`, não há rodapé Desfazer/Salvar (seções que gravam cada item na hora).
- Formulário que reinicia com o salvo (`form.reset(saved)` num efeito) depende do **conteúdo** de
  `saved` (serializado) ou de um `saved` estável (`useMemo`), nunca de um objeto montado a cada
  render: com `useFieldArray`, isso entra em loop (React #185) e apaga o que a pessoa digitou.

### Títulos de página

- **Um nome só por tela**: o título da página (`h1`), o caminho do topo e a aba do navegador usam
  o mesmo texto, vindo de `PAGE_TITLES` (`src/features/layout/page-titles.ts`). O `title` dos itens
  de `navigation.ts` (caminho) aponta para `PAGE_TITLES`; o `label` continua o nome curto do menu
  (Funil → "Funil de cotações", Perfis → "Cadastro de perfis", Clientes → "Clientes").
- **Um só `h1` por tela**: o caminho no topo da tela é `nav aria-label="Caminho"` com
  `aria-current="page"`, nunca título; a trilha do `PageHeader` (fora de um CRM) é `nav aria-label="Trilha"`. Tela sem título visível (Atendimento, Início)
  tem `<h1 className="sr-only">` com o texto de `PAGE_TITLES`.
- **Maiúscula só na primeira palavra** e nos nomes próprios ("Trilha de auditoria", "Funil de
  cotações").
- **Aba do navegador "{Título} · Zaturno" em todas as telas** (sem título, só "Zaturno"),
  inclusive Administração e login ("Entrar"): o layout raiz define
  `title.template` (`%s · Zaturno`) e
  cada `page.tsx` declara só o título (`metadata = { title: PAGE_TITLES.x }`), nunca o sufixo.
- **Telas de detalhe** mostram o nome do registro na aba com `useDocumentTitle(nome)`
  (`src/features/layout/hooks/useDocumentTitle.ts`), chamado antes de qualquer `return` antecipado;
  enquanto carrega, vale o título genérico do `metadata` da rota ("Cliente", "Campanha"…). Já
  aplicado em cliente (página e ficha do funil: razão social), cabeçalhos `CampaignPageHeader` e
  `CatalogPageHeader` (o próprio `h1`: "CMP-0004 · {nome}", produto, oferta), template, empresa e
  perfil (nome salvo, não o digitado). Integração usa `generateMetadata` com o nome do catálogo.
- No detalhe, o caminho do topo mostra o título da seção (ex.: "Clientes") como link de volta à lista.

### Caminho no topo da tela (`ShellBreadcrumb`)

- Só dentro de um CRM e fora das telas cheias: **"Zaturno › {CRM} › {página}"** acima do conteúdo
  (Zaturno leva ao hub; o CRM, ao Dashboard; a página é o `title` do item ativo do menu).
- No detalhe, a página vira link de volta à lista (com os filtros) e o `PageHeader` acrescenta a tela de
  origem, quando é outra (ex.: "Campanhas › Campanha CMP-1 › Clientes da campanha"), e o título da tela
  (quando é texto). O `PageHeader` passa a trilha pelo `ShellTrailContext` antes da pintura
  (`useLayoutEffect`), e então não desenha a própria.

## Moldura: barra superior e menu lateral

Uma só moldura (`AppShell`) para os CRMs (`CompanyShell`) e, fora do CRM, o menu único `GlobalShell`
(hub, "Meu perfil" e administração, #12: Início, Empresas e Administração), sobre os tokens do DS. Os componentes de navegação do DS (Shell, SideNavigation, Navbar)
não são usados: não têm barra neutra separada do menu, trilho de ícones nem seletor de áreas.

### Barra superior (`topbar/TopBar.tsx`)

- 64px, neutra (`bg-card`, borda e sombra leve): branca no claro, escura no Escuro. No tema **Claro, fora de
  um CRM** (hub e administração), fica no verde do painel da plataforma, em esquema escuro (`.crm-topbar` em
  `crm.css`); dentro de um CRM continua neutra.
- **Todo logo Zaturno leva à página de apresentação (`/`)**, com ou sem sessão (ZC-9): use `ZaturnoLogoLink`
  (`src/components/brand/`, rótulo "Zaturno CRM: página inicial") — barra superior, topo e rodapé da página de
  apresentação, moldura de entrada e `/termos`/`/privacidade`. O "Início" do menu, "Zaturno ›" no caminho e "Início do
  hub" no seletor continuam em `/inicio`.
- **Fora de um CRM**: logo Zaturno com nome; abaixo de 768px, só o símbolo. Os logos seguem o
  fundo (`ZaturnoLogo tone="auto"`).
- **Dentro de um CRM**: símbolo (leva a `/`) / selo da empresa (`CompanySeal`: logo em fundo branco ou,
  sem logo, o ícone do cadastro na cor da empresa) + seletor de CRM. A página
  atual fica no caminho no topo da tela, não na barra.
- **Seletor de CRM** (`CompanySwitcher`): "Início do hub" e os CRMs da pessoa (do último acessado ao
  mais antigo), cada um como link (Ctrl+clique abre em nova aba; o aviso de alterações não salvas
  intercepta o clique comum). Cada CRM com o ícone na cor da empresa (o logo não entra na lista) e a
  descrição abaixo do nome; o atual com fundo claro da marca e ✓; "Início do hub" com o ícone de grade.
  Busca a partir de 8 CRMs (`SWITCHER_SEARCH_FROM`). Com um CRM só, o nome como texto.
- **Sem busca.** À direita: "Visualizar como" (quem tem o coringa), **notificações**, **ajuda**, um
  divisor vertical e o **menu do usuário**. Notificações e ajuda ainda não existem: `InDevelopmentButton`
  (esmaecido, `aria-disabled`, dica "(em desenvolvimento)", não faz nada).
- **Menu do usuário** (`UserMenu`): avatar, nome e cargos (estes a partir de 768px); ao abrir, nome e
  e-mail, **Tema** (Claro/Escuro em `menuitemradio` com `aria-checked`, sob o rótulo "Tema"; escolher troca
  na hora e o menu **continua aberto**, ZC-18), **Meu perfil** (`/perfil`), **Administração** (a primeira tela dela
  que a pessoa acessa, `adminHomeHref`; some sem acesso), a versão do sistema (`APP_VERSION`) e **Sair**, o único
  Sair do sistema.
  - **Pendente de conferência visual por uma pessoa (ZC-18)**: os testes (happy-dom) só provam papéis,
    `aria-checked`, atributos do `<html>` e cookie, sem olhar a tela. Falta conferir, nos temas Claro e
    Escuro: o menu do avatar aberto em 320 px e em telas baixas (altura com o grupo Tema e largura `w-64` cabendo na
    janela, rolagem do Radix se faltar altura); o fim do menu lateral no celular, agora sem rodapé (respiro abaixo
    do último item); e o trilho recolhido no computador, só com "Expandir menu" no rodapé.
- Abaixo de 1024px, o botão à esquerda abre o menu lateral.

### Menu lateral (`AppSidebar`)

- **Áreas** (`COMPANY_AREAS` + `area` de cada seção em `navigation.ts`): Vendas (Meu dia, Dashboard,
  Minha carteira, Tarefas, Agenda, Funil, Visitas, Atendimento) · Marketing (Campanhas, Ofertas e a seção Agente
  Classificador) · Gestão (Carteiras) · Cadastros (Produtos, Estoque, Clientes) · Empresa (Configurações).
  Seletor no topo (`SidebarAreaSwitcher`: barra de botões com `aria-pressed`, setas/Home/End): mostra só as seções da área; some
  com menos de duas áreas visíveis (`visibleAreas`); a área da página aberta fica selecionada; escolher
  outra só troca o menu (lembrada em `crm-sidebar-area-{parte}`). Expandido: "ÁREA", os ícones de
  largura fixa numa faixa mais escura (`--crm-side-well`; a escolhida na cor da marca) e o nome da área
  escolhida embaixo; no trilho, só os ícones empilhados. O nome de cada área vai na dica. Permissões dos
  itens: as de antes.
- **Seções**: título em caixa-alta que recolhe/expande (200 ms), com a **soma dos contadores** quando
  recolhida; recolhidas lembradas por parte do sistema (`crm-sidebar-closed-sections-{company|hub|admin}`);
  a seção da página atual sempre abre. No trilho, viram divisores (`role="group"`).
- **Itens**: ícone 20px, rótulo 14px; hover clareia e desliza 4px; **um só ativo** (`activeItem`: o de
  caminho mais longo), na cor da marca. **Contadores** (leads novos no Funil, conversas não lidas no
  Atendimento) em pílula vermelha com "99+" e texto para leitor de tela; no trilho, ponto vermelho.
- **Trilho**: "Recolher menu"/"Expandir menu" no rodapé (só no computador) alterna 240px ↔ 64px. A escolha
  fica no cookie `crm-sidebar-collapsed`, lido no layout raiz (`SidebarPreferenceProvider`): a página já
  abre no estado certo. O Atendimento recolhe ao entrar e devolve ao sair, sem mudar a escolha.
- **Rodapé**: só "Recolher menu"/"Expandir menu", no computador; no celular o menu lateral não tem rodapé. O
  tema fica no menu do usuário (ver "Tema de cada pessoa").
- **Cores** (`.crm-sidebar` em `src/styles/zaturno/crm.css`, pelo `data-theme-mode` do `<html>`; só Claro e
  Escuro desde a ZC-79): Claro = no hub e na administração, o verde do painel da plataforma com o item ativo no
  neon e texto escuro; dentro de um CRM, tom escuro da cor da empresa com o item ativo na cor dela; Escuro = neutro
  escuro, com o item ativo na cor da marca. No tema Claro, dentro de um CRM, vale o
  fundo escolhido no cadastro (`data-menu` no layout): Marca, Escuro (neutro escuro) ou Claro
  (neutro claro, item ativo em tom claro da marca com o texto na cor dela).
- **Hub**: Início · Empresas (ZC-22; um item por CRM, com o logo dele ou, sem logo, o ícone do cadastro) · Grupo › Administração (só com acesso a alguma tela dela).
  **Administração**: Empresas, Usuários, Perfis, Integrações e Auditoria.
- **Carregando permissões**: 6 linhas de esqueleto com `aria-busy` + "Carregando menu".
- **Gaveta (< 1024px)**: 240px sobre o conteúdo com fundo escurecido; o menu do computador só existe
  acima de 1024px (CSS, sem piscar no celular). Botão com `aria-expanded`/`aria-controls`; ao abrir,
  foco no primeiro link e o resto da tela (barra inclusive) `inert`; fecha com Esc, fundo, "Fechar
  menu" (foco volta ao botão), ao escolher um item (`useDrawerFocus`) e **a cada troca de rota** (ZC-59, como
  no Opex: o voltar do aparelho com a gaveta aberta volta a tela e fecha a gaveta; links fora do menu também a
  fecham). A gaveta não entra no histórico.
- **Acessibilidade**: `nav` com nome por parte ("Menu principal", "Menu da administração", "Menu do
  início"); foco visível só por teclado (`SIDEBAR_FOCUS_RING`, na cor `--crm-side-focus`); "Pular para o
  conteúdo" é o primeiro link (`#main-content` no `<main>`).
- Testes: `__tests__/features/layout/{navigation,app-sidebar,app-shell-header,app-shell-drawer,company-switcher}.test.*`.

## Elementos destacáveis (`data-guide`, ZC-24)

- Elemento que vale destaque nos guias de primeiros passos ou pelo agente assistente leva `data-guide="<id>"`, sempre
  pelo helper `guideTarget(id)` (`src/features/guides/catalog/targets.ts`), e tem entrada no catálogo de elementos
  (`id`, tela, caminho legível "Dashboard › aba Resultados", permissões e o `abridor` quando ele fica escondido atrás
  de aba, seção ou menu). Itens do menu, áreas, seções, o botão do menu no celular e o FAB do assistente já vêm
  marcados pela moldura; abas de barras próprias recebem o `guide` pela definição da aba (`TabItem.guide`).
- Marque o elemento que a pessoa reconhece (a aba, o botão, o bloco inteiro), nunca um envoltório invisível. O realce
  é uma camada `pointer-events: none` sem máscara: não crie overlay, `inert` ou trava de rolagem para "apontar" algo.
- Tela nova logada entra no catálogo de rotas (`catalog/routes.ts`); os testes de catálogo falham sem isso. Regras em
  `modules/guides.md`.

## Estados obrigatórios

Toda tela ou bloco que carrega dados trata:

- **Carregando**: skeleton no formato do conteúdo (operações acima de 200 ms);
- **Vazio**: ícone + texto descritivo + ação pertinente;
- **Erro**: mensagem pt-BR acionável + "Tentar novamente";
- **Em desenvolvimento**: recursos fora do escopo exibidos sem dados simulados nem controles que
  pareçam funcionar.

Ações críticas (excluir, disparar/abortar campanha, alterar dados da empresa) exigem diálogo de
confirmação explícita (`AlertDialog`).

## Animações (Framer Motion)

A experiência do usuário é prioridade. Anime **sempre que adequado** e **sempre com
`framer-motion`**.

```tsx
import { AnimatePresence, motion } from 'framer-motion';

<AnimatePresence mode="wait">
  <motion.div
    key={activeTab}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.2 }}
  >
    {content}
  </motion.div>
</AnimatePresence>
```

Onde animar:

- entrada/saída de elementos, diálogos, drawers, popovers (`AnimatePresence`);
- troca de abas e etapas de assistentes (`mode="wait"`);
- listas que ganham, perdem ou reordenam itens (funil, conversas, filas);
- feedback de sucesso/erro/carregamento de ações;
- números e contadores (componente `AnimatedNumber`, no padrão do Smart Desk);
- reordenação (`Reorder.Group`/`Reorder.Item`) e arrastar e soltar (dnd-kit + `motion`).

Regras:

- Duração curta (≈150–300 ms); nunca bloquear a interação nem atrasar a exibição de dados.
- Respeitar movimento reduzido: `MotionConfig reducedMotion="user"` no layout raiz e
  `useReducedMotion` quando a animação for essencial à compreensão.
- Não animar com CSS/JS manual nem com outra biblioteca quando o Framer Motion atende; hover e foco
  triviais podem usar classes Tailwind (`transition-colors`).
- `layout`/`layoutId` com parcimônia: no Smart Desk já causaram tela em branco em páginas com
  muitos elementos ou portais. Teste a tela real antes de adotar.
- Grade com colunas pela largura (`CatalogCardGrid`): meça antes da primeira pintura
  (`useLayoutEffect`) e só então renderize os cards. Começar com 1 coluna e trocar depois faz o
  `layout` deslizar um card por cima do outro. Com movimento reduzido, os cards aparecem
  direto (`initial={false}`), sem nem o fade.
- Resposta otimista: mutações de efeito imediato atualizam o cache do TanStack Query antes da
  resposta; em falha, revertem com animação e mostram toast.

### Kanban (funil)

- Arrastar e soltar com `@dnd-kit/core` + `@dnd-kit/sortable`; o card acompanha o cursor
  (`DragOverlay`) e as demais cartas abrem espaço com animação.
- Soltar dispara mutação otimista; o card assenta na nova posição em menos de 0,3 s.
- Mudanças feitas por outros usuários chegam por tempo real (Pusher) e reposicionam o card com
  animação.
- Colunas com muitos cards usam virtualização (TanStack Virtual) sem perder a animação de entrada.

### Testes de componentes animados

Mock de `framer-motion` com `Proxy` passthrough, como no Smart Desk:

```ts
vi.mock('framer-motion', () => {
  const motion = new Proxy({}, {
    get: (_, tag: string) => ({ children, ...props }: Record<string, unknown>) =>
      React.createElement(tag, stripMotionProps(props), children as React.ReactNode),
  });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    MotionConfig: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => false,
  };
});
```

(`stripMotionProps` remove `initial`, `animate`, `exit`, `transition`, `layout` etc. antes de
repassar ao elemento DOM.)

## Gráficos (recharts via Chart do shadcn)

- Base: `src/components/ui/chart.tsx` (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`,
  `ChartLegend`). O tooltip é obrigatório em todo gráfico e segue o padrão: título, cor + série +
  valor formatado em pt-BR (`valueFormatter`) e uma linha de contexto (`footer`: %, origem, o que
  fazer). Não desenhe gráfico em SVG à mão.
- Componentes prontos do dashboard em `src/features/dashboard/components/charts/`: `BarsChart`
  (colunas ou barras deitadas, empilhadas, cor por barra), `DonutChart` (pizza/rosca com legenda e
  %), `FunnelSteps`, `TrendLineChart` (atual × ano anterior, lacuna = sem dado), `DailyComboChart`,
  `GaugeChart`, `ProgressRing`, `LollipopChart`, `RankedBarsCard`. Reutilize-os antes de criar outro.
- Listas longas (ex.: filiais) usam `RankedBarsCard`: ordena por valor (sem dado no fim), mostra
  as 8 maiores no card e "Ver todas (N)" abre o gráfico completo num diálogo com rolagem interna —
  o card não estica a linha. Colunas com mais de 6 itens inclinam os nomes do eixo (nome inteiro
  no tooltip).
- Número sobreposto ao centro (rosca, medidor, anel) fica atrás do tooltip: `wrapperStyle=
  {TOOLTIP_ON_TOP}` no tooltip e `z-0` no número.
- A tabela oculta fica num contêiner `relative` (e o `<main>` do `AppShell` é `relative`):
  elemento absoluto sem ancestral posicionado ia para o fim da página e fazia o layout inteiro
  rolar além do conteúdo.
- Cores: `chartColor(n)` = `var(--chart-n)`, a paleta da empresa, sempre gerada da cor da marca
  (`lib/companies/chart-palette.ts`, aplicada pela página do dashboard; não é configurável). Etapas do funil usam `stageColor` (cores do sistema); significados fixos
  (erro, alerta, status de campanha) usam cores semânticas. Nunca cor de marca fixa no código.
- Animação das séries: a do recharts via `useChartAnimation()` (no máximo 300 ms, desligada com
  movimento reduzido) — exceção registrada no AGENTS.md. Blocos (`Section`) e cards
  (`IndicatorCard`) entram com Framer Motion.
- Gráfico cujo recharts **esconde os valores enquanto anima** (ex.: `Funnel` com `LabelList`, que
  ainda reinicia a animação a cada medida do contêiner) desliga a animação do desenho e entra o bloco
  com Framer Motion (`FunnelSteps`, 0,3 s): o valor aparece junto com a entrada.
- Acessibilidade e testes: cada gráfico tem `role="img"` + `aria-label` e uma tabela oculta
  (`ChartDataTable`, linhas com `data-barra`) com os mesmos números — `sr-only` no contêiner e
  nome em `aria-label`, nunca `<caption>` (o navegador desenha o caption fora da tabela oculta e
  ele aparece flutuando); os testes leem essa tabela e
  o `ChartTooltipContent` direto (o ambiente de DOM dos testes não mede o `ResponsiveContainer`).
- Sem dado é lacuna (`null`), nunca zero.

## Formulários

- react-hook-form + `zodResolver` com **o mesmo schema Zod** usado na API.
- Validação em tempo real (`mode: 'onChange'` ou `'onTouched'`), mensagens pt-BR abaixo do campo.
- **Telefone brasileiro** (celular, fixo, WhatsApp) usa `PhoneInput` (`src/components/crm/phone-input.tsx`)
  com `{...register(campo)}`: máscara ao digitar e ao colar (`maskPhoneBR`, `src/lib/phone-mask.ts`),
  `(43) 90000-0001`/`(41) 3333-0000`, mantendo o cursor. Texto iniciado por `+` ou `0` fica sem
  máscara. A normalização para E.164 continua no schema.
- Botão de envio mostra estado de carregamento e fica desabilitado durante o envio; resultado via
  toast do sonner.
- **Assistente por etapas**: "Próximo" e "Enviar" são botões distintos (`key` diferente) e o
  "Próximo" chama `event.preventDefault()`. Um único botão que troca de `type="button"` para
  `"submit"` ao avançar para a última etapa envia o formulário no meio do clique (o cliente era
  cadastrado ao abrir a aba Contatos). Ver `ClientFormDialog` e `UserFormDialog`.

### Padrão único de erro

Vale para todos os formulários (páginas e modais). Não crie outro componente de mensagem de erro.

- **Campo:** `Field` de `src/components/crm/field.tsx` (`id`, `label`, `error`, `hint`,
  `className`, `labelClassName`). O controle com o **mesmo `id`** do rótulo herda
  `aria-invalid` e `aria-describedby` (mensagem ou dica). O leitor de tela lê o rótulo, o estado
  inválido e a mensagem. Herdam: `Input`, `Textarea`, `SelectTrigger`, `DatePicker`, `TimePicker`,
  `DateRangeCalendar`, `Combobox`, `MultiAutocomplete`, `ChipInput` e quem usa `Input` por dentro
  (`MoneyInput`, `NumberInput`, `PhoneInput`). Um `aria-invalid={false}` no controle não apaga o erro do campo.
- **Borda vermelha:** os controles base pintam a borda com `aria-invalid` (`INVALID_CONTROL`). O
  botão `outline` também, para gatilhos de seletores. Grupo sem controle nativo (chips, listas,
  árvore de permissões) usa `data-invalid="true"` e `INVALID_RING`.
- **Mensagem:** `FieldMessage` (animada com Framer Motion, `role="alert"`). O `Field` já a usa. Use
  direto só quando não houver rótulo, e marque o controle com `aria-invalid`. O `FormMessage` do
  shadcn também a usa.
- **Foco no primeiro erro:** `useErrorFocus()` (`src/hooks`) devolve `ref` (no `<form>` ou no
  contêiner) e `focusError`. Chame `focusError` no `onInvalid` do `handleSubmit`, depois de um
  `trigger` que falhou ("Próximo" de assistente) e depois de aplicar erros do servidor. Ele foca
  o primeiro `[aria-invalid="true"]`/`[data-invalid="true"]` **na ordem da tela** e rola até ele
  (sem animação com movimento reduzido). Como espera o campo aparecer, funciona depois de uma
  troca de aba animada (`src/lib/forms/focus-first-error.ts`).
- **Corrigir tira o erro na hora:** `mode: "onChange"`.
- **Erro que o servidor só descobre ao salvar e que é de um campo** (ex.: SKU duplicado):
  - no servidor, `fieldDomainError(status, mensagem, código, campo)` (`src/lib/auth/company-route.ts`)
    devolve `details.fieldErrors: [{ field, reason }]`;
  - no cliente, `applyServerFieldErrors(form.setError, error, camposDoFormulário)`
    (`src/lib/forms/server-errors.ts`) põe a mensagem no campo e depois chama `focusError()`;
  - a mutação não mostra toast quando `isFieldError(error)`.
  - O toast de erro fica só para falhas que não são de um campo (queda de conexão, 500).
  - Hoje apontam campo: `SKU_TAKEN` → `sku`; `INVALID_BRANCH` → `filialId` e
    `INVALID_SELLER` → `vendedorId` (cliente e lead temporário).
- **Sem balão do navegador:** todo `<form>` tem `noValidate` (o teste
  `__tests__/components/forms-novalidate.test.ts` confere). Limites (`min`, `max`, obrigatório) são
  conferidos pelo schema Zod e mostrados no campo. Exemplo: desconto em % sem `min`/`max` nativos;
  o schema mostra "O desconto em % deve estar entre 0 e 100".

### Modais de cadastro com abas

Vale para Novo/Editar cliente, Cadastrar/Editar usuário e qualquer cadastro em abas
(com o `Tabs` do DS e `hasError`; o hook `useFormTabErrors` fica em `src/components/crm/form-tab-errors.ts`):

- **Altura:** `DialogContent` com `TABBED_FORM_DIALOG_CLASS`, a mesma altura em todas as abas
  (`min(90vh, 44rem)`).
- **Partes fixas:** cabeçalho, abas e rodapé são `shrink-0`; só o meio
  (`min-h-0 flex-1 overflow-y-auto`) rola.
- **Abas:** o item com `hasError` (`Tabs` do DS) ou o `FormTabTrigger` com `hasError` mostra um ponto vermelho animado ao lado do nome. O
  nome da aba não muda; o leitor de tela ouve "Com erro" como descrição.
- **Abrir a aba com erro:** `useFormTabErrors({ errors, submitCount, tabsWithErrors, activeTab,
  setActiveTab, focusError })` devolve as abas com erro (para os pontos). A cada envio que falhou,
  abre a primeira aba com erro (se a atual não tiver) e foca o primeiro campo com erro. Usado por
  `ClientFormDialog`, `UserFormDialog` e `RoleForm`.

### Alterações não salvas

- **Aviso único**: `UnsavedChangesDialog` (`src/components/feedback/`), título "Descartar as
  alterações?" e texto "O que você preencheu será perdido." fixos; botões **Descartar** e
  **Continuar editando** e, quando a tela passa `onSave`, um terceiro com o rótulo da tela
  ("Salvar e continuar", "Salvar rascunho e sair"). `children` mostra conteúdo acima dos botões
  (ex.: nome da campanha); `saving` trava tudo. Usado por cotação, assistente de proposta, modelos
  de proposta, abas de integração (`IntegrationTabs`: Agente Atendente, IA, Storage S3), produto,
  oferta e campanha. Não monte outro aviso de descarte.
- **Página com formulário** (sair da tela, não só fechar um modal): `useUnsavedChangesGuard({
  dirty, enabled, onDiscard, onSave })` (`src/features/layout/hooks/`). Devolve `guard(action)` para
  ações da própria tela (trocar de aba, "Cancelar") e `dialog` para o `UnsavedChangesDialog`. Com
  `dirty` (normalmente `formState.isDirty`; voltar ao valor original não conta) e `enabled`
  (desligado em leitura), ele intercepta: cliques em links internos (captura no `document`: menu
  lateral, seta de voltar, links do seletor de empresa; ignora nova aba/modificadores/`_blank`/
  download/outra origem/mesma URL — `utils/guard-link.ts`), navegação por código que passe por
  `useGuardedNavigation().navigate(() => router.push(...))` (ex.: `CompanySwitcher`; registro no
  `NavigationGuardProvider` do `AppShell`), o voltar do navegador (sentinela: a mesma URL é
  empilhada uma vez no histórico quando surge a alteração; o voltar a consome e abre o aviso) e
  fechar/recarregar a aba (`beforeunload`, aviso nativo).
- **A sentinela só existe enquanto há alteração** (ZC-59): a tela que fica limpa sem sair (salvou e ficou,
  desfez a edição) a tira do histórico na hora, sem aviso — senão um toque no voltar "não faz nada". Quem
  reescreve a entrada atual chama `settle(acao)` (do retorno do hook ou de `useNavigationGuardRegistry()`): tira
  a sentinela (esperando a remoção em curso) e só então roda a ação. Usam: a troca de aba (`useTabRoute`) e os
  `router.replace` depois de salvar (produto e oferta novos → o item, campanha, troca de endereço do curso) —
  sem isso o `replace` cairia na sentinela e o voltar reabriria o formulário "novo".
- `onSave` devolve `Promise<boolean>`: `false` (validação ou servidor) fecha o aviso e mantém a
  pessoa na tela com os erros; `true` segue para o destino. No cadastro, o salvar do aviso não
  redireciona para o item criado. `onDiscard` volta aos valores salvos (`form.reset`).
- `router.replace`/`push` feitos pelo próprio fluxo depois de salvar, excluir ou submeter não passam
  pelo aviso (os `replace` passam por `settle`). Modais com formulário (cotação, proposta) continuam com o próprio estado de
  descarte ao fechar, usando o mesmo `UnsavedChangesDialog`.
- Testes: link com `next/link` na árvore + `fireEvent.click`; depois de digitar, espere o estado
  sujo (`await act(async () => {})` ou o botão Salvar habilitar) antes de clicar.

### Layout: campos ocupam toda a largura disponível

Regra obrigatória em diálogos, abas, cards e passos de assistente:

- Nenhum campo, seletor (`Select`, `OptionTabs`, date picker) ou grupo de campos termina antes do fim
  da linha. Não limite campos com `max-w-*` ou `w-[...]` dentro de formulário.
- Grades de 2 colunas usam as constantes de `src/components/crm/form-grid.ts` — `FORM_GRID`
  (`gap-4`), `FORM_GRID_COMPACT` (`gap-3`, listas dinâmicas) e `FORM_GRID_WIDE` (`gap-5`,
  integrações). Elas fazem o último campo de uma quantidade ímpar ocupar a linha inteira, o que
  cobre campos condicionais (ex.: Nome fantasia só em pessoa jurídica; Filial só quando a empresa
  tem filiais) e listas com quantidade variável (variáveis de template, parâmetros de API).
  Todas as grades declaram `grid-cols-1` também no celular: a coluna única é
  `minmax(0, 1fr)`, e não a coluna implícita `auto`, que nunca fica menor que o `min-content`
  do conteúdo. Um texto longo não alarga a grade (e o diálogo em volta). Abaixo de `sm`, um campo
  por linha; a partir de `sm`, o `grid-cols-2`/`grid-cols-3` do Tailwind 4 já usa
  `minmax(0, 1fr)`.
- Linha com exatamente 3 campos curtos usa `FORM_GRID_3` (`sm:grid-cols-3`; ex.: SKU | Unidade |
  Preço no produto, abaixo de Nome | Categoria em `FORM_GRID`). Nunca deixe um campo sozinho em
  meia linha para "completar" a grade de 2 colunas.
- Campo curto fixo é permitido só ao lado de outro que estica, completando a linha
  (ex.: `grid-cols-[1fr_96px]` para Cidade + UF), sem limitar a largura do conjunto.
- Campo ou lista que mostra texto de tamanho livre (nome de cliente, razão social) dentro de
  formulário ou diálogo não pode impor largura ao modal: o contêiner recebe `min-w-0` +
  `contain-inline-size` e o texto usa `truncate` com `min-w-0`/`flex-1` e o valor completo em
  `title`. `ClientSearchPicker` (`features/clients/components/picker/`) e `ClientField`
  (`src/features/agenda/components/ClientField.tsx`) já fazem isso, então quem os usa não precisa
  repetir a contenção. O `truncate` sozinho **não** impede o vazamento: ele corta a pintura, mas o
  texto sem quebra continua contando inteiro no `min-content` dos ancestrais e alarga o `grid` do
  `DialogContent`. Texto que precisa aparecer inteiro (ex.: "Cliente escolhido", título com nome do
  lead) usa `wrap-anywhere` para quebrar em vez de alargar. Cuidado com `DialogContent` com
  `overflow-hidden`: conteúdo mais largo que o modal não só é cortado — o `autoFocus` de um campo
  rola o container para o lado e esconde o começo dos campos.
- Escolha única numa lista pequena (2–4 opções) usa `OptionTabs` (`src/components/crm/option-tabs.tsx`),
  que ocupa a largura toda — nunca chips do tamanho do texto. Em linhas de tabela/lista (ex.: item da
  oferta) use `size="xs"` com rótulos curtos e o texto completo em `title` de cada opção (vira dica
  e nome acessível), para o seletor e o campo (`h-8`) caberem na mesma linha do item.
- Escolha de **um** item numa lista grande ou rica (produto, oferta, item de oferta) usa
  `SearchPicker` (`crm/search-picker.tsx`) em vez de `Select`: popover com busca (local fuse.js por
  `searchKeys` ou no servidor por `onSearchChange`), opções com foto/preço via `renderItem`, ↑/↓ +
  Enter, opções bloqueadas com motivo (`disabledReason`) e entrada/saída animadas. `Select` fica para
  listas curtas e simples.
- **Período** (início e fim) num formulário usa um só `DateRangeCalendar`
  (`crm/date-range-calendar.tsx`), nunca dois `DatePicker`; o `PresetDateRangeFilter` é só para
  filtros de lista.
- **Valores em R$** usam `MoneyInput` (`crm/money-input.tsx`, digitação bancária do Smart Desk,
  `formatNumberBR`/`parseBankingInputBR` de `src/lib/format.ts`); nunca `type="number"` para dinheiro.
  Edição (`crm/use-banking-input.ts`): ao entrar no campo (clique ou Tab) o valor vem
  selecionado; digitar sobre a seleção substitui só o selecionado (tudo selecionado: a contagem
  recomeça, "1" = 0,01); sem seleção, o dígito entra no cursor e o cursor fica no lugar após a
  reformatação (`applyBankingEdit`/`caretFromRightDigits`); Backspace/Delete sobre tudo = 0,00;
  colar lê o valor em reais (`parsePastedAmountBR`: "4.363,90", "4363,90", "4363.90", "R$ 4.363,90",
  "4363"; ponto seguido de 3 dígitos é milhar); letras e sinais não entram e mostram abaixo do campo
  o aviso `RejectedInputHint` ("Use só números: sinal de menos e letras não são aceitos.", animado,
  `role="status"`), que some na próxima edição válida ou ao sair do campo — vírgula, ponto, setas e
  atalhos não avisam; o aviso não é erro (não marca o campo nem impede salvar). O `NumberInput` faz o
  mesmo. Limite de 15 dígitos. Vale para todos os usos (preços, ofertas, cotações, metas, campo Moeda do cliente).
  **Valor opcional em que vazio ≠ 0** (ex.: condição de pagamento sem preço na aba Preços do produto,
  campo Moeda não obrigatório): `<MoneyInput allowEmpty value={number | null} onChange={(v: number | null) => …} />`.
  `null` aparece vazio; apagar todos os dígitos (Backspace/Delete, `onChange` nativo sem dígitos ou colar
  texto sem número sobre tudo selecionado) devolve `null`; digitar 0 continua sendo 0 (quem decide se 0
  vale é o schema); `min` não marca o campo vazio como inválido. Sem a prop, nada muda: `null` aparece
  0,00 e apagar tudo = 0. Não crie outra versão do campo nem altere `use-banking-input.ts` por feature.
- **Liga/desliga** em formulário usa `ToggleCard`/`FormToggleCard` (`crm/toggle-card.tsx`, cópia do
  card "Status do Usuário" do `UserFormDialog` do Smart Desk): rótulo + descrição à esquerda;
  situação ("Ativo"/"Inativo", configurável por `onLabel`/`offLabel`) + `Switch` à direita. Nunca
  checkbox para liga/desliga.
- Fora da regra: largura do `DialogContent`/`SheetContent`, barras de filtros de lista
  (`ListFilters`/`FilterGroup`), tabelas, dashboards e cards de escolha.

## Filtros persistidos na URL

Listas filtráveis usam um hook `useUrlFilters` no padrão do Smart Desk: a query string é a fonte
única do estado compartilhável.

- `useSyncExternalStore` + `URLSearchParams` + `history.replaceState` + `popstate` (sem
  `useSearchParams`, evitando Suspense bailout).
- Texto serializado direto; arrays separados por vírgula; valores iguais ao default são omitidos.
- Alterar filtros substitui a entrada do histórico; voltar para a rota restaura os filtros.
- Parâmetros alheios ao schema, `history.state` e hash são preservados.
- Cada tela declara schema e defaults tipados no dono do estado, não no componente visual.
- Paginação, modais e buscas internas de popovers não fazem parte do contrato.
- **Dois módulos, por causa da fronteira cliente/servidor**: os codecs (`urlFilterCodecs`), os tipos e
  `parseUrlFilters`/`serializeUrlFilters`/`serializeAllUrlFilters` vivem em
  `src/features/cadastros/url-filters.ts`, **sem `"use client"**; o hook e `clearUrlFilters` ficam em
  `src/features/cadastros/hooks/useUrlFilters.ts` (`"use client"`), que reexporta os símbolos puros para
  quem já importava de lá. Os arquivos `*-filters.ts` (schema da tela) importam do módulo **puro**:
  eles também são lidos pelo servidor (o catálogo de rotas dos guias, ZC-24). Importar de um módulo
  `"use client"` a partir do servidor vira referência de cliente e quebra o build em "Collecting page
  data" (`urlFilterCodecs.string is not a function`). O teste
  `__tests__/app/client-bundle-boundary.test.ts` barra arquivo sem `"use client"` importando o módulo
  do hook.

### Filtro de período (janela de datas)

Todo filtro ou componente de janela de data (de/até) usa o `PresetDateRangeFilter`
(`src/components/crm/preset-date-range-filter.tsx`), cópia do filtro "Data Disparo" das notificações
do Smart Desk, dentro de um `FilterGroup`. Não use pares de `<input type="date">` nem seletores
próprios.

- Botão `h-10` com o período ("Desde dd/MM/yyyy", "Até …", "dd/MM/yyyy - dd/MM/yyyy" ou o
  `emptyLabel`), destacado na cor da empresa quando há valor.
- Popover: "Período personalizado" com o `DateRangeCalendar` (`date-range-calendar.tsx`, cópia do
  `DeliveryDateRangePicker`: 1º clique = início, 2º = fim e fecha, clicar antes do início inverte,
  prévia ao passar o mouse) + "Atalhos" + "Limpar período".
- Atalhos: padrão Hoje, Última semana, Último mês (`DEFAULT_DATE_PRESETS`). Para personalizar
  numa tela, passe `presets` montado com `DATE_PRESET.today|week|month` e `lastDaysPreset(n,
  rótulo?)`, ou um `DatePreset { key, label, icon, getRange }` próprio; `presets={[]}` esconde a
  seção (ex.: Dashboard, cujos botões de período já são os atalhos).
- Valor `{ startDate, endDate }` em `yyyy-MM-dd` (vazio = `""`), gravado na URL como `de`/`ate`.
- O `Calendar` (`calendar.tsx`) marca a seleção com `primary` (cor da empresa), nunca cor fixa.

Usam: Funil (Última movimentação), Ofertas (Período de vigência), Campanhas (Período de criação),
Auditoria (Período) e Dashboard (período Personalizado).

### Regra única de busca das listas

Toda busca de lista (Funil, Campanhas, Produtos, Ofertas, Clientes, Atendimento, Nova conversa e
Administração) segue a mesma regra, com os helpers de `src/lib/text/search.ts`:

- **Acento e maiúsculas ignorados**: no Mongo, `accentInsensitivePattern` (`$regex` + `i`) ou o campo
  `busca` normalizado (clientes); em memória, `normalizeText`/`matchesSearch`; listas com fuse.js
  usam `ignoreDiacritics: true`. A busca interna do `CadastroMultiSelect` também ignora acento.
- **Código parcial a partir de 2 caracteres** (`MIN_CODE_SEARCH`); com 1 caractere, só no nome
  (`matchesSearch(termo, nome, ...códigos)`).
- **Telefone a partir de 4 dígitos** (`phoneDigits`): só quando o termo é telefone (dígitos com
  espaço, parênteses, traço, ponto ou `+`); casa por trecho nos números gravados só com dígitos
  (celular e fixo), então "(11) 99999-0001", "5511999990001" e "99999" encontram o mesmo contato.
- Os campos pesquisados continuam os que o placeholder indica, e a busca sem resultado mostra o estado
  vazio da tela.

### Componentes de filtro (cópia do Smart Desk)

- `ListFilters` (`src/features/cadastros/components/ListFilters.tsx`) é o wrapper genérico: cartão
  `CadastroFilterCard` ("Filtros" + contador "N REGISTROS": milhar com ponto pt-BR, "1 REGISTRO"
  no singular, oculto com 0), busca compartilhada que ocupa o espaço
  disponível (`FilterGroup` `flex-[2] min-w-[200px]`, espera de 500 ms), os filtros próprios da
  página como `children` e o botão Limpar no fim. **As linhas sempre quebram** (`flex-wrap`, nunca
  `flex-nowrap`): o filtro que não cabe desce para a linha de baixo e o cartão cresce em altura;
  nada é cortado nem faz a área principal rolar na horizontal (nem com Tab). Abaixo de 768 px o
  `FilterGroup` ocupa a linha inteira (`max-md:basis-full max-md:min-w-0`): um filtro por linha.
- **Ordenar e Exibir** não são filtros: vão na prop `display` do `ListFilters`
  (`{ sort?, view? }`), renderizada pelo `ListDisplayControls` numa linha própria, sempre a
  última do cartão (depois de `secondary` e `extra`), com separador. No desktop, `OptionTabs` com
  todas as opções; no celular, Ordenar vira o `Select` do DS (rótulo "Ordenar" acima, nome acessível "Ordenar por") e Exibir continua em
  `OptionTabs`. Ordenar entra e sai animado (Framer Motion). O Limpar não mexe nessa linha. Usam:
  Produtos (Nome, Menor preço, Maior preço, Recentes · Cards/Lista) e Funil (Ordenar só no
  Kanban · Kanban/Lista).
- Filtros de campos personalizados usam `CustomFieldFilterGroups`
  (`src/features/custom-fields/components/filters/`), com largura mínima pelo tipo do controle
  (`customFieldFilterGroupClass`: sim/não e preenchido 240 px, faixa numérica 220 px, data 200 px,
  lista 180 px), para nenhum filtro cortar o próprio texto.
- Cada lista estende o wrapper num componente `*Filters` com seus `FilterGroup`s (`flex-1
  min-w-[150px..180px]`, `CadastroMultiSelect`) e mantém schema/defaults e a função pura de
  filtragem em `utils/*-filters.ts` (ex.: `UserFilters` = Perfis, Empresas, Status;
  `CompanyFilters` = Status).
- Busca solta no cabeçalho, com largura fixa, não é usada.
- `CadastroHeader` (`src/features/cadastros/components/CadastroHeader.tsx`): linha 1 = título à
  esquerda e ações à direita (`children` e/ou `actionLabel`+`onAction`); linha 2 = descrição. Passe
  os botões direto como `children` (cada um com sua condição de permissão), sem wrapper próprio —
  o componente agrupa (`flex-wrap`, `gap-2`) e não renderiza o grupo se nada sobrar. Em telas
  estreitas as ações descem para baixo do título, antes da descrição.

**Regra: toda tela de listagem usa este padrão** — `CadastroHeader` (título, descrição e ações à
direita, como "Novo"/importar/atalhos da tela) + `*Filters` sobre `ListFilters`, com `onClear`
ligado ao `resetFilters` do `useUrlFilters` e `total` no contador "N REGISTROS". Nada de barras
próprias (inputs `h-8`, chips de status, contador ou busca no cabeçalho). Seleções múltiplas usam
`CadastroMultiSelect`; escolha única pequena (sim/todos) usa `OptionTabs` (`h-10`) dentro de um
`FilterGroup`; ordenação e forma de exibição vão na prop `display`. Telas com muitos filtros usam a prop `secondary` do `ListFilters` (uma
segunda linha no mesmo cartão). Seguem o padrão: Usuários, Clientes, Empresas, Auditoria, Funil,
Ofertas e Campanhas. **Exceção única: o Atendimento** (`/[slug]/atendimento`), cujo visual é
inspirado no WhatsApp.

## Listas grandes e busca

- Mais de 50 itens: virtualização com `@tanstack/react-virtual`.
- Busca local tolerante a erro de digitação: `fuse.js`.
- Paginação infinita com `useInfiniteQuery` + `IntersectionObserver` em sentinela, quando a lista
  vem do servidor.

## Importação de planilhas

Padrão da importação de fretes do Smart Desk:

1. Botão "Baixar modelo" (planilha gerada com `xlsx`).
2. Upload com `react-dropzone` (arrastar ou selecionar).
3. Prévia com cada linha classificada: **nova**, **atualização** ou **erro** (com o motivo).
4. Confirmação grava apenas as linhas válidas; resultado com totais (criadas, atualizadas,
   recusadas) e auditoria.
5. Importar é permissão própria, distinta da edição.

## Responsividade

Breakpoints do Tailwind (`sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536). Toda tela funciona
de mobile a desktop; o atendimento (estilo WhatsApp) alterna lista/conversa em telas pequenas.

## Acessibilidade

- Semântica HTML, labels em formulários, navegação por teclado (inclusive no kanban: dnd-kit
  `KeyboardSensor`).
- Destaques de estado não dependem só de cor (ícone ou texto junto).
- Campo com erro: `aria-invalid` + `aria-describedby` apontando para a mensagem (`Field`), com o
  foco no primeiro erro ao salvar ou avançar ("Padrão único de erro" em Formulários).
