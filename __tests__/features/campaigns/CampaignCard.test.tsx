/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ post: vi.fn(), push: vi.fn(), can: vi.fn((_key: string) => true), userId: 'u1' }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can, userId: mocks.userId }) }))

import { CampaignCard, CampaignCardSkeleton } from '@/features/campaigns/components/list/CampaignCard'
import type { CampaignListItemDto } from '@/features/campaigns/types'

const dispatch = (over: Partial<CampaignListItemDto['disparo']> = {}): CampaignListItemDto['disparo'] => ({
  iniciadoEm: null, concluidoEm: null, leads: 0, ...over,
})
const campaign = (over: Partial<CampaignListItemDto> = {}): CampaignListItemDto => ({
  id: 'c1', codigo: 'CMP-0007', nome: 'Safra de pneus', objetivo: 'Girar estoque', status: 'rascunho',
  oferta: { id: 'o1', nome: 'Safra 2026', situacao: 'vigente' }, publicoEstimado: { contatos: 1240, clientes: 900 },
  ofertaModo: 'oferta', produtosAvulsos: 0, periodo: { inicio: null, fim: null }, criadaPor: null, aprovacaoResumo: null,
  agendaInicio: '2026-10-05T11:30:00Z', terminoPrevisto: '2026-10-12T20:30:00Z', disparo: dispatch(),
  submetidaPor: null, criadaEm: '2026-10-01T12:00:00Z', ...over,
})

function renderCard(value: CampaignListItemDto) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CampaignCard campaign={value} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.userId = 'u1'
  mocks.post.mockResolvedValue({ data: { success: true, data: { id: 'c1', status: 'aguardando_aprovacao' } } })
})
afterEach(() => cleanup())

describe('CampaignCard', () => {
  it('mostra o período da campanha, quem criou, quem aprovou e o selo de autoaprovação com a justificativa', () => {
    renderCard(
      campaign({
        status: 'agendada',
        periodo: { inicio: '2026-10-15', fim: '2026-11-30' },
        criadaPor: { id: 'u1', nome: 'Ana Souza' },
        aprovacaoResumo: { por: 'Ana Souza', em: '2026-10-14T15:00:00Z', auto: true, justificativa: 'Gerente de férias, campanha urgente' },
      }),
    )
    expect(screen.getByTestId('card-period').textContent).toBe('15/10/2026 a 30/11/2026')
    const people = screen.getByTestId('campaign-card-people')
    expect(people.textContent).toContain('Criada por Ana Souza')
    expect(people.textContent).toContain('Aprovada por Ana Souza em 14/10/2026')
    expect(people.textContent).toContain('Autoaprovada')
    expect(people.textContent).toContain('Gerente de férias, campanha urgente')
  })

  it('sem oferta e com produtos avulsos o card diz o que a campanha divulga; aprovação comum sem selo', () => {
    const { unmount } = renderCard(campaign({ ofertaModo: 'nenhuma', oferta: null }))
    expect(screen.getByText('Sem oferta')).toBeTruthy()
    expect(screen.getByText('Defina o período')).toBeTruthy()
    unmount()
    renderCard(campaign({ ofertaModo: 'produtos', oferta: null, produtosAvulsos: 3, aprovacaoResumo: { por: 'Bruno', em: '2026-10-14T15:00:00Z', auto: false, justificativa: null } }))
    expect(screen.getByText('3 produtos avulsos')).toBeTruthy()
    expect(screen.getByTestId('campaign-card-people').textContent).not.toContain('Autoaprovada')
  })

  it('o card inteiro leva ao detalhe; metadados sem caixas', () => {
    renderCard(campaign())
    const link = screen.getByTestId('campaign-card-link')
    expect(link.getAttribute('href')).toBe('/acme/campanhas/c1')
    expect(link.getAttribute('aria-label')).toBe('Abrir campanha CMP-0007 · Safra de pneus')
    expect(screen.getByText('Safra 2026')).toBeTruthy()
  })

  it('rascunho: Editar em ícone e Submeter como ação principal, sem abrir o detalhe', async () => {
    renderCard(campaign())
    const edit = screen.getByRole('button', { name: 'Editar campanha' })
    expect(edit.textContent).toBe('')
    fireEvent.click(edit)
    expect(mocks.push).toHaveBeenCalledWith('/acme/campanhas/c1')
    fireEvent.click(screen.getByRole('button', { name: 'Submeter' }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/c1/submit', {}))
  })

  it('sem campaigns.edit/submit: só "Ver campanha"', () => {
    mocks.can.mockReturnValue(false)
    renderCard(campaign())
    expect(screen.getByRole('button', { name: 'Ver campanha' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Submeter' })).toBeNull()
  })

  it('aguardando aprovação: quem submeteu vê Retirar e o aviso; outra pessoa vê Revisar', () => {
    renderCard(campaign({ status: 'aguardando_aprovacao', submetidaPor: 'u1' }))
    expect(screen.getByRole('button', { name: 'Retirar da aprovação' })).toBeTruthy()
    expect(screen.getByText('Aguardando aprovação de outra pessoa')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Revisar' })).toBeNull()
    cleanup()
    mocks.userId = 'u2'
    renderCard(campaign({ status: 'aguardando_aprovacao', submetidaPor: 'u1' }))
    expect(screen.getByRole('link', { name: 'Revisar' }).getAttribute('href')).toBe('/acme/campanhas/c1')
  })

  it('em disparo: status no selo, sem controles do disparo (em desenvolvimento)', () => {
    renderCard(campaign({ status: 'em_disparo', disparo: dispatch({ leads: 41 }) }))
    expect(screen.getByText('Em envio').closest('[data-status]')?.getAttribute('data-status')).toBe('em_disparo')
    expect(screen.queryByRole('button', { name: 'Pausar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mais ações' })).toBeNull()
  })

  it('alteração aguardando aprovação (#293): selo, rodapé com quem enviou e Revisar alteração para quem aprova', () => {
    const pending = { alteracaoPendente: { enviadaPor: { id: 'u2', nome: 'Bruno' }, enviadaEm: '2026-11-10T13:00:00Z' } }
    renderCard(campaign({ status: 'em_disparo', disparo: dispatch(), ...pending }))
    expect(screen.getByTestId('pending-change-badge').textContent).toBe('Alteração aguardando aprovação')
    expect(screen.getByText('Alteração aguardando aprovação de Bruno')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Revisar alteração' }).getAttribute('href')).toBe('/acme/campanhas/c1?alteracao=revisar')
    // Com alteração pendente ninguém edita: o ícone só abre a campanha.
    expect(screen.queryByRole('button', { name: 'Editar campanha' })).toBeNull()
    cleanup()
    mocks.can.mockImplementation((key: string) => key !== 'campaigns.approve')
    renderCard(campaign({ status: 'em_disparo', disparo: dispatch() }))
    expect(screen.queryByTestId('pending-change-badge')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Editar campanha' }))
    expect(mocks.push).toHaveBeenCalledWith('/acme/campanhas/c1?editar=1')
  })

  it('skeleton com o formato do card', () => {
    render(<CampaignCardSkeleton />)
    expect(screen.getByTestId('campaign-card-skeleton').getAttribute('aria-hidden')).toBe('true')
  })
})
