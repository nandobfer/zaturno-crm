/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { OfferDto } from '@/features/offers/types'

const mocks = vi.hoisted(() => ({ branches: [] as Array<{ id: string; nome: string; uf: string }> }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: mocks.branches, isLoading: false }) }))

import { CampaignOfferPrices } from '@/features/campaigns/components/wizard/CampaignOfferPrices'
import { campaignPriceUfs } from '@/features/campaigns/utils/offer-price-ufs'

const BRANCHES = [
  { id: 'cascavel', nome: 'Cascavel', uf: 'PR' },
  { id: 'chapeco', nome: 'Chapecó', uf: 'SC' },
  { id: 'erechim', nome: 'Erechim', uf: 'RS' },
]

describe('UFs do preço da oferta na campanha', () => {
  it('filiais do segmento que também estão na oferta; "todas" de um lado vale as do outro', () => {
    expect(campaignPriceUfs(BRANCHES, ['cascavel', 'erechim'], 'todas', [])).toEqual({ ufs: ['PR', 'RS'], semFilialEmComum: false })
    expect(campaignPriceUfs(BRANCHES, 'todas', [{ id: 'chapeco' }], ['SC'])).toEqual({ ufs: ['SC'], semFilialEmComum: false })
    expect(campaignPriceUfs(BRANCHES, ['cascavel', 'chapeco'], [{ id: 'chapeco' }, { id: 'erechim' }], ['RS', 'SC'])).toEqual({ ufs: ['SC'], semFilialEmComum: false })
  })

  it('sem filial em comum: avisa e usa as UFs da oferta; empresa sem filiais = Todas as UFs', () => {
    expect(campaignPriceUfs(BRANCHES, ['cascavel'], [{ id: 'erechim' }], ['RS'])).toEqual({ ufs: ['RS'], semFilialEmComum: true })
    expect(campaignPriceUfs([], 'todas', 'todas', [])).toEqual({ ufs: [], semFilialEmComum: false })
  })
})

describe('CampaignOfferPrices', () => {
  const offer = {
    id: 'o1',
    filiais: 'todas',
    ufs: ['PR', 'RS', 'SC'],
    vigenciaDias: { inicio: '2026-01-01', fim: '', indeterminada: true },
    itens: [
      {
        id: 'i1',
        sku: '132621',
        nome: 'Pneu',
        unidade: 'un',
        precosCondicoes: {}, linhas: [{ uf: '*', desconto: { tipo: 'percentual', valor: 10 }, condicoes: {} }],
        precosBase: [
          { uf: '*', desde: '2026-01-01', valor: 1500 },
          { uf: 'SC', desde: '2026-01-01', valor: 1420 },
        ],
      },
    ],
  } as unknown as OfferDto

  afterEach(() => cleanup())

  it('faixa nas UFs do segmento com o detalhe por UF; UFs sem preço próprio em "Demais UFs"', () => {
    mocks.branches = BRANCHES
    render(<CampaignOfferPrices offer={offer} segmento={['cascavel', 'chapeco', 'erechim']} />)
    expect(screen.getByText(/filiais do segmento que estão na oferta: PR, RS, SC/)).toBeTruthy()
    const chips = screen.getByRole('list', { name: 'Preço por UF' }).textContent?.replace(/ /g, ' ')
    expect(chips).toContain('SCR$ 1.278,00')
    expect(chips).toContain('Demais UFsR$ 1.350,00')
  })

  it('segmento só com uma UF: preço único, sem chips', () => {
    mocks.branches = BRANCHES
    render(<CampaignOfferPrices offer={offer} segmento={['chapeco']} />)
    expect(screen.getByText(/que estão na oferta: SC/)).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Preço por UF' })).toBeNull()
  })

  it('oferta sem filial do segmento: aviso', () => {
    mocks.branches = BRANCHES
    render(<CampaignOfferPrices offer={{ ...offer, filiais: [{ id: 'erechim', nome: 'Erechim' }], ufs: ['RS'] }} segmento={['cascavel']} />)
    expect(screen.getByRole('alert').textContent).toContain('A oferta não vale para nenhuma filial do segmento')
  })

  it('produto sem preço nas UFs fica de fora; produto grátis (R$ 0,00) entra como brinde (ZC-35)', () => {
    mocks.branches = BRANCHES
    const linhas = [{ uf: '*', desconto: { tipo: 'percentual', valor: 0 }, condicoes: {} }]
    const semPreco = { ...offer.itens[0]!, id: 'i2', sku: 'QA-0001', nome: 'Produto QA', precosCondicoes: {}, linhas, precosBase: [{ uf: '*', desde: '2026-01-01', valor: null }] }
    const brinde = { ...offer.itens[0]!, id: 'i3', sku: 'QA-0002', nome: 'Chaveiro', precosCondicoes: {}, linhas, precosBase: [{ uf: '*', desde: '2026-01-01', valor: 0 }] }
    render(<CampaignOfferPrices offer={{ ...offer, itens: [...offer.itens, semPreco, brinde] } as OfferDto} segmento={['chapeco']} />)
    expect(screen.getByText(/Pneu/)).toBeTruthy()
    expect(screen.queryByText(/Produto QA/)).toBeNull()
    expect(screen.getByText(/Chaveiro/)).toBeTruthy()
  })
})
