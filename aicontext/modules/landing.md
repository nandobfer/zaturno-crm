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
- `inicio`, `termos` e `privacidade` são slugs reservados.

## Botões pela sessão (`utils/landing-cta.ts`, regra única)

- Sessão lida no servidor (`getAuthEntry`; `ok` e `no-profile` contam como sessão), sem `useSession` na tela.
- Sem sessão: **"Testar agora"** → `/sign-up` com o cadastro aberto (`isSignupAvailable`: perfil padrão e termos
  publicados) ou `/sign-in` com ele fechado; **"Entrar"** → `/sign-in` (também no rodapé).
- Com sessão: só **"Acessar meus CRMs"** → `/inicio`.
- Os mesmos botões no topo, no início e no convite final.

## Seções (ordem)

1. **Topo fixo** (`LandingHeader`): transparente sobre o início e com fundo `bg-surface` translúcido e borda ao rolar;
   logo (`ZaturnoLogoLink`, `crm`, negativo, leva a `/`), âncoras Recursos / Como funciona / Planos (esta só com planos) e os botões. No
   celular, botão "Abrir menu"/"Fechar menu" com o menu animado, que fecha ao escolher um destino.
2. **Início** (`LandingHero`): sobretítulo, título com destaque no neon, subtítulo, botões e três destaques com ✓; a
   partir de `lg`, a arte da entrada (`HeroGlobe`, `HeroDashboard`, `HeroFloatingCards`) num quadro quadrado. Abaixo de
   `lg` a arte nem monta (`useMediaQuery("(min-width: 1024px)")`, `null` no servidor): o globo e os cartões animados não
   rodam no celular.
3. **Recursos** (`#recursos`): seis cards (`Card` do DS) com ícone do lucide, título de benefício e uma frase.
4. **Como funciona** (`#como-funciona`): três passos numerados.
5. **Planos** (`#planos`): os planos **ativos** da integração "Planos", na ordem cadastrada: nome, para quem serve, preço
   em reais com o período ("/mês" ou "/ano"), benefícios e o selo "Mais escolhido"; no lugar do botão, o selo **"Em
   desenvolvimento"** (decisão do dono), sem controle. Sem plano ativo, a seção e a âncora não aparecem.
6. **Convite final**: faixa com borda no neon, título, texto e botões.
7. **Rodapé**: logo (leva a `/`), frase, "Zaturno · {ano}" (o mesmo rodapé do app, ZC-10), "Termos de uso" (`/termos`), "Política de
   privacidade" (`/privacidade`) e "Entrar" (sem sessão). Sem contato comercial (não há dado cadastrado).

## Textos

Todos em `src/features/landing/content.ts` (metadata, botões, topo, início, recursos, passos, planos, convite e rodapé),
em pt-BR de marketing, sem termos técnicos ("CRM" pode). Preços e benefícios vêm da integração Planos.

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

- Três climas (`components/particles/landing-particles-options.ts`), um canvas por bloco, cada um com `id` próprio:
  - `constellation` (início, `landing-hero-particles`): 70 nós com linhas, `grab` ao cursor e `push` (3 nós) no clique,
    teto de 110;
  - `dust` (planos, `landing-plans-particles`): 45 partículas subindo devagar e cintilando, sem linhas, com `parallax`;
  - `network` (convite final, `landing-cta-particles`): 50 nós com linhas que se afastam do cursor (`repulse`).
- Cor do token `--zaturno-destaque` lida do próprio elemento (sem token, não desenha). Ponteiro lido na janela
  (`detectsOn: "window"`); a camada é `pointer-events-none` e `aria-hidden`.
- Desempenho: `next/dynamic` sem SSR; o canvas só monta quando o bloco chega a 200 px da tela (`useInView`, uma vez);
  30 fps, `pauseOnOutsideViewport`, `pauseOnBlur`, `fullScreen` desligado; no celular (até 767 px), metade das partículas.
  Com `prefers-reduced-motion`, nenhum canvas.
- Plugins registrados pela função única `registerParticlesPlugins` (`src/components/particles/register-particles.ts`),
  a mesma da arte da entrada: o `ParticlesProvider` exige `init` estável no app inteiro.

## `/termos` e `/privacidade`

`PublicLegalPage` (`src/features/legal/components/`), públicas, na largura toda com o respiro lateral `PAGE_GUTTER_X`: logo (volta para `/`), título, "Versão N, publicada em
dd/MM/aaaa." e o texto vigente em Markdown, no mesmo clima escuro; sem versão, "Documento ainda não publicado.". Links
entre os dois documentos e para a página inicial. Os textos vêm da integração "Termos e privacidade"
(`modules/integrations.md`).

## Verificação

- Testes: `__tests__/features/landing/*` (botões por sessão, seções, planos, menu do celular, partículas),
  `__tests__/app/landing-and-legal-pages.test.tsx`, `__tests__/features/auth/middleware.test.ts`,
  `__tests__/app/inicio-page.test.tsx`.
- Medido no Chromium (`next dev`, 21/11/2026) em 320, 390, 768, 1024, 1440 e 1920 px: sem rolagem horizontal, os três
  canvases montados ao rolar, nenhum com movimento reduzido, sem erro de hidratação na página. **Pendente de conferência
  visual por uma pessoa** (a medição foi por script, sem olhar a tela): proporção da arte no início, intensidade das
  partículas, Safari e Firefox.
- **Essa medição é anterior à troca para a largura toda** (ZC-9 reaberta: `LANDING_CONTAINER`, `AuthLayout` e
  `PublicLegalPage` com `PAGE_GUTTER_X` e sem `mx-auto max-w-*`). A nova medição não pôde ser feita (o Chromium de
  testes não abre nesta máquina por falta de bibliotecas do sistema); os testes conferem só as classes. **Pendente**:
  refazer a medição de rolagem horizontal em 320, 390, 768, 1024, 1440 e 1920 px e conferir à vista, em ≥ 1440 px, o
  início (duas colunas com a arte quadrada), os cards de recursos e de planos, a entrada sem o recuo de 10% da tela e
  `/termos`/`/privacidade` na largura toda.
