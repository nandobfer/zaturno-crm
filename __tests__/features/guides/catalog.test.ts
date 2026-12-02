import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDE_ROUTES, routeHref } from '@/features/guides/catalog/routes'
import { GUIDE_TARGETS, dashboardTabGuideId, guideTargetById, menuItemGuideId, targetsForRoute } from '@/features/guides/catalog/targets'
import { FACTORY_GUIDES } from '@/features/guides/factory-content'
import { guideContentSchema } from '@/features/guides/schemas'
import { matchGuideRoute, screenKeyOf } from '@/features/guides/utils/route-match'
import { RESERVED_SLUGS } from '@/lib/companies/reserved-slugs'
import { TAB_ROUTE_GROUPS, guideRouteChain } from '@/features/guides/catalog/tab-routes'

const APP = join(process.cwd(), 'src/app')

/**
 * A central de integrações (ZC-71) é um catch-all opcional que serve a lista, a integração, a aba, a seção e os
 * caminhos próprios das integrações de IA (ZC-75: "Agentes" em `ia`, "Provedores de IA" em `provedores-ia`): conta como
 * as páginas que ela substituiu.
 */
const INTEGRATIONS_CENTRAL = '(admin)/administracao/integracoes/[[...slug]]'
const CENTRAL_PAGES = ['', '/[id]', '/[id]/[aba]', '/[id]/[aba]/[secao]', '/ia', '/provedores-ia'].map((suffix) => `(admin)/administracao/integracoes${suffix}`)

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'api' ? [] : pages(path)
    if (name !== 'page.tsx') return []
    const page = relative(APP, dir)
    return page === INTEGRATIONS_CENTRAL ? CENTRAL_PAGES : [page]
  })
}

/**
 * Caminho do arquivo → padrão do catálogo: grupos `(x)` somem, `[slug]` no 1º segmento vira `{empresa}`, `[aba]` e
 * `[secao]` (abas com caminho próprio, ZC-27) viram `{aba}`/`{secao}` e os demais `[x]` viram `{id}`.
 */
const patternOf = (dir: string) =>
  `/${dir
    .split('/')
    .filter((segment) => segment && !/^\(.*\)$/.test(segment))
    .map((segment, index) => (segment === '[slug]' && index === 0 ? '{empresa}' : segment === '[aba]' ? '{aba}' : segment === '[secao]' ? '{secao}' : /^\[.*\]$/.test(segment) ? '{id}' : segment))
    .join('/')}`

const TAB_PAGE = /\{(aba|secao)\}/

/** Grupos por padrão de página (as integrações compartilham a mesma página `[aba]`). */
const GROUPS_BY_PAGE = new Map<string, typeof TAB_ROUTE_GROUPS>()
for (const group of TAB_ROUTE_GROUPS) GROUPS_BY_PAGE.set(group.pagina, [...(GROUPS_BY_PAGE.get(group.pagina) ?? []), group])

/** Página de aba → as rotas reais de cada aba, pelos grupos que a declaram. */
const expand = (pattern: string) => {
  const groups = GROUPS_BY_PAGE.get(pattern)
  return groups ? groups.flatMap((group) => group.abas.map((tab) => `${group.base}/${tab.id}`)) : [pattern]
}

/** Fora do catálogo, com o motivo: públicas, entrada, sem FAB (`/aprender`), redirecionamentos e catch-alls. */
const OUTSIDE: Record<string, string> = {
  '/': 'página pública',
  '/termos': 'página pública',
  '/privacidade': 'página pública',
  '/exclusao-de-dados': 'página pública',
  '/agente-atendente': 'página pública',
  '/agente-classificador': 'página pública',
  '/agente-assistente': 'página pública',
  '/agente-garimpeiro': 'página pública',
  '/sign-in/{id}': 'entrada',
  '/sign-up/{id}': 'entrada',
  '/forgot-password': 'entrada',
  '/reset-password': 'entrada',
  '/accept-invite': 'entrada (link do convite por e-mail, ZC-82)',
  '/{empresa}': 'redireciona à primeira tela',
  '/{empresa}/{id}': 'catch-all',
  '/{empresa}/agente-vendedor': 'endereço antigo, redireciona',
  '/administracao': 'redireciona a Empresas',
  '/administracao/{id}': 'catch-all',
}

