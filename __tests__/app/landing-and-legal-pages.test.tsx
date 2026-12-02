import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getAuthEntry: vi.fn(), signupOpen: vi.fn(), plans: vi.fn(), currentLegal: vi.fn(), landing: vi.fn(), subscribe: vi.fn() }))

vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'crm.test', 'x-forwarded-proto': 'https' }) }))
vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/auth/services/signup-settings', () => ({ isSignupAvailable: mocks.signupOpen }))
vi.mock('@/features/plans/services/plans-service', () => ({ getPublicPlans: mocks.plans }))
vi.mock('@/features/legal/services/legal-service', () => ({ getCurrentLegal: mocks.currentLegal }))
vi.mock('@/features/landing/services/landing-service', () => ({ getPublicLandingContent: mocks.landing }))
vi.mock('@/features/billing/services/public-subscribe-state', () => ({ getPublicSubscribeState: mocks.subscribe }))
vi.mock('@/features/landing/components/LandingPage', () => ({ LandingPage: () => null }))
vi.mock('@/features/legal/components/PublicLegalPage', () => ({ PublicLegalPage: () => null }))
vi.mock('@/features/legal/components/PublicDataDeletionPage', () => ({ PublicDataDeletionPage: () => null }))

import Home, { generateMetadata } from '@/app/page'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'
import TermosPage from '@/app/termos/page'
import PrivacidadePage from '@/app/privacidade/page'
import ExclusaoDeDadosPage, { metadata as exclusaoMetadata } from '@/app/exclusao-de-dados/page'
import { PublicDataDeletionPage } from '@/features/legal/components/PublicDataDeletionPage'
import { LandingPage } from '@/features/landing/components/LandingPage'
import { PublicLegalPage } from '@/features/legal/components/PublicLegalPage'

const plans = [{ id: 'a', nome: 'Essencial', publico: '', precoMensal: 99, precoAnualMensal: 89.1, precoAnualTotal: 1069.2, beneficios: [{ rotulo: 'x', feature: 'clientes', valor: 10 }], destaque: false }]
type Element = { type: unknown; props: Record<string, unknown> }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signupOpen.mockResolvedValue(true)
  mocks.plans.mockResolvedValue(plans)
  mocks.landing.mockResolvedValue(DEFAULT_LANDING_CONTENT)
  mocks.subscribe.mockResolvedValue({ disponivel: true, textoBotao: 'Assinar' })
})

describe('página de apresentação em / (ZC-9)', () => {
  it('sem sessão: renderiza a página (não redireciona ao login) com o cadastro e os planos ativos', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    const element = (await Home()) as Element
    expect(element.type).toBe(LandingPage)
    expect(element.props).toEqual({ signedIn: false, signupOpen: true, plans, subscribe: { disponivel: true, textoBotao: 'Assinar' }, content: DEFAULT_LANDING_CONTENT })
  })

  it('com sessão (inclusive sem perfil ativo): "Acessar meus CRMs"; cadastro fechado chega à página', async () => {
    mocks.signupOpen.mockResolvedValue(false)
    for (const entry of [{ status: 'ok', ctx: {} }, { status: 'no-profile' }]) {
      mocks.getAuthEntry.mockResolvedValue(entry)
      expect(((await Home()) as Element).props).toMatchObject({ signedIn: true, signupOpen: false })
    }
  })

  it('indexável, com título e descrição de marketing (de fábrica)', async () => {
    const metadata = await generateMetadata()
    expect(metadata.robots).toEqual({ index: true, follow: true })
    expect(metadata.title).toEqual({ absolute: expect.stringContaining('Zaturno CRM') })
    expect(typeof metadata.description).toBe('string')
  })

  it('ZC-14: título, descrição e conteúdo vêm da versão vigente da integração Landing Page', async () => {
    const content = { ...DEFAULT_LANDING_CONTENT, seo: { titulo: 'Título publicado', descricao: 'Descrição publicada' } }
    mocks.landing.mockResolvedValue(content)
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    expect(await generateMetadata()).toMatchObject({
      title: { absolute: 'Título publicado' },
      description: 'Descrição publicada',
      robots: { index: true, follow: true },
      // ZC-58: canônico e Open Graph na origem pública da requisição.
      alternates: { canonical: '/' },
      openGraph: { title: 'Título publicado', url: '/', locale: 'pt_BR' },
    })
    expect(String((await generateMetadata()).metadataBase)).toBe('https://crm.test/')
    expect(((await Home()) as Element).props.content).toBe(content)
  })
})

describe('/termos e /privacidade', () => {
  it('mostram a versão vigente de cada documento, ou o aviso de não publicado', async () => {
    const legal = { versao: 2 }
    mocks.currentLegal.mockResolvedValue(legal)
    expect(((await TermosPage()) as Element).props).toEqual({ title: 'Termos de uso', legal, pick: 'termosDeUso' })
    expect(((await PrivacidadePage()) as Element)).toMatchObject({ type: PublicLegalPage, props: { title: 'Política de privacidade', legal, pick: 'politicaPrivacidade' } })
    mocks.currentLegal.mockResolvedValue(null)
    expect(((await TermosPage()) as Element).props.legal).toBeNull()
  })
})

describe('/exclusao-de-dados (ZC-80)', () => {
  it('página pública indexável com as instruções, sem ler sessão nem banco', () => {
    expect((ExclusaoDeDadosPage() as unknown as Element).type).toBe(PublicDataDeletionPage)
    expect(exclusaoMetadata).toMatchObject({ title: 'Exclusão de conta e de dados', robots: { index: true, follow: true } })
    expect(mocks.getAuthEntry).not.toHaveBeenCalled()
    expect(mocks.currentLegal).not.toHaveBeenCalled()
  })
})
