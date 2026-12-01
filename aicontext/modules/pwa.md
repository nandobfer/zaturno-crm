# App instalável no celular (PWA, ZC-49)

O Zaturno pode ser instalado como app no celular, sem loja e sem APK próprio:

- **Android (Chrome)**: "Instalar app" gera o WebAPK;
- **iOS (Safari)**: "Adicionar à Tela de Início".

O app abre em tela cheia, sem barra de endereço, com o ícone e a cor da plataforma. Usa o motor completo do navegador,
e cada deploy atualiza o app instalado. A decisão é a mesma do Opex: PWA no lugar de app nativo, React Native ou
Capacitor. O PWA serve de base se um dia for preciso empacotar um APK.

É o app **da plataforma**, não de cada empresa: abre no início do app (`/inicio`) e, depois de entrar, a pessoa navega
para o CRM da empresa normalmente.

## Peças

| Peça | Onde | O que faz |
|---|---|---|
| Manifest | `src/app/manifest.ts` → `/manifest.webmanifest` | `force-dynamic`, lido da integração Tema a cada pedido. `id` fixo `/zaturno-crm`, `name`/`short_name` "Zaturno", `lang` pt-BR, `display: standalone`, `start_url` = `APP_HOME_PATH` (`/inicio`), `scope` `/`, três ícones (192 e 512 `any`, 512 `maskable`). O Next insere o `<link rel="manifest">` sozinho (uma vez). |
| Ícones | `GET /api/platform-theme/pwa-icon/{192\|512\|maskable-512\|apple-180}` (`renderPwaIcon`, `src/features/platform-theme/services/pwa-icon.ts`) | PNG gerado pelo sharp do **ícone com fundo** do Tema (SVG/WEBP/JPG/PNG) ou, sem envio, de `public/brand/zaturno-favicon-512.png`; o maskable de fábrica sai de `zaturno-icone-fundo-preto.webp`. Maskable: o ícone ocupa a área segura (80% do lado) e a borda é continuada até o canto (`extend` com `copy`); transparência vira a cor do painel. Enviado ilegível → o de fábrica com `warn`. `?v=` = versão do envio (ou `fabrica-<build>`) + carimbo da primária, que pinta o fundo do ícone: trocar só a cor também muda a URL. Com `?v=`, cache de um ano. Gerado uma vez por (tema, variante) no processo (`createRenderMemo`, `render-memo.ts`): pedidos anônimos repetidos, mesmo com query nova, não leem o storage nem rodam o sharp de novo; o substituto de uma falha não fica guardado. |
| Cores | `src/lib/platform-theme/pwa.ts` (módulo puro) | `theme_color` e `background_color` do manifest (splash) = **verde do painel** derivado da primária (`derivePlatformTheme(primaria).panel.bg`, decisão do dono). `<meta name="theme-color">` (`generateViewport` do layout raiz) segue a barra superior no tema da pessoa: Claro = painel (o visual do antigo Padrão, ZC-79); Escuro = `elevation-surface-raised`. `ThemeColorSync` atualiza a cor quando a pessoa troca o tema. |
| iOS | `generateMetadata` do layout raiz | `appleWebApp` (`capable`, título "Zaturno", `statusBarStyle: "black"`: barra preta e conteúdo abaixo dela) e o `apple-touch-icon` de `platformIcons` (de fábrica, `zaturno-apple-icon-180.png`; enviado, a variante `apple-180`). |
| Service worker | `src/app/sw.js/route.ts` com o código de `src/features/pwa/service-worker-source.ts` | Ver "Service worker" abaixo. Registrado por `ServiceWorkerRegistrar` (layout raiz) só em produção e só com suporte, em `/sw.js?v=<versão>`, `scope: "/"`, `updateViaCache: "none"`. Fora de produção, remove o `/sw.js` que tenha sobrado. |
| Página offline | `src/app/offline.html/route.ts` + `src/features/pwa/offline-page.ts` | HTML autossuficiente em pt-BR ("Você está sem conexão", "Tentar novamente", recarga automática no evento `online`). Cores do Tema nos temas claro e escuro, no tema da pessoa (`themeModeScript`, mesmo `localStorage`), e o logo com nome embutido como data URI (`loadPlatformLogoImages`, gerado uma vez por versão dos arquivos no processo; falha de leitura não fica guardada). Logo indisponível → o nome em texto. |
| Margens | `globals.css` (`safe-area*`) | `viewport-fit=cover` + `env(safe-area-inset-*)` onde a tela encosta na borda — ver o guia de tema, "Margens do notch e da barra de gestos". |

## Analytics (Umami)

- O layout raiz carrega o script do Umami do host (`https://analytics.nandoburgos.dev/script.js`, container em
  `/home/umami`) com `next/script` (`afterInteractive`), em todas as páginas, inclusive no app instalado.
