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
  inclusive `callbackUrl=/`), quem tem sessão e abre `/sign-in`/`/sign-up` (middleware), o item "Início" e o logo da
  barra superior, "Zaturno ›" no caminho, o seletor de CRMs, "Retornar para a Home", a simulação ("visualizar como") e o
  `href` do hub em `resolveHomeDestination`. A 404 de quem não entrou continua com "Voltar para o início" em `/`.
- `inicio`, `termos` e `privacidade` são slugs reservados.

## Botões pela sessão (`utils/landing-cta.ts`, regra única)

- Sessão lida no servidor (`getAuthEntry`; `ok` e `no-profile` contam como sessão), sem `useSession` na tela.
- Sem sessão: **"Testar agora"** → `/sign-up` com o cadastro aberto (`isSignupAvailable`: perfil padrão e termos
  publicados) ou `/sign-in` com ele fechado; **"Entrar"** → `/sign-in` (também no rodapé).
- Com sessão: só **"Acessar meus CRMs"** → `/inicio`.
- Os mesmos botões no topo, no início e no convite final.

## Seções (ordem de fábrica; a vigente vem da integração)

1. **Topo fixo** (`LandingHeader`): transparente sobre o início e com fundo `bg-surface` translúcido e borda ao rolar;
   logo `ZaturnoLogo` (`crm`, negativo), âncoras Recursos / Como funciona / Planos (esta só com planos) e os botões. No
   celular, botão "Abrir menu"/"Fechar menu" com o menu animado, que fecha ao escolher um destino.
2. **Início** (`LandingHero`): sobretítulo, título com destaque no neon, subtítulo, botões e os destaques com ✓ (sem
   destaques, a lista não aparece); com a rede de partículas do início ligada, a `constellation` atrás da seção; a
   partir de `lg`, a arte da entrada (`HeroGlobe`, `HeroDashboard`, `HeroFloatingCards`) num quadro quadrado. Abaixo de
   `lg` a arte nem monta (`useMediaQuery("(min-width: 1024px)")`, `null` no servidor): o globo e os cartões animados não
   rodam no celular. Topo e início ficam sempre no alto; o rodapé, sempre no fim.
3. **Recursos** (`#recursos`): cards (1 a 9) (`Card` do DS) com ícone do lucide, título de benefício e uma frase.
4. **Como funciona** (`#como-funciona`): passos numerados (1 a 6).
5. **Planos** (`#planos`): os planos **ativos** da integração "Planos", na ordem cadastrada: nome, para quem serve, preço
   em reais com o período ("/mês" ou "/ano"), benefícios e o selo "Mais escolhido"; no lugar do botão, o selo **"Em
   desenvolvimento"** (decisão do dono), sem controle. Sem plano ativo, a seção e a âncora não aparecem.
6. **Convite final**: faixa com borda no neon, título, texto e botões.
7. **Rodapé**: logo, frase, "Zaturno · {ano}" (o mesmo rodapé do app, ZC-10), "Termos de uso" (`/termos`), "Política de
   privacidade" (`/privacidade`) e "Entrar" (sem sessão). Sem contato comercial (não há dado cadastrado).

## Textos e seções (integração "Landing Page", ZC-14)

- Todo o conteúdo vem da versão vigente da integração **Landing Page** (`modules/integrations.md`): buscadores
  (`generateMetadata` em `src/app/page.tsx`), botões, nomes no menu do topo, início, recursos, passos, cabeçalho dos
  planos e selo do destaque, convite final, rodapé, ordem e visibilidade das seções e a rede de partículas do início.
- `src/app/page.tsx` lê `getPublicLandingContent()` no servidor e entrega `content` pronto ao `LandingPage`; sem
  publicação, com o banco fora do ar ou com conteúdo inválido, vale `DEFAULT_LANDING_CONTENT` (`content.ts`, os textos
  de fábrica), sem erro na tela.
- Fixos no código (`LANDING_FIXED_TEXT`): "Em desenvolvimento" dos planos (regra) e os nomes "Termos de uso" e "Política
  de privacidade". Preços e benefícios vêm da integração Planos. Textos em pt-BR de marketing.
