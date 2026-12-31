/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ perms: new Set<string>(), journey: vi.fn(), campaigns: vi.fn(), forms: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ can: (key: string) => mocks.perms.has(key), canAny: (keys: string[]) => keys.some((key) => mocks.perms.has(key)) }),
}))
vi.mock('@/features/marketing/hooks/useMarketing', () => ({ useMarketingRealtime: vi.fn(), useLeadJourney: mocks.journey, useMarketingCampaigns: mocks.campaigns, useMarketingForms: mocks.forms }))
vi.mock('@/features/marketing/components/consent/ContactMarketingCard', () => ({ ContactMarketingCard: ({ contact }: { contact: { nome: string } }) => <p>{`autorização de ${contact.nome}`}</p> }))

vi.mock('@/features/marketing/components/conversions/ConversionHistorySection', () => ({ ConversionHistorySection: ({ leadId }: { leadId: string }) => <p>{`conversões de ${leadId}`}</p> }))

import { JourneySection } from '@/features/marketing/components/journey/JourneySection'
import { OriginBadge } from '@/features/marketing/components/journey/OriginBadge'
import { OriginFilters } from '@/features/marketing/components/journey/OriginFilters'
import { ORIGIN_CLASSES, ORIGIN_LABELS } from '@/features/marketing/constants'

const interaction = (id: string, titulo: string, natureza: string) => ({ id, classificacao: 'anuncio_whatsapp', label: 'Anúncio do WhatsApp', natureza, titulo, canal: 'WhatsApp', fonte: 'Meta', campanha: null, conjunto: null, anuncio: null, ocorridaEm: '2026-12-01T12:00:00.000Z' })
const first = interaction('a', 'Anúncio A', 'aquisicao')
const last = interaction('b', 'Anúncio B', 'posterior')
const contacts = [{ id: 'c1', nome: 'Ana' }]

beforeEach(() => {
  mocks.perms = new Set(['marketing.view'])
  mocks.forms.mockReturnValue({ data: [{ id: 'frm', nome: 'Pedido' }] })
  mocks.campaigns.mockReturnValue({ data: [{ id: 'cmp', nome: 'Verão' }] })
  mocks.journey.mockReturnValue({
    isLoading: false,
    isError: false,
    data: { aquisicao: { classificacao: 'anuncio_whatsapp', label: 'Anúncio do WhatsApp', em: first.ocorridaEm }, primeira: first, ultima: last, interacoes: [last, first], page: 1, limit: 10, total: 2 },
  })
})
afterEach(() => cleanup())

describe('Origem e jornada', () => {
  it('mostra as interações e a autorização de cada contato', () => {
    render(<JourneySection leadId="l1" contacts={contacts} />)
    expect(screen.getByText('Anúncio A')).toBeTruthy()
    expect(screen.getByText('Anúncio B')).toBeTruthy()
    expect(screen.getByText('autorização de Ana')).toBeTruthy()
    expect(screen.getByText('conversões de l1')).toBeTruthy()
  })

  it('mostra o vínculo do site com a conversa; sem ele, diz que não há evidência (ZC-97)', () => {
    const view = render(<JourneySection leadId="l1" contacts={contacts} />)
    expect(screen.getByText(/Sem evidência de vínculo com o site/)).toBeTruthy()
    view.unmount()
    const current = mocks.journey()
    mocks.journey.mockReturnValue({ ...current, data: { ...current.data, vinculoSite: { site: 'Loja', em: first.ocorridaEm }, interacoes: [{ ...first, vinculoEm: first.ocorridaEm }] } })
    render(<JourneySection leadId="l1" contacts={contacts} />)
    expect(screen.getByText(/vínculo confirmado por referência \(Loja\)/)).toBeTruthy()
    expect(screen.getByText(/Conversa no WhatsApp confirmada por referência/)).toBeTruthy()
  })

  it('só com a permissão de autorização, não consulta a jornada; sem nenhuma, não aparece', () => {
    mocks.journey.mockClear()
    mocks.perms = new Set(['marketing.consent'])
    const view = render(<JourneySection leadId="l1" contacts={contacts} />)
    expect(screen.getByText('autorização de Ana')).toBeTruthy()
    expect(mocks.journey).not.toHaveBeenCalled()
    expect(screen.queryByText('conversões de l1')).toBeNull()
    view.unmount()
    mocks.perms = new Set()
    expect(render(<JourneySection leadId="l1" contacts={contacts} />).container.textContent).toBe('')
  })

  it.each(ORIGIN_CLASSES)('o selo de origem renderiza a classe %s', (classificacao) => {
    render(<OriginBadge origin={{ classificacao, label: ORIGIN_LABELS[classificacao] } as never} />)
    expect(screen.getByTestId('origin-badge').querySelector('svg')).toBeTruthy()
  })

  it('filtros do funil só com marketing.view', () => {
    const props = { origem: '', campanha: '', interacao: '', onChange: vi.fn() }
    const view = render(<OriginFilters {...props} />)
    for (const name of ['Origem', 'Campanha publicitária', 'Momento da origem']) expect(screen.getByRole('combobox', { name })).toBeTruthy()
    view.unmount()
    mocks.perms = new Set()
    expect(render(<OriginFilters {...props} />).container.textContent).toBe('')
  })
})