- Id do site e domínios em `src/lib/analytics/umami.ts`. O id é público; `data-domains` restringe a contagem a
  `zaturno.com.br` e `zaturno.nandoburgos.dev`, então dev, prévias e localhost não geram visitas.
- Novo domínio de produção: acrescente em `UMAMI_DOMAINS`. Teste: `__tests__/lib/umami.test.ts`.

## Service worker

- **Nunca guarda página, API, sessão nem dado.** O CRM é multiempresa e em tempo real (Pusher, TanStack Query): com
  a rede de volta, nada vem de cache velho.
- `install`: guarda só `/offline.html?v=<versão>` (`cache: "reload"`) e chama `skipWaiting`.
- `activate`: apaga os caches `zaturno-offline-*` de outra versão (não mexe em caches alheios) e chama `clients.claim`.
- `fetch`: intercepta **só navegação GET** (`request.mode === "navigate"`): rede primeiro; se a rede falhar, a página
  offline guardada; a resposta da rede nunca é gravada. Todo o resto passa direto: `/api/*`, Auth.js, `/_next/*`,
  envios de arquivo e áudio (`opus-recorder`), downloads (PDF, planilhas), Pusher. O `idb-keyval` (fila de visitas
  sem internet) não é afetado.
- `/_next/static` **não** é guardado: o cache HTTP desses arquivos já é imutável, e evita qualquer versão presa.
- **Versão** = `pwaVersionStamp`: `APP_BUILD_ID` (`next.config.ts`: commit na Vercel, `SOURCE_COMMIT` ou o instante
  do build no Docker) + hash da primária e das versões dos arquivos do Tema. Um deploy ou uma troca no Tema muda a URL
  `/sw.js?v=…` (o layout recarrega pelo tempo real do Tema), o navegador instala o service worker novo e ele assume na
  hora, refazendo a página offline. A rota `/sw.js` responde `no-store` e valida a versão (`/^[\w.-]{1,80}$/`;
  inválida → a do build).

## Acesso sem sessão

- `/manifest.webmanifest`, `/sw.js` e `/offline.html` ficam **fora do `matcher`** do middleware pela extensão
  (`.webmanifest`, `.js`, `.html`); os ícones estão no padrão já público `"/api/platform-theme/(.*)"`.
  **`PUBLIC_ROUTE_PATTERNS` não mudou** (o teste do middleware fixa a lista e confere com
  `unstable_doesMiddlewareMatch`). `sw.js` e `offline.html` entram em `RESERVED_SLUGS` só para a guarda de segmentos
  de `src/app` (com ponto, nunca são slug válido).
- `start_url` `/inicio`: com sessão, o início do app; sem sessão, o middleware leva a `/sign-in` (sem destino) e,
  depois de entrar, o padrão é `/inicio`. O `callbackUrl` de `/sign-in?callbackUrl=…` fica dentro do escopo `/`.
- A sessão (JWT do Auth.js) é um cookie persistente com o `maxAge` da integração Autenticação: fechar e reabrir o
  app mantém a sessão.

## Botão voltar (estratégia do Opex, ZC-59)

O voltar do aparelho (botão ou gesto do Android, deslize da borda no iOS) desfaz o último passo da pessoa. A regra
veio do Opex: **só a troca de tela** (mudança de caminho por link, `router.push` ou redirecionamento) entra no
histórico; o que muda dentro da tela reescreve a entrada atual (`replaceState`). Vale também no navegador do
computador.

| Tela ou elemento | Entra no histórico | Voltar do aparelho |
|---|---|---|
| Troca de tela (menu, cards, links, `router.push`) | Sim, uma entrada | Volta para a tela anterior |
| Abas e sub-abas (`useTabRoute`: Configurações, Dashboard, Carteira, Ficha do cliente, Produto, Curso, Integrações…) | Não | Sai da tela; a URL continua apontando a aba (link e recarga) |
| Redirecionamento para a aba (base, aba inválida, parâmetro antigo) | Não | — |
| Filtros, busca, paginação e `?action=create` | Não | Volta para a tela anterior; na volta, os filtros voltam pela URL ou pela trilha (`list-return.ts`) |
| Atendimento: abrir conversa pela lista | **Sim** (divergência do Opex, decisão do dono) | Fecha a conversa e mostra a lista; o próximo toque sai |
| Atendimento: abrir por link (`?conversa=`), trocar de conversa, painel do cliente | Não | Sai do Atendimento |
| Gaveta do menu | Não | Volta a tela anterior e a gaveta fecha junto (fecha a cada troca de rota) |
| Diálogos, folhas e popovers | Não (decisão do dono) | Volta a tela anterior; o diálogo desmonta com a página |
| Formulário com alteração (produto, oferta, campanha, curso, planos, termos, guias, landing) | Uma sentinela, só enquanto houver alteração | Abre o aviso; "Descartar"/"Salvar" seguem para a tela anterior. Salvar sem sair não deixa entrada sobrando |
| Cadastro novo salvo (produto, oferta, campanha) | O "novo" é trocado pelo item, sem sentinela | Volta para a lista, não para o formulário vazio |
| Entrada, cadastro e configuração inicial (`navigateTo` = `location.replace`) | Não | Não volta para `/sign-in` (com sessão, o middleware devolveria ao app: laço) |
| Primeira tela do app (`/inicio` → empresa, redirecionamento do servidor) | — | Fecha o app (Android) |

