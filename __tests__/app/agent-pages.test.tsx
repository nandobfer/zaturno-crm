import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getAuthEntry: vi.fn(), signupOpen: vi.fn(), landing: vi.fn() }))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'crm.test', 'x-forwarded-proto': 'https' }) }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/auth/services/signup-settings', () => ({ isSignupAvailable: mocks.signupOpen }))
vi.mock('@/features/landing/services/landing-service', () => ({ getPublicLandingContent: mocks.landing }))
vi.mock('@/features/landing/components/agents/AgentPage', () => ({ AgentPage: () => null }))

import AtendentePage, { generateMetadata as atendenteMetadata } from '@/app/agente-atendente/page'
import ClassificadorPage, { generateMetadata as classificadorMetadata } from '@/app/agente-classificador/page'
import AssistentePage, { generateMetadata as assistenteMetadata } from '@/app/agente-assistente/page'
import GarimpeiroPage, { generateMetadata as garimpeiroMetadata } from '@/app/agente-garimpeiro/page'
import sitemap from '@/app/sitemap'
import robots from '@/app/robots'
import { AgentPage } from '@/features/landing/components/agents/AgentPage'
import { AgentJsonLd, serializeJsonLd } from '@/features/landing/components/agents/AgentJsonLd'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'

type Element = { type: unknown; props: { children: Element[] } & Record<string, unknown> }

const ROUTES = [
  { agent: 'atendente', path: '/agente-atendente', Page: AtendentePage, metadata: atendenteMetadata },
  { agent: 'classificador', path: '/agente-classificador', Page: ClassificadorPage, metadata: classificadorMetadata },
  { agent: 'assistente', path: '/agente-assistente', Page: AssistentePage, metadata: assistenteMetadata },
  { agent: 'garimpeiro', path: '/agente-garimpeiro', Page: GarimpeiroPage, metadata: garimpeiroMetadata },
] as const

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signupOpen.mockResolvedValue(true)
  mocks.landing.mockResolvedValue(DEFAULT_LANDING_CONTENT)
  mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
})

afterEach(() => vi.unstubAllEnvs())

describe('páginas públicas dos agentes (ZC-58)', () => {
  it.each(ROUTES)('$path: sem sessão renderiza a página do agente com o conteúdo vigente e o JSON-LD', async ({ agent, path, Page }) => {
    const [jsonLd, page] = ((await Page()) as Element).props.children
    expect(page).toMatchObject({ type: AgentPage, props: { agent, signedIn: false, signupOpen: true, content: DEFAULT_LANDING_CONTENT } })
    expect(jsonLd!.type).toBe(AgentJsonLd)
    const data = jsonLd!.props.data as { '@graph': Array<{ '@type': string; url?: string }> }
    expect(data['@graph'][0]).toMatchObject({ '@type': 'WebPage', url: `https://crm.test${path}` })
    expect(data['@graph'][1]!['@type']).toBe('BreadcrumbList')
  })

  it('com sessão (inclusive sem perfil): signedIn; cadastro fechado chega à página', async () => {
    mocks.signupOpen.mockResolvedValue(false)
    for (const entry of [{ status: 'ok', ctx: {} }, { status: 'no-profile' }]) {
      mocks.getAuthEntry.mockResolvedValue(entry)
      expect(((await AtendentePage()) as Element).props.children[1]!.props).toMatchObject({ signedIn: true, signupOpen: false })
    }
  })

  it.each(ROUTES)('$path: título, descrição, canônico e Open Graph vêm da página publicada do agente', async ({ agent, path, metadata }) => {
    const content = structuredClone(DEFAULT_LANDING_CONTENT)
    content.agentes[agent].seo = { titulo: `Título ${agent}`, descricao: `Descrição ${agent}` }
    mocks.landing.mockResolvedValue(content)
    const result = await metadata()
    expect(result).toMatchObject({
      title: { absolute: `Título ${agent}` },
      description: `Descrição ${agent}`,
      alternates: { canonical: path },
      openGraph: { title: `Título ${agent}`, description: `Descrição ${agent}`, url: path, siteName: 'Zaturno CRM', locale: 'pt_BR', type: 'website' },
      twitter: { card: 'summary' },
      robots: { index: true, follow: true },
    })
    expect(String(result.metadataBase)).toBe('https://crm.test/')
  })

  it('NEXT_PUBLIC_APP_URL vale antes da origem da requisição', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://zaturno.com.br/')
    expect(String((await garimpeiroMetadata()).metadataBase)).toBe('https://zaturno.com.br/')
  })

  it('JSON-LD escapado: nenhum "<" cru dentro do script', () => {
    expect(serializeJsonLd({ name: '</script><script>alert(1)</script>' })).not.toContain('<')
  })
})

describe('sitemap e robots (ZC-58)', () => {
  it('sitemap: a landing, as 4 páginas dos agentes e os documentos legais, com endereço absoluto', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://zaturno.com.br')
    expect((await sitemap()).map((entry) => entry.url)).toEqual([
      'https://zaturno.com.br/',
      'https://zaturno.com.br/agente-atendente',
      'https://zaturno.com.br/agente-classificador',
      'https://zaturno.com.br/agente-assistente',
      'https://zaturno.com.br/agente-garimpeiro',
      'https://zaturno.com.br/termos',
      'https://zaturno.com.br/privacidade',
      'https://zaturno.com.br/exclusao-de-dados',
    ])
  })

  it('robots: libera o público, bloqueia a API e as áreas do app e aponta o sitemap', async () => {
    expect(await robots()).toEqual({
      rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/administracao', '/inicio'] },
      sitemap: 'https://crm.test/sitemap.xml',
    })
  })
})
