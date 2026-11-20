/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), userId: 'u1', can: vi.fn<(permission: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'acme' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, post: mocks.post },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ userId: mocks.userId, isLoading: false, can: mocks.can, canAny: () => true, canAll: () => true }),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { _id: mocks.userId, nome: 'Ana', empresas: [{ slug: 'acme', nome: 'Acme Pneus' }] } }),
}))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))

import { CampaignReview } from '@/features/campaigns/components/review/CampaignReview'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import type { CampaignDetailDto } from '@/features/campaigns/types'

const campaign: CampaignDetailDto = {
  id: 'c1', codigo: 'CMP-0001', nome: 'Safra', objetivo: '', status: 'aguardando_aprovacao', oferta: null,
  ofertaModo: 'oferta', produtosAvulsos: 0, periodo: { inicio: null, fim: null }, criadaPor: { id: 'u2', nome: 'Bruno' }, aprovacaoResumo: null,
  publicoEstimado: { contatos: 10, clientes: 8 }, agendaInicio: null, terminoPrevisto: null,
  disparo: {
    iniciadoEm: null, concluidoEm: null, leads: 0,
  },
  submetidaPor: 'u2', criadaEm: '2026-09-01T00:00:00Z', input: { ...DEFAULT_CAMPAIGN, nome: 'Safra' },
  exclusoes: { foraFiliais: 0, foraLista: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 }, plano: null, templateEnviado: null, textoEnviado: null,
  aprovacao: [], historico: [{ acao: 'submeter', em: '2026-10-03T15:00:00Z' }] as CampaignDetailDto['historico'], regras: '', statusGravado: 'aguardando_aprovacao',
  podeEditar: true, modoEdicao: 'completo', motivoBloqueioEdicao: null, versao: '2026-10-03T15:00:00.000Z', alteracao: null, alteracaoPendente: null,
}

function renderReview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CampaignReview campaign={campaign} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockImplementation(() => true)
  mocks.get.mockImplementation(() => Promise.resolve({ data: { success: true, data: [] } }))
})
afterEach(() => cleanup())

describe('revisão de aprovação', () => {
  it('quem submeteu edita direto, sem retirar (#293): sem a orientação antiga, com Editar e Retirar da aprovação', () => {
    mocks.userId = 'u2'
    renderReview()
    expect(screen.getByText('Enviada para aprovação em 03/10/2026.')).toBeTruthy()
    expect(screen.queryByText('Para editar a campanha, retire-a da aprovação.')).toBeNull()
    expect(screen.getByRole('link', { name: /Editar/ }).getAttribute('href')).toBe('/acme/campanhas/c1?editar=1')
    expect(screen.getByRole('button', { name: /Retirar da aprovação/ })).toBeTruthy()
  })

  it('o aprovador que não submeteu não edita nem retira', () => {
    mocks.userId = 'u1'
    renderReview()
    expect(screen.queryByRole('link', { name: /Editar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Retirar da aprovação/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Devolver/ })).toBeTruthy()
  })

  it('aprovar manda a versão revisada: se quem submeteu alterou depois, o servidor recusa', async () => {
    mocks.userId = 'u1'
    mocks.post.mockImplementation(() => new Promise(() => {}))
    renderReview()
    fireEvent.click(screen.getByRole('button', { name: /Aprovar e agendar/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/c1/approve', { versao: '2026-10-03T15:00:00.000Z' }))
  })
})