Onde vive: `useTabRoute` (`layout/tabs`), `useUrlFilters`/`pushUrlParams` (`cadastros/hooks`), `useInboxHistory`
(`conversations/hooks`), `AppShell` (gaveta), `useUnsavedChangesGuard` + `NavigationGuardProvider` (`settle`) e
`features/auth/navigate.ts`. Detalhes em `aicontext/abas-com-caminho-proprio.md` e no guia de UI ("Alterações não
salvas", "Gaveta").

Limites: a entrada com Google deixa as páginas do Google no histórico (fora do app); no iOS o voltar é só o deslize
da borda.

## Limitações conhecidas

- **iOS**: o app instalado tem cookies separados do Safari (é preciso entrar uma vez dentro do app). O login com
  Google sai do escopo e pode terminar na janela do Safari aberta por cima, deixando a sessão fora do app. Sem
  `apple-touch-startup-image`, a splash do iOS é simples.
- Dentro de um CRM no tema Claro, a barra superior é a superfície neutra; a barra do sistema fica no verde do painel
  (o PWA é da plataforma).
- Painéis flutuantes dos guias (`FloatingSurface`) e diálogos centrados do shadcn (`ui/dialog`) usam margens fixas,
  sem os recuos de notch.

## Validação manual (fora do Vitest)

Exige build de produção e HTTPS, por exemplo na prévia da `qa` na Vercel:

- Lighthouse ou o painel Application mostra o app como instalável, sem erros no manifest.
- Android: o ícone maskable aparece sem corte, a splash usa a cor da plataforma e o app abre sem barra de URL.
- iOS: usa o `apple-touch-icon` e abre em tela cheia.
- Sem rede, a navegação mostra a página offline.
- Depois de um deploy, o app instalado passa a usar a versão nova.
- As margens do notch e da barra de gestos ficam corretas no aparelho.
- Voltar (Android instalado e iOS pela Tela de Início): na primeira tela fecha o app; lista → detalhe → voltar
  retorna à lista com os filtros; trocar três abas e voltar sai da tela; Atendimento: abrir conversa → voltar mostra
  a lista → voltar sai; gaveta aberta → voltar fecha a gaveta e volta a tela; formulário com alteração → voltar abre o
  aviso e "Descartar" segue; salvar sem sair → um único voltar sai; depois de entrar, o voltar não mostra a entrada;
  voltar/avançar repetidos não prendem em laço; no computador, voltar/avançar entre telas e a proteção continuam.

## Fora de escopo

Notificações push (Web Push), uso offline com dados (cache de API, fila de mutações), um app por empresa (manifest
com a marca e `start_url` de cada CRM), APK (TWA/Capacitor) e lojas.

## Testes

`__tests__/lib/platform-theme/pwa.test.ts`, `__tests__/app/manifest.test.ts`,
`__tests__/features/platform-theme/pwa-icon-route.test.ts`, `__tests__/features/pwa/service-worker.test.ts`
(executa o service worker num `self` simulado), `__tests__/app/offline-route.test.ts`,
`__tests__/features/pwa/service-worker-registrar.test.tsx`, `__tests__/features/pwa/theme-color-sync.test.tsx`,
`__tests__/features/auth/middleware.test.ts` (rotas do PWA sem sessão, demais protegidas),
`__tests__/app/root-layout-platform-theme.test.tsx` (viewport e `appleWebApp`), os do voltar (ZC-59:
`__tests__/features/layout/{use-tab-route,navigation-guard,app-shell-drawer}.test.tsx`,
`__tests__/features/conversations/inbox-history.test.tsx`, `__tests__/features/auth/navigate.test.ts` e o cadastro novo
em `__tests__/features/products/product-form-unsaved.test.tsx`) e
`__tests__/components/safe-area-contract.test.tsx` (utilitários `safe-area*`, Drawer, Modal, Sheet, barra em lote e
visualizador de mídia; a moldura, a entrada e a landing têm a asserção nos próprios testes).