describe('catálogo de rotas dos guias (ZC-24)', () => {
  it('toda tela logada com o assistente está no catálogo, e nenhuma pública', () => {
    // Algumas abas têm página própria além de `[aba]` (WhatsApp, que também tem os templates): o padrão se repete.
    const real = [...new Set(pages(APP).map(patternOf).filter((pattern) => !pattern.startsWith('/aprender') && !OUTSIDE[pattern]).flatMap(expand))]
    expect(real.sort()).toEqual([...GUIDE_ROUTES.map((route) => route.padrao)].sort())
  })

  it('abas com caminho próprio (ZC-27): toda página de aba tem grupo, todo grupo tem página e a tela vale de reserva', () => {
    const real = pages(APP).map(patternOf)
    const tabPages = real.filter((pattern) => TAB_PAGE.test(pattern))
    for (const page of tabPages) expect([...GROUPS_BY_PAGE.keys()], page).toContain(page)
    for (const group of TAB_ROUTE_GROUPS) {
      expect(real, group.base).toContain(group.pagina)
      expect(group.abas.length, group.base).toBeGreaterThan(0)
      expect(GUIDE_ROUTES.map((route) => route.padrao), group.reserva).toContain(group.reserva)
    }
    const padroes = GUIDE_ROUTES.map((route) => route.padrao)
    expect(new Set(padroes).size).toBe(padroes.length)
  })

  it('Configurações: uma rota por aba e por sub-aba, sem colidir com os templates do WhatsApp', () => {
    expect(matchGuideRoute('/acme/configuracoes/whatsapp')?.padrao).toBe('/{empresa}/configuracoes/whatsapp')
    expect(matchGuideRoute('/acme/configuracoes/fontes')?.padrao).toBe('/{empresa}/configuracoes/fontes')
    expect(matchGuideRoute('/acme/configuracoes/whatsapp/templates')?.padrao).toBe('/{empresa}/configuracoes/whatsapp/templates')
    expect(matchGuideRoute('/acme/configuracoes/whatsapp/templates/novo')?.padrao).toBe('/{empresa}/configuracoes/whatsapp/templates/novo')
    expect(matchGuideRoute('/acme/configuracoes/whatsapp/templates/abc123')?.padrao).toBe('/{empresa}/configuracoes/whatsapp/templates/{id}')
    expect(matchGuideRoute('/acme/configuracoes/nao-existe')).toBeNull()
    expect(GUIDE_ROUTES.find((route) => route.padrao === '/{empresa}/configuracoes/whatsapp')?.titulo).toBe('Configurações › WhatsApp')
    expect(guideRouteChain('/{empresa}/configuracoes/whatsapp/templates')).toEqual(['/{empresa}/configuracoes/whatsapp/templates', '/{empresa}/configuracoes/whatsapp', '/{empresa}/configuracoes'])
    expect(guideRouteChain('/{empresa}/campanhas/{id}/envios')).toEqual(['/{empresa}/campanhas/{id}/envios'])
  })

  it('chave da tela sem os segmentos de aba: trocar de aba não remonta a página', () => {
    expect(screenKeyOf('/acme/configuracoes/whatsapp/templates')).toBe('/acme/configuracoes')
    expect(screenKeyOf('/acme/configuracoes/fontes')).toBe('/acme/configuracoes')
    expect(screenKeyOf('/acme/configuracoes')).toBe('/acme/configuracoes')
    expect(screenKeyOf('/acme/dashboard/resultados')).toBe('/acme/dashboard')
    expect(screenKeyOf('/acme/configuracoes/whatsapp/templates/novo')).toBe('/acme/configuracoes/whatsapp/templates/novo')
    expect(screenKeyOf('/acme/campanhas/c1/envios')).toBe('/acme/campanhas/c1/envios')
  })

  it('pathname → padrão: slug vira {empresa}, estático vence dinâmico e reservado não é empresa', () => {
    expect(matchGuideRoute('/acme/dashboard')).toEqual({ padrao: '/{empresa}/dashboard', slug: 'acme' })
    expect(matchGuideRoute('/acme/campanhas/nova')?.padrao).toBe('/{empresa}/campanhas/nova')
    expect(matchGuideRoute('/acme/campanhas/64b0c0ffee/envios')?.padrao).toBe('/{empresa}/campanhas/{id}/envios')
    expect(matchGuideRoute('/administracao/integracoes/ia')?.padrao).toBe('/administracao/integracoes/ia')
    expect(matchGuideRoute('/administracao/integracoes/guides')?.padrao).toBe('/administracao/integracoes/{id}')
    expect(matchGuideRoute('/inicio')).toEqual({ padrao: '/inicio', slug: null })
    for (const path of ['/', '/sign-in', '/termos', '/aprender/cursos', '/api/guides/atual']) expect(matchGuideRoute(path), path).toBeNull()
    expect(RESERVED_SLUGS).toContain('guides')
  })

  it('routeHref monta o caminho real com a empresa; tela de item ({id}) não abre', () => {
    expect(routeHref('/{empresa}/configuracoes', 'acme', '?secao=whatsapp')).toBe('/acme/configuracoes?secao=whatsapp')
    expect(routeHref('/{empresa}/configuracoes', null)).toBeNull()
    expect(routeHref('/inicio', null)).toBe('/inicio')
    expect(routeHref('/{empresa}/produtos/{id}', 'acme')).toBeNull()
  })
})