- Seções do meio (`utils/landing-sections.ts`): na ordem de `content.secoes`, só as visíveis; Planos some também sem
  plano ativo. O menu do topo segue a mesma ordem, com o nome no menu de cada seção (o convite final não tem âncora).

## Visual

- Clima da entrada: `data-theme="dark"`, `data-brand="zaturno"` (marca da plataforma, nunca de uma empresa),
  `bg-surface`, brilhos do `HeroBackdrop`.
- Só tokens e utilitários do DS: espaçamento `p-*`/`gap-*`/`m*` da escala `--sp-space-*`, `rounded-100..400`,
  `text-heading-*`/`text-body*` e cores por utilitário; contêiner `LANDING_CONTAINER` (`max-w-6xl`, `px-300 sm:px-600`) em
  todas as seções; títulos grandes pela escala do Tailwind (`text-4xl`…`text-6xl`). Nenhum valor arbitrário.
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
- Medição (Chromium sem GPU num contêiner, `next dev`, 21/11/2026; quadros desenhados por segundo de cada canvas):

  | Cenário | Antes (30 qps, retina) | Depois (120 qps, sem retina) |
  |---|---|---|
  | 1440×900, densidade 1, convite visível | 25 (rede do início ainda desenhando fora da tela) e 23 | 49–54 e 54–55 (rede do início pausada) |
  | 1440×900, densidade 2, convite visível | 22 e 21 | 45–53 e 50–56 |
  | 390 px, densidade 3, CPU 4× mais lenta, convite visível | 20 e 18 | 60 e 74 |
  | 1440×900, densidade 1, início em repouso | 20 (saltos de até 87 ms) | 25–33 (ver o controle abaixo) |

- Controle do início em repouso (1440×900, densidade 1, mesmo ambiente; quadros da página por segundo, duas rodadas):

  | Variante | Quadros da página | Canvases |
  |---|---|---|
  | Página completa (arte do início + fundo + rede do início) | 21–25 | 25–31 |
  | Sem a arte do início (globo, painel e cartões retirados) | 35–44 | 38–50 |
  | Sem os canvases (arte animando) | 43–51 | — |
  | Movimento reduzido (sem canvas, arte parada) | 53–58 | — |

  Nenhum dos dois sozinho prende o início: só a arte deixa a página em 43–51 e só os canvases em 35–44; juntos, somam
  e ficam em 21–25. Nesse ambiente o desenho é todo feito pelo processador (sem GPU), então esses números não dizem
  quanto sobra numa máquina comum. **Pendente de conferência em máquina com GPU** (1440×900, início em repouso: os
  canvases devem acompanhar a taxa da tela, ~60 qps), junto da conferência visual abaixo.

- Plugins registrados pela função única `registerParticlesPlugins` (`src/components/particles/register-particles.ts`),
  a mesma da arte da entrada: o `ParticlesProvider` exige `init` estável no app inteiro.

## `/termos` e `/privacidade`

`PublicLegalPage` (`src/features/legal/components/`), públicas: logo (volta para `/`), título, "Versão N, publicada em
dd/MM/aaaa." e o texto vigente em Markdown, no mesmo clima escuro; sem versão, "Documento ainda não publicado.". Links
entre os dois documentos e para a página inicial. Os textos vêm da integração "Termos e privacidade"
(`modules/integrations.md`).

## Verificação

- Testes: `__tests__/features/landing/*` (botões por sessão, seções, planos, menu do celular, partículas),
  `__tests__/app/landing-and-legal-pages.test.tsx`, `__tests__/features/auth/middleware.test.ts`,
  `__tests__/app/inicio-page.test.tsx`.
- Medido no Chromium (`next dev`, 21/11/2026) em 320, 390, 768, 1024, 1440 e 1920 px: sem rolagem horizontal, os
  canvases montados ao rolar, nenhum com movimento reduzido, sem erro de hidratação na página. **Pendente de conferência
  visual por uma pessoa** (a medição foi por script, sem olhar a tela): proporção da arte no início, intensidade e
  nitidez das partículas, Safari e Firefox; e a **fluidez do início numa máquina com GPU** (ver "Controle do início em
  repouso").
