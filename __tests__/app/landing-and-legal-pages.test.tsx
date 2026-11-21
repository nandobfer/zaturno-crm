import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ getAuthEntry: vi.fn(), signupOpen: vi.fn(), plans: vi.fn(), currentLegal: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthEntry: mocks.getAuthEntry }))
vi.mock('@/features/auth/services/signup-settings', () => ({ isSignupAvailable: mocks.signupOpen }))
vi.mock('@/features/plans/services/plans-service', () => ({ getPublicPlans: mocks.plans }))
vi.mock('@/features/legal/services/legal-service', () => ({ getCurrentLegal: mocks.currentLegal }))
vi.mock('@/features/landing/components/LandingPage', () => ({ LandingPage: () => null }))
vi.mock('@/features/legal/components/PublicLegalPage', () => ({ PublicLegalPage: () => null }))

import Home, { metadata } from '@/app/page'
import TermosPage from '@/app/termos/page'
import PrivacidadePage from '@/app/privacidade/page'
import { LandingPage } from '@/features/landing/components/LandingPage'
import { PublicLegalPage } from '@/features/legal/components/PublicLegalPage'

const plans = [{ id: 'a', nome: 'Essencial', publico: '', preco: 99, periodo: 'mensal', beneficios: ['x'], destaque: false }]
type Element = { type: unknown; props: Record<string, unknown> }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signupOpen.mockResolvedValue(true)
  mocks.plans.mockResolvedValue(plans)
})

describe('página de apresentação em / (ZC-9)', () => {
  it('sem sessão: renderiza a página (não redireciona ao login) com o cadastro e os planos ativos', async () => {
    mocks.getAuthEntry.mockResolvedValue({ status: 'signed-out' })
    const element = (await Home()) as Element
    expect(element.type).toBe(LandingPage)
    expect(element.props).toEqual({ signedIn: false, signupOpen: true, plans })
  })

  it('com sessão (inclusive sem perfil ativo): "Acessar meus CRMs"; cadastro fechado chega à página', async () => {
    mocks.signupOpen.mockResolvedValue(false)
    for (const entry of [{ status: 'ok', ctx: {} }, { status: 'no-profile' }]) {
      mocks.getAuthEntry.mockResolvedValue(entry)
      expect(((await Home()) as Element).props).toMatchObject({ signedIn: true, signupOpen: false })
    }
  })

  it('indexável, com título e descrição de marketing', () => {
    expect(metadata.robots).toEqual({ index: true, follow: true })
    expect(metadata.title).toEqual({ absolute: expect.stringContaining('Zaturno CRM') })
    expect(typeof metadata.description).toBe('string')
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