describe('catálogo de elementos destacáveis (ZC-24)', () => {
  const source = (() => {
    const files: string[] = []
    const walk = (dir: string) => readdirSync(dir).forEach((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : /\.tsx?$/.test(name) && files.push(readFileSync(join(dir, name), 'utf8'))))
    walk(join(process.cwd(), 'src'))
    return files.join('\n')
  })()

  it('ids únicos; todo abridor existe; toda rota de elemento é do catálogo ou de uma moldura', () => {
    const ids = GUIDE_TARGETS.map((target) => target.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const target of GUIDE_TARGETS) {
      if (target.abridor) expect(guideTargetById(target.abridor), `${target.id} → ${target.abridor}`).toBeDefined()
      if (!target.rota.startsWith('shell')) expect(GUIDE_ROUTES.map((route) => route.padrao), target.id).toContain(target.rota)
    }
  })

  it('cada elemento estático aparece marcado no código (os gerados vêm das mesmas constantes da tela)', () => {
    const generated = /^(menu\.(item|secao|area)\.|dashboard\.aba\.|empresa\.aba\.)/
    for (const target of GUIDE_TARGETS.filter((item) => !generated.test(item.id))) expect(source.includes(`"${target.id}"`), target.id).toBe(true)
    expect(source).toContain('guideTarget(dashboardTabGuideId(tab))')
    expect(source).toContain('data-guide={item.company ? undefined : menuItemGuideId(item.href)}')
    expect(source).toContain('guide: companyTabGuideId(id)')
  })

  it('carteiras: o filtro "Comprou o produto" é destacável na aba Clientes, para quem vê as carteiras', () => {
    const target = guideTargetById('carteiras.clientes.comprou-produto')
    expect(target).toMatchObject({ rota: '/{empresa}/carteiras/clientes', permissoes: ['portfolios.view'] })
    expect(targetsForRoute('/{empresa}/carteiras/clientes').map((item) => item.id)).toContain('carteiras.clientes.comprou-produto')
    expect(targetsForRoute('/{empresa}/carteiras/bolsao').map((item) => item.id)).not.toContain('carteiras.clientes.comprou-produto')
  })

  it('dashboard: uma aba destacável por aba do painel; menu alcança Produtos e Configurações pela área', () => {
    expect(targetsForRoute('/{empresa}/dashboard').map((target) => target.id)).toEqual(expect.arrayContaining([dashboardTabGuideId('resultados'), dashboardTabGuideId('meu-dia'), 'dashboard.filtros', 'dashboard.painel', menuItemGuideId('/produtos')]))
    expect(guideTargetById(menuItemGuideId('/configuracoes'))?.abridor).toBe('menu.secao.empresa')
    expect(guideTargetById('menu.secao.empresa')?.abridor).toBe('menu.area.empresa')
    expect(guideTargetById('menu.area.empresa')?.abridor).toBe('menu.abrir')
    expect(targetsForRoute('/inicio').some((target) => target.id === menuItemGuideId('/produtos'))).toBe(false)
  })

  it('guias de fábrica são válidos e só destacam elementos da própria tela', () => {
    for (const factory of FACTORY_GUIDES) {
      expect(guideContentSchema.safeParse(factory.conteudo).success, factory.chave).toBe(true)
      const allowed = new Set(targetsForRoute(factory.rota).map((target) => target.id))
      for (const step of factory.conteudo.passos) for (const id of step.alvos) expect(allowed.has(id), `${factory.chave}: ${id}`).toBe(true)
    }
    const company = FACTORY_GUIDES.find((factory) => factory.chave === 'cadastro-empresa')!
    const last = company.conteudo.passos.at(-1)!
    expect(last.acoes.map((action) => action.destino + action.complemento)).toEqual(['/{empresa}/produtos', '/{empresa}/configuracoes/whatsapp/meta', '/{empresa}/configuracoes/agente/geral'])
    expect(FACTORY_GUIDES[0]!.conteudo.passos.at(-1)!.acoes[0]).toMatchObject({ rotulo: 'Ir para o cadastro da empresa', destino: '/{empresa}/empresa' })
  })
})
