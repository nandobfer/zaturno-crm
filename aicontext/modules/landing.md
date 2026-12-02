# Módulo: Página de apresentação (`/`)

Página pública de captação de clientes (ZC-9, issue #17), em `src/app/page.tsx` + `src/features/landing/`. Quem já usa
o sistema entra pelo **início do app**, que saiu de `/` para **`/inicio`** (`APP_HOME_PATH`, `src/lib/auth/paths.ts`).

## Rotas e acesso

- `/` é pública (padrão exato `"/"` em `PUBLIC_ROUTE_PATTERNS`; não abre outras rotas por prefixo), com ou sem sessão,
  e nunca passa pelo aceite dos termos. Indexável (`robots: index, follow`), título e descrição de marketing.
- `/inicio` (`src/app/inicio/page.tsx`) tem a lógica de antes da raiz, sem mudança: sem sessão → `/sign-in`; sessão sem
  perfil → "Acesso não liberado"; aceite dos termos pendente → tela de aceite; administrador e quem tem dois ou mais CRMs
  → hub (`CompanyHub` no `GlobalShell`); um CRM → primeira tela permitida dele; nenhum → `NoCompanyAccess`.
- Tudo que levava ao "início do app" usa `APP_HOME_PATH`: destino padrão do login e do cadastro (`safeCallbackUrl`,
  inclusive `callbackUrl=/`), quem tem sessão e abre `/sign-in`/`/sign-up` (middleware), o item "Início", "Zaturno ›" no caminho, o seletor de CRMs, "Retornar para a Home", a simulação ("visualizar como") e o
  `href` do hub em `resolveHomeDestination`. A 404 de quem não entrou continua com "Voltar para o início" em `/`.
- **Todo logo Zaturno leva a `/`** (`ZaturnoLogoLink`, inclusive na barra superior do app e na moldura de entrada): quem
  entrou vê a página de apresentação com "Acessar meus CRMs".
- `inicio`, `termos`, `privacidade` e os 4 caminhos das páginas dos agentes são slugs reservados.
- Canônico e Open Graph pela mesma regra das páginas dos agentes (ZC-58, `publicPageMetadata`).

## Botões pela sessão (`utils/landing-cta.ts`, regra única)

- Sessão lida no servidor (`getAuthEntry`; `ok` e `no-profile` contam como sessão), sem `useSession` na tela.
- Sem sessão: **"Testar agora"** → `/sign-up` com o cadastro aberto (`isSignupAvailable`: perfil padrão e termos
  publicados) ou `/sign-in` com ele fechado; **"Entrar"** → `/sign-in` (também no rodapé).
- Com sessão: só **"Acessar meus CRMs"** → `/inicio`.
- Os mesmos botões no topo, no início e no convite final.

## Seções (ordem de fábrica; a vigente vem da integração)

1. **Topo fixo** (`LandingHeader`): transparente sobre o início e com fundo `bg-surface` translúcido e borda ao rolar;
   logo (`ZaturnoLogoLink`, `crm`, negativo, leva a `/`), âncoras Recursos / Como funciona / Planos (esta só com planos),
   o menu **"Agentes"** (ZC-58: botão que abre a lista das 4 páginas dos agentes, painel dentro do topo, sem portal,
   para manter o clima escuro; Esc e clique fora fecham) e os botões. No
   celular, botão "Abrir menu"/"Fechar menu" com o menu animado (âncoras, grupo "Agentes" e botões), que fecha ao escolher
   um destino; ele cabe na altura útil da janela (abaixo da barra do topo) e rola, para os botões ficarem alcançáveis em
   tela baixa.
2. **Início** (`LandingHero`): sobretítulo, título com destaque no neon, subtítulo, botões e os destaques com ✓ (sem
   destaques, a lista não aparece); com a rede de partículas do início ligada, a `constellation` atrás da seção; a
   partir de `lg`, a arte da entrada (`HeroGlobe`, `HeroDashboard`, `HeroFloatingCards`) num quadro quadrado. Abaixo de
   `lg` a arte nem monta (`useMediaQuery("(min-width: 1024px)")`, `null` no servidor): o globo e os cartões animados não
   rodam no celular. Topo e início ficam sempre no alto; o rodapé, sempre no fim.
3. **Recursos** (`#recursos`): cards (1 a 9) (`Card` do DS) com ícone do lucide, título de benefício e uma frase.
4. **Como funciona** (`#como-funciona`): passos numerados (1 a 6).
5. **Planos** (`#planos`): os planos **ativos** da integração "Planos", na ordem cadastrada: nome, para quem serve, preço
   mensal e anual ("R$ 50/mês" e, abaixo, "ou R$ 45/mês no plano anual (R$ 540 por ano)"; tudo em 0 = **"Grátis"**,
   ZC-12), os rótulos dos benefícios e o selo "Mais escolhido". Com o pagamento disponível (ZC-23, integração
   Pagamentos), cada plano pago tem o **botão de assinar** (texto da integração Planos, padrão "Assinar"): escolhe
   Mensal/Anual e leva a `/sign-up` (cadastro aberto) ou `/sign-in` com `callbackUrl=/assinar?plano=&ciclo=`; com
   sessão, direto a `/assinar`. Sem pagamento disponível ou plano grátis: sem controle nem selo. O estado vem do
   servidor (`getPublicSubscribeState`, nunca lança). O selo "Plano padrão" nunca aparece aqui. Sem plano ativo, a seção e a âncora não
   aparecem. O mesmo `LandingPlanCard` é usado na página de planos do app (`modules/company-plan.md`), com selo e rodapé
   opcionais (`badge`, `footer`).
6. **Convite final**: faixa com borda no neon, título, texto e botões.
7. **Rodapé**: logo (leva a `/`), frase, "Zaturno · {ano}" (o mesmo rodapé do app, ZC-10), os links das 4 páginas dos
   agentes (navegação com o nome do menu "Agentes", ZC-58), "Termos de uso" (`/termos`), "Política de
   privacidade" (`/privacidade`), "Exclusão de dados" (`/exclusao-de-dados`, ZC-80) e "Entrar" (sem sessão). Sem contato comercial (não há dado cadastrado).

## Textos e seções (integração "Landing Page", ZC-14)

- Todo o conteúdo vem da versão vigente da integração **Landing Page** (`modules/integrations.md`): buscadores
  (`generateMetadata` em `src/app/page.tsx`), botões, nomes no menu do topo, início, recursos, passos, cabeçalho dos
  planos e selo do destaque, convite final, rodapé, ordem e visibilidade das seções e a rede de partículas do início.
- `src/app/page.tsx` lê `getPublicLandingContent()` no servidor e entrega `content` pronto ao `LandingPage`; sem
  publicação, com o banco fora do ar ou com conteúdo inválido, vale `DEFAULT_LANDING_CONTENT` (`content.ts`, os textos
  de fábrica), sem erro na tela.
- Módulo da biblioteca (ZC-76): a integração é o módulo `/landing` da `@nandobfer/integracoes` (`v0.9.0`). Versões,
  publicação (400 `LANDING_UNCHANGED`, 409 `VERSION_CONFLICT`), a leitura que nunca lança, a rota `landing/versions` e o
  card (rascunho, publicar com confirmação, histórico com "Ver"/"Restaurar") são do módulo; o Zaturno injeta em
  `services/module.ts` o armazenamento em `landing_versions` (sem migração), o schema e o conteúdo de fábrica e o resumo
  da auditoria `LandingPagePlataforma`, e no card os campos (`LandingDraftFields`, abas no caminho) e a prévia
  (`LandingVersionPreview`). `landingPublishSchema` é montado por `landingPublishSchemaFor` (o mesmo na tela, na API e em
  `landing_publicar`), e `getPublicLandingContent` é a fachada de `getCurrentLandingContent`, lida sem subir a central.
- Fixos no código (`LANDING_FIXED_TEXT`): os nomes "Termos de uso" e "Política de privacidade" (o selo "Em
  desenvolvimento" dos planos saiu na ZC-23). Preços e benefícios vêm da integração Planos. Textos em pt-BR de marketing.
- Seções do meio (`utils/landing-sections.ts`): na ordem de `content.secoes`, só as visíveis; Planos some também sem
  plano ativo. O menu do topo segue a mesma ordem, com o nome no menu de cada seção (o convite final não tem âncora).
- Editor da integração no celular (ZC-57): as listas Destaques, Cartões do recurso e Passos ficam em `<fieldset>` com
  `min-w-0` (sem ele o fieldset não encolhe abaixo do conteúdo e cortava a página na lateral); o seletor de ícone do
  cartão rola na horizontal (`OptionTabs`).

## Visual

- Clima da entrada: `data-theme="dark"`, `data-brand="zaturno"` (marca da plataforma, nunca de uma empresa),
  `bg-surface`, brilhos do `HeroBackdrop`.
- Só tokens e utilitários do DS: espaçamento `p-*`/`gap-*`/`m*` da escala `--sp-space-*`, `rounded-100..400`,
  `text-heading-*`/`text-body*` e cores por utilitário; contêiner `LANDING_CONTAINER` (largura toda, com o respiro
  lateral padrão do sistema `PAGE_GUTTER_X`: 16/24/32px, o mesmo do conteúdo do app; sem `max-w-*` centralizado) em
  todas as seções — só blocos de texto têm largura de leitura (`max-w-2xl`/`max-w-xl`); títulos grandes pela escala do Tailwind (`text-4xl`…`text-6xl`). Nenhum valor arbitrário.
- Responsiva de 320 px a telas largas: uma coluna no celular, duas ou três a partir de `md`/`lg`; raiz com
  `overflow-x-hidden`.
- Animação só com Framer Motion: entrada do início, seções e listas com `whileInView` (`once`); com movimento reduzido, o
  `MotionConfig` do layout raiz deixa só o esmaecer (o mesmo HTML no servidor e no cliente). Rolagem suave das âncoras só
  nesta página e sem movimento reduzido.

## Partículas (tsParticles)

- Dois climas (`components/particles/landing-particles-options.ts`), cada canvas com `id` próprio:
  - `dust` (fundo da página inteira, `landing-background-particles`): 45 partículas subindo devagar e cintilando, sem
    linhas, com `parallax`. Uma única camada, irmã do conteúdo em `LandingPage` (`layer="page"`: `fixed inset-0`,
    fixa na janela; o conteúdo rola por cima). As seções não montam fundo próprio (os Planos não têm mais o seu);
  - `constellation` (início, `landing-hero-particles`, só com a rede do início ligada na integração, e convite final, `landing-cta-particles`): 70 nós com linhas,
    `grab` ao cursor e `push` (3 nós) no clique, teto de 110. No convite, fica dentro do card opaco, atrás do texto.
- Cor do token `--zaturno-destaque` lida do próprio elemento (sem token, não desenha). Ponteiro lido na janela
  (`detectsOn: "window"`); a camada é `pointer-events-none` e `aria-hidden`. Header, `main` e rodapé são posicionados
  para ficar por cima do fundo fixo.
- Desempenho (ZC-13):
  - teto de **120 qps** (`LANDING_FPS_LIMIT`). O limitador do tsParticles pula o quadro sempre que o intervalo fica um
    pouco abaixo de `1000 / fpsLimit`: com o teto antigo de 30, numa tela de 60 Hz o canvas desenhava a ~20 qps em
    saltos de 33 e 50 ms (a "lentidão" percebida). Acima da taxa da tela, todo quadro é desenhado;
  - `detectRetina` desligado: em densidade 2 o canvas da janela inteira teria 4× os pixels; com ele ligado o convite
    final caía a ~15 qps na medição, e desligado fica em ~50;
  - pausa fora da tela própria: o `pauseOnOutsideViewport` do pacote não age com `detectsOn: "window"` (observa o
    `document`), então `LandingParticles` acompanha a camada com `useInView` e chama `pause()`/`play()` no contêiner.
    O fundo fixo está sempre na tela; a rede do início pausa ao rolar para baixo e a do convite só anda perto do fim
    (no máximo 2 canvases desenhando ao mesmo tempo);
  - `next/dynamic` sem SSR; o canvas monta quando a camada chega a 200 px da tela (`useInView`, uma vez);
    `pauseOnBlur`, `fullScreen` desligado; no celular (até 767 px), metade das partículas. Com
    `prefers-reduced-motion`, nenhum canvas.
- Medição (Chromium sem GPU num contêiner, `next dev`, 21/11/2026; quadros desenhados por segundo de cada canvas).
  A coluna "Depois" foi refeita sobre a branch com a `main` integrada (largura toda, ZC-9 reaberta); a "Antes" é da
  versão anterior a essa troca de largura, então serve de ordem de grandeza do ganho, não de comparação exata:

  | Cenário | Antes (30 qps, retina) | Depois (120 qps, sem retina) |
  |---|---|---|
  | 1440×900, densidade 1, convite visível | 25 (rede do início ainda desenhando fora da tela) e 23 | 48–49 e 49 (rede do início pausada) |
  | 1440×900, densidade 2, convite visível | 22 e 21 | 41 e 44 |
  | 1440×900, densidade 2, rolando | 19–21 e 21 | 16 e 15 (arte do início na tela; ver o controle abaixo) |
  | 390 px, densidade 3, CPU 4× mais lenta, convite visível | 20 e 18 | 52 e 57 |
  | 1440×900, densidade 1, início em repouso | 20 (saltos de até 87 ms) | 17–25 (ver o controle abaixo) |

- Controle do início em repouso (1440×900, densidade 1, mesmo ambiente; quadros da página por segundo, duas rodadas):

  | Variante | Quadros da página | Canvases |
  |---|---|---|
  | Página completa (arte do início + fundo + rede do início) | 17–25 | 21–30 |
  | Sem a arte do início (globo, painel e cartões retirados) | 53–56 | 56–60 |
  | Sem os canvases (arte animando; o `<canvas>` do pacote não obtém contexto) | 40–45 | — |
  | Movimento reduzido (sem canvas, arte parada) | 54–58 | — |

  Neste ambiente o desenho é todo feito pelo processador (sem GPU). No início, o peso maior é a **arte** (globo,
  painel e cartões animados): sem ela os canvases sobem a 56–60 qps; sem os canvases, a página fica em 40–45. Os
  números, portanto, não dizem quanto sobra numa máquina comum. **Pendente de conferência em máquina com GPU**
  (1440×900, início em repouso: os canvases devem acompanhar a taxa da tela, ~60 qps), junto da conferência visual
  abaixo.

- Plugins registrados pela função única `registerParticlesPlugins` (`src/components/particles/register-particles.ts`),
  a mesma da arte da entrada: o `ParticlesProvider` exige `init` estável no app inteiro.

## Páginas dos agentes (ZC-58, issue #121)

> **Pedido do dono (26/11/2026):** "uma para cada feature do zaturno… mesmo tema/estilo da LP, mesmo esquema…
> reutilizando o background de galáxia/estrelas… e podemos reutilizar o CTA no final também… Na integração de LP, vamos
> fazer novas abas para configurar os textos dessas novas páginas." UX e SEO em primeiro lugar; demonstrações animadas
> (sem vídeo). No planejamento: rotas no primeiro nível (`/agente-<nome>`), menu "Agentes" + rodapé (a landing não
> ganha seção nova), todo texto das demonstrações editável e ferramentas MCP de leitura e publicação.

- **Rotas**: `/agente-atendente`, `/agente-classificador`, `/agente-assistente` e `/agente-garimpeiro`
  (`LANDING_AGENT_PATHS`, `src/features/landing/agents.ts`), cada uma um `page.tsx` fino com `dynamic = "force-dynamic"`
  que chama `renderAgentPage(id)` (`server/render-agent-page.tsx`: lê `getAuthEntry`, `isSignupAvailable` e
  `getPublicLandingContent` no servidor) e `agentPageMetadata(id)`. Públicas por padrão exato em `PUBLIC_ROUTE_PATTERNS`
  (e em `PUBLIC_ROUTES_OUTSIDE_SPEC`), slugs reservados, fora do catálogo de guias (páginas públicas).
- **Casca única** (`LandingShell`): a mesma da landing (clima escuro com a marca da plataforma, `HeroBackdrop`, o fundo
  `dust` fixo, topo, `main`, rodapé, rolagem suave sem movimento reduzido). Botões pela mesma regra (`landingCtas`).
- **Seções (ordem fixa)**: início (`AgentHero`: sobretítulo, título com destaque no neon, subtítulo, botões e destaques;
  sem rede de partículas própria; a partir de `lg`, a arte `AgentHeroArt` — emblema do agente num anel com brilho e os
  destaques flutuando, decorativa; no Assistente, o emblema é a marca da plataforma, `AssistantMark`), **Demonstração**
  (`#demonstracao`), **Como funciona** (`#como-funciona`, `LandingSteps` com o ícone de cada passo no lugar do número,
  4 colunas com 4 passos), **Recursos** (`#recursos`, `LandingFeatures`) e o **convite final** reaproveitado
  (`LandingFinalCta`, com a rede `constellation`). O topo mostra as âncoras da página (nomes publicados) e o menu
  "Agentes" com a página aberta marcada (`aria-current="page"`), também no rodapé.
- **Demonstrações** (`components/agents/demos`, Framer Motion): `useDemoLoop` avança um passo a cada 1,2 s só com a
  demo na tela (`useInView`; fora dela, para), segura o quadro final 3,2 s e recomeça; com movimento reduzido, estado
  final parado. `DemoFrame` = `figure` com a legenda publicada; os textos estão no HTML desde o servidor (só a
  opacidade anima), sem região viva.
  - **Atendente**: a conversa no WhatsApp, mensagem a mensagem, com os pontos "digitando" (sem texto) antes de cada
    resposta do agente e a pílula do aviso de passagem.
  - **Classificador**: clientes entram, a nota sobe (`AnimatedNumber`) com a barra e, no fim, a lista se reordena por
    nota (`layout="position"`), com os indicados em destaque (estrela e borda).
  - **Assistente**: pedido, ações marcadas uma a uma e a resposta; as cenas se alternam (`AnimatePresence mode="wait"`);
    com movimento reduzido, todas as cenas completas.
  - **Garimpeiro**: a busca "digitada" (`clipPath`), candidatas com nota e barra, reprovadas esmaecidas e riscadas e o
    cartão do resultado (cliente + lead).
- **Conteúdo**: bloco `agentes` da integração "Landing Page" (`agent-schemas.ts` + `agent-pages-schema.ts`, fábrica em
  `agent-pages-content.ts`, que descreve o que cada agente faz hoje e usa `SALES_AGENT_NAME`). Versão antiga sem o bloco
  → páginas de fábrica na leitura, sem derrubar a landing; na publicação o bloco é obrigatório e completo. Detalhes do editor em `modules/integrations.md`.
- **SEO**: `publicPageMetadata` (`services/landing-metadata.ts`, também na `/`): título e descrição publicados,
  `alternates.canonical`, Open Graph (`siteName` "Zaturno CRM", `pt_BR`, `website`), `twitter: summary`, indexável e
  `metadataBase` de `publicSiteOrigin()` (`NEXT_PUBLIC_APP_URL` → domínio de produção → origem da requisição). JSON-LD
  `WebPage` + `BreadcrumbList` (Zaturno CRM › agente), escapado. Um `h1` por página, `h2` por seção, `h3` nos itens;
  sem imagem bitmap. `src/app/sitemap.ts` (a landing, as 4 páginas e os documentos legais, `PUBLIC_SITEMAP_PATHS`) e
  `src/app/robots.ts` (libera o público, bloqueia `/api/`, `/administracao` e `/inicio`, aponta o sitemap), públicos
  no middleware (`/sitemap.xml`, `/robots.txt`). Sem imagem de compartilhamento (só metadados em texto).
- **Descoberta por agentes de IA (ZC-73, issue #154)**: auditoria "Agentic browsing" do Lighthouse/PageSpeed.
  - `GET /llms.txt` (`src/app/llms.txt/route.ts` + `buildLlmsTxt`, `src/features/agent-discovery/llms-txt.ts`, puro):
    Markdown em `text/plain; charset=utf-8`, com H1 `# Zaturno CRM`, a descrição de buscadores da landing, links
    absolutos (`publicSiteOrigin()`) para `/`, as 4 páginas dos agentes (nome do menu e descrição de buscadores de cada
    uma, do conteúdo vigente de `getPublicLandingContent`), termos, privacidade, `/api/openapi.json`, `/api/docs` e o
    manifesto ARD. As telas do CRM (`/{empresa}/…`) não são listadas: exigem login.
  - `GET /.well-known/ard.json` (manifesto ARD v0.91, `buildArdManifest` em `ard-manifest.ts`, puro) e o nome antigo
    `GET /.well-known/ai-catalog.json` (mesmo handler e conteúdo; o PSI ainda sondava esse nome): `application/json`,
    `specVersion: "1.0"` (obrigatório no validador `ai-catalog` do Lighthouse 13.5; a ARD v0.91 ignora o campo) e uma
    entrada `urn:air:<host>:zaturno-crm:public-api`, `type: application/vnd.oai.openapi+json`, `url` absoluta da
    OpenAPI (que já documenta o MCP) e 3 `representativeQueries`, sem erro nos dois validadores (o da 13.5 só avisa
    que o media type não é da lista padrão; o da v0.91 aceita extensões `application/*`).
  - Os três caminhos são públicos no middleware por padrão exato e estão em `PUBLIC_ROUTES_OUTSIDE_SPEC`; `llms.txt`
    e `.well-known` estão em `RESERVED_SLUGS`. Antes, o redirect para `/sign-in` entregava HTML (200) aos auditores.
- **Partículas**: o fundo `dust` único e a rede do convite final (no máximo 2 canvases, e só perto do fim). Exceção
  registrada no `AGENTS.md`.
- **Pendente** de conferência à vista (320 a 1920 px, Safari e Firefox) e de checar se alguma empresa já usa um dos
  4 slugs (o banco não estava acessível no ambiente da implementação).

## Destaque do botão "Agentes" (ZC-61, issue #130)

- **O quê**: um realce animado no botão "Agentes" do topo de **todas as páginas públicas** (`/` e `/agente-*`, o mesmo
  `LandingShell`), chamando para as páginas dos agentes. Só decoração: não escurece a tela nem bloqueia clique,
  teclado, foco ou rolagem; o botão, o nome acessível, o `aria-expanded`, o Esc e o clique fora são os de sempre.
- **Configuração** (bloco `destaqueAgentes` do conteúdo versionado, `agents-highlight-schema.ts`; aba **"Destaque do
  topo"** do editor, `/administracao/integracoes/landing/destaque`):

  | Campo | Na tela | Valores | Fábrica |
  |---|---|---|---|
  | `ativo` | Destacar o botão Agentes | sim/não | **ligado** (pedido do dono) |
  | `efeito` | Efeito | `aura` (brilho atrás) · `anel` (contorno que sai e some) · `brilho` (reflexo que atravessa) · `sublinhado` | `aura` |
  | `intensidade` | Intensidade | `sutil` · `media` · `forte` | `media` |
  | `cor` | Cor | `neon` (`--zaturno-destaque`) · `marca` · `descoberta` (roxo) · `informacao` (azul) · `sucesso` (verde), só tokens do DS | `neon` |
  | `ritmo` | Velocidade | `lento` 3,2 s · `normal` 2,2 s · `rapido` 1,4 s por ciclo | `normal` |
  | `atrasoSegundos` | Começa depois de (segundos) | inteiro 0–10 | 1 |
  | `repeticao` + `pulsos` | Quantas vezes / Número de vezes | `chamada` (1–10 vezes e para) ou `continua` (sem parar) | `chamada`, 3 |
  | `aposAbrir` | Depois que o visitante abrir o menu | `continua` · `pagina` (para nesta página) · `sessao` (`sessionStorage`) · `sempre` (`localStorage`) | `sessao` |
  | `celular` | Também no celular | sim/não | ligado |

- **Versões**: na publicação (editor, API e MCP) o bloco é obrigatório e completo, sem `default` no JSON Schema; a
  leitura do gravado (`storedLandingContentSchema`) completa uma versão anterior à ZC-61 com o de fábrica — a vigente
  passa a destacar sem republicar. Auditoria da publicação com `destaqueAgentes: { ativo, efeito }`.
- **Regras fixas (sem campo)**: com movimento reduzido não há animação, só o realce parado na opacidade de repouso da
  intensidade; hover ou foco no botão esmaece o realce (o hover do botão assume) e ele volta ao sair; com o menu aberto
  o realce some; aba escondida (`visibilitychange`) para a animação. Essas pausas não recomeçam a chamada: na volta
  seguem só os pulsos que faltam, sem o atraso de início, e o pulso interrompido conta como feito (`startedCycles` e
  `resumedParams`), então `pulsos` é um teto — também quando o cursor sai antes de a camada terminar de sair (a mesma
  instância volta e a contagem rearma ao ficar presente de novo). No fim das chamadas o botão volta ao normal.
- **Ordem de pintura**: o envoltório é `relative isolate`; a camada vem antes do botão, atrás dele (`-z-10`) na aura, no
  anel e no sublinhado, e por cima (`z-10`, recortada com `overflow-hidden`) no brilho.
- **"Já vi"**: chave única `zaturno:landing:agentes-destaque-visto` em todas as páginas, lida só no navegador
  (`useSyncExternalStore`, `null` no servidor: o mesmo HTML no servidor e no cliente, a camada nasce depois);
  armazenamento bloqueado conta como "não viu".
- **Celular**: o "Agentes" fica no menu fechado, então o realce é um ponto pulsante no botão do menu (some ao abrir o
  menu, que conta como abrir para o "já vi") e um ponto parado no título "Agentes" do menu aberto.
- **Código**: regras puras em `utils/agents-highlight.ts` (tabelas de cor, intensidade e ritmo, `agentsHighlightParams`,
  "já vi"), estado em `hooks/useAgentsHighlight.ts` (compartilhado entre o topo e o botão do menu no `LandingHeader`),
  camadas em `components/AgentsHighlight.tsx` (`AgentsHighlight` envolve o botão; `AgentsHighlightDot`). Desligado,
  o botão não ganha envoltório. Prévia ao vivo no editor (`LandingAgentsHighlightPreview`, clima escuro, sem "já vi",
  com "Repetir a chamada"); o resumo da versão mostra "Destaque do topo: …".
- **Desempenho**: só `opacity` e `transform` num elemento (desfoque fixo, sem `box-shadow`/`background-position`
  animados); padrão "Algumas vezes e para". **Pendente** de medição no painel Performance do Chrome com o destaque
  ligado e desligado, junto do fundo de partículas, e da conferência à vista dos quatro efeitos (o ambiente da
  implementação não tinha navegador).

## `/termos` e `/privacidade`

`PublicLegalPage` (`src/features/legal/components/`), públicas, na largura toda com o respiro lateral `PAGE_GUTTER_X`: logo (volta para `/`), título, "Versão N, publicada em
dd/MM/aaaa." e o texto vigente em Markdown, no mesmo clima escuro; sem versão, "Documento ainda não publicado.". Links
entre os documentos (termos, privacidade e exclusão de dados) e para a página inicial. Os textos vêm da integração "Termos e privacidade"
(`modules/integrations.md`). A casca (tema escuro, respiro, logo, título e navegação) é o `PublicDocumentShell`, a mesma
de `/exclusao-de-dados`.

## `/exclusao-de-dados` (ZC-80)

Instruções públicas (sem sessão, indexável, no sitemap e no `llms.txt`) para pedir a exclusão da conta e dos dados.
É a **URL informada à Meta** no requisito de Tech Provider ("instruções para excluir dados"):
`https://<domínio de produção>/exclusao-de-dados`. Não há callback de exclusão de dados da Meta (fora de escopo).

- `PublicDataDeletionPage` (`src/features/legal/components/`) dentro do `PublicDocumentShell`, com o mesmo bloco
  `DeleteAccountSection` da aba Segurança do Meu perfil, na variante `publica`: o que é excluído, o que é preservado
  por obrigação legal, aviso de irreversível, os 4 passos (abrir Meu perfil › Segurança, com link para
  `/perfil/seguranca`; enviar o e-mail; confirmação de identidade pelo e-mail cadastrado; exclusão em até 15 dias),
  a orientação para quem criou uma empresa e o canal **contato@zaturno.com.br** (botão `mailto:` sem e-mail de conta).
- O texto vive só em `src/features/legal/data-deletion.ts` (módulo puro: `DATA_DELETION_CONTENT`, `CONTACT_EMAIL`,
  `DATA_DELETION_DEADLINE_DAYS`, `buildDeletionMailto`). O app **não apaga nada**: o pedido é atendido pela equipe do
  Zaturno; mudar o que a página promete exige mudar o atendimento junto.
- Rota pública por padrão exato em `PUBLIC_ROUTE_PATTERNS`, em `PUBLIC_ROUTES_OUTSIDE_SPEC` e slug reservado
  (`exclusao-de-dados`).

## Verificação

- Testes: `__tests__/features/landing/*` (botões por sessão, seções, planos, menu do celular, partículas),
  `__tests__/app/landing-and-legal-pages.test.tsx`, `__tests__/features/auth/middleware.test.ts`,
  `__tests__/app/inicio-page.test.tsx`.
- Medido no Chromium (`next dev`, 21/11/2026) em 320, 390, 768, 1024, 1440 e 1920 px: sem rolagem horizontal, os
  canvases montados ao rolar, nenhum com movimento reduzido, sem erro de hidratação na página. **Pendente de conferência
  visual por uma pessoa** (a medição foi por script, sem olhar a tela): proporção da arte no início, intensidade e
  nitidez das partículas, Safari e Firefox.
- **Rolagem horizontal refeita sobre a largura toda** (ZC-9 reaberta: `LANDING_CONTAINER`, `AuthLayout` e
  `PublicLegalPage` com `PAGE_GUTTER_X` e sem `mx-auto max-w-*`; Chromium sem GPU, 21/11/2026): em 320, 390, 768,
  1024, 1440 e 1920 px a largura da página é igual à da janela (`scrollWidth` = `innerWidth`), sem rolagem lateral.
  **Pendente** de conferência à vista, em ≥ 1440 px: o início (duas colunas com a arte quadrada), os cards de
  recursos e de planos, a entrada sem o recuo de 10% da tela e `/termos`/`/privacidade` na largura toda — junto da
  **fluidez do início numa máquina com GPU** (ver "Controle do início em repouso").

## Abas com caminho próprio (ZC-27)

As partes da página (**Seções, Destaque do topo (ZC-61), Início, Recursos, Como funciona, Planos, Convite final, Rodapé, Botões, Buscadores**) ficam no caminho (`/administracao/integracoes/landing/<parte>`, ZC-27), com o endereço antigo `?aba=` redirecionando; com erro de formulário, a parte com erro é a que abre. Ver [abas-com-caminho-proprio.md](../abas-com-caminho-proprio.md).
