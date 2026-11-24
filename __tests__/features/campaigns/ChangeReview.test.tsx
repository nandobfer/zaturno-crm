/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/** Aprovação da alteração de campanha em andamento e o histórico com o que mudou (#293). */

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(), replace: vi.fn(), userId: 'u1', can: vi.fn<(permission: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'acme' }),
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, post: mocks.post, delete: mocks.delete },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ userId: mocks.userId, isLoading: false, can: mocks.can, canAny: () => true, canAll: () => true }),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { _id: mocks.userId, nome: 'Ana', empresas: [{ slug: 'acme', nome: 'Acme Pneus' }] } }),
}))

vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))

import { ChangeReview } from '@/features/campaigns/components/change/ChangeReview'
import { CampaignHistory } from '@/features/campaigns/components/detail/CampaignHistory'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import type { CampaignDetailDto, CampaignPendingChangeDto } from '@/features/campaigns/types'

const SENT = '2026-11-10T13:00:00.000Z'
const change: CampaignPendingChangeDto = {
  enviadaPor: { id: 'u2', nome: 'Bruno' },
  enviadaEm: SENT,
  mudancas: [{ campo: 'Data fim', antes: '30/11/2026', depois: '15/12/2026' }],
  input: { ...DEFAULT_CAMPAIGN, nome: 'Safra', whatsappNumberId: 'd0d0d0d0d0d0d0d0d0d0d0d0', periodo: { inicio: '2026-11-01', fim: '2026-12-15' } },
}
const campaign = { id: 'c1', codigo: 'CMP-0001', nome: 'Safra', status: 'em_disparo', publicoEstimado: { contatos: 10, clientes: 8 }, historico: [], agendaInicio: null, periodo: { inicio: '2026-11-01', fim: '2026-11-30' }, disparo: { iniciadoEm: null, concluidoEm: null } } as unknown as CampaignDetailDto

function renderReview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ChangeReview campaign={campaign} change={change} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.userId = 'u1'
  mocks.can.mockImplementation(() => true)
  mocks.get.mockImplementation(() => Promise.resolve({ data: { success: true, data: [] } }))
  mocks.post.mockImplementation(() => Promise.resolve({ data: { success: true, data: campaign } }))
})
afterEach(() => cleanup())

describe('revisão da alteração', () => {
  it('mostra o que mudou (antes → depois) e aprova mandando a versão revisada', async () => {
    renderReview()
    const diff = document.querySelector('dl[aria-label="O que mudou"]') as HTMLElement
    expect(within(diff).getByText('30/11/2026')).toBeTruthy()
    expect(within(diff).getByText('15/12/2026')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Retirar alteração/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Aprovar alteração/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/c1/change/approve', { versao: SENT }))
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/acme/campanhas/c1'))
  })

  it('recusa ao aprovar: o motivo aparece na tela e a alteração continua pendente', async () => {
    mocks.post.mockRejectedValue(new Error('A alteração foi recusada. A alteração continua aguardando aprovação.'))
    renderReview()
    fireEvent.click(screen.getByRole('button', { name: /Aprovar alteração/ }))
    expect((await screen.findByRole('alert')).textContent).toContain('A alteração continua aguardando aprovação.')
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('quem enviou retira a alteração e, ao aprovar, passa pela autoaprovação', async () => {
    mocks.userId = 'u2'
    mocks.delete.mockImplementation(() => Promise.resolve({ data: { success: true, data: campaign } }))
    renderReview()
    fireEvent.click(screen.getByRole('button', { name: /Aprovar alteração/ }))
    expect(await screen.findByText('Você enviou esta alteração, tem certeza que deseja aprová-la?')).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/ }))
    fireEvent.click(screen.getByRole('button', { name: /Retirar alteração/ }))
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith('/acme/campaigns/c1/change'))
  })
})

describe('histórico com as alterações', () => {
  it('a alteração aprovada abre o que mudou; descarte automático não mostra quem fez', () => {
    render(
      <CampaignHistory
        items={[
          { acao: 'alteracao_aprovar', label: 'Alteração aprovada', userNome: 'Carla', observacao: null, em: '2026-11-11T10:00:00Z', diff: change.mudancas },
          { acao: 'alteracao_descartar_encerrada', label: 'Alteração descartada: campanha encerrada', userNome: 'Sistema', observacao: null, em: '2026-12-16T10:00:00Z' },
        ]}
      />,
    )
    expect(screen.queryByText('15/12/2026')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Alteração aprovada/ }))
    expect(screen.getByText('15/12/2026')).toBeTruthy()
    expect(screen.getByText('Alteração descartada: campanha encerrada').parentElement?.textContent).not.toContain('por Sistema')
  })
})
