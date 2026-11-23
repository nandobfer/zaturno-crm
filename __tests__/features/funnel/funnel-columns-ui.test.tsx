/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

/**
 * Funil configurável na tela (ZC-29): kanban na ordem da configuração da empresa, menu da coluna só
 * com `funnel.columns.edit`, etapas ocultas no navegador, formulário validando com o schema da API,
 * painel de automações ao lado (sem overlay) e reversão da mutação otimista.
 */

const mocks = vi.hoisted(() => ({
  put: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  permissions: new Set<string>(),
  /** Abaixo de `xl` o painel de automações abre na janela; acima, ao lado do kanban. */
  narrowScreen: false,
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.has(key), userId: 'u1' }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => mocks.narrowScreen }))
vi.mock('@/lib/api', () => ({
  api: { get: vi.fn(), put: mocks.put, post: mocks.post, patch: mocks.patch, delete: mocks.delete },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
  apiErrorCode: (error: { code?: string }) => error?.code ?? null,
}))

import {
  DEFAULT_FUNNEL_AUTOMATIONS,
  DEFAULT_FUNNEL_COLUMNS,
  DEFAULT_FUNNEL_ORDER,
  kanbanColumns,
  type FunnelBoardDto,
  type FunnelColumnDto,
} from '@/features/funnel/board'
import { FunnelBoard } from '@/features/funnel/components/FunnelBoard'
import { FunnelColumnFormDialog } from '@/features/funnel/components/board/FunnelColumnFormDialog'
import { FunnelAutomationsPanel } from '@/features/funnel/components/board/FunnelAutomationsPanel'
import { StageVisibilityMenu } from '@/features/funnel/components/board/StageVisibilityMenu'
import { useReorderFunnelColumns, useUpdateFunnelColumn } from '@/features/funnel/hooks/useFunnelColumnMutations'
import { funnelBoardKeys } from '@/features/funnel/hooks/useFunnelBoard'
import { useFunnelStageVisibility } from '@/features/funnel/hooks/useFunnelPreferences'
import { useStoredPreference } from '@/hooks/useStoredPreference'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'

const card = (id: string, etapa: string): LeadCardDto => ({
  id,
  clientId: `c-${id}`,
  contactId: null,
  razaoSocial: `Cliente ${id}`,
  tags: [],
  celular: null,
  semCliente: false,
  etapa,
  ordem: 0,
  interesse: 2,
  valorCotacao: null,
  temCotacaoAberta: false,
  respondeu: true,
  responsavelId: 'u1',
  responsavelNome: 'Ana',
  conversationId: null,
  filialId: 'f',
  campanhaOrigemId: null,
  campanhaEncerrada: false,
  motivoPerda: null,
  ultimaMovimentacaoEm: '2026-09-01T00:00:00Z',
})

const custonColumn = (over: Partial<FunnelColumnDto> = {}): FunnelColumnDto => ({
  key: 'col-negociacao',
  nome: 'Negociação',
  cor: '#2563EB',
  icone: 'handshake',
  descricao: 'Proposta na mesa.',
  tipo: 'andamento',
  permiteCriacao: true,
  cancelaCotacoes: false,
  exigeJustificativa: false,
  ...over,
})

const config = (withCustom = true): FunnelBoardDto => {
  const board: FunnelBoardDto = { colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), ordem: [...DEFAULT_FUNNEL_ORDER], automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } }
  if (withCustom) {
    board.colunas.push(custonColumn())
    board.ordem = ['prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido']
  }
  return board
}

const funnel = (stageKeys: string[], cards: Record<string, LeadCardDto[]> = {}): FunnelDto => ({
  colunas: Object.fromEntries(stageKeys.map((key) => [key, { cards: cards[key] ?? [], total: (cards[key] ?? []).length, emCotacao: 0 }])),
  desfechos: { perdido: [], opt_out: [] },
})

const noActions = () => ({ members: [], canAssign: false, canSelect: false, canMarkLost: false, selected: false, onToggleSelect: vi.fn(), onAssign: vi.fn(), onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() })

const boardProps = (over: Partial<React.ComponentProps<typeof FunnelBoard>> = {}) => ({
  config: config(),
  stages: kanbanColumns(config()),
  board: funnel(['prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido']),
  canDrag: true,
  canConfigure: false,
  actionsFor: noActions,
  onMove: vi.fn(),
  onReorder: vi.fn(),
  onEditColumn: vi.fn(),
  onDeleteColumn: vi.fn(),
  onCreateAfter: vi.fn(),
  ...over,
})

const wrapper = (client: QueryClient) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return Wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.permissions = new Set()
  mocks.narrowScreen = false
  window.localStorage.clear()
})
afterEach(cleanup)

describe('kanban com as colunas da empresa', () => {
  it('renderiza as colunas na ordem da configuração, inclusive a criada pela pessoa', () => {
    render(<FunnelBoard {...boardProps()} />)
    const columns = Array.from(document.querySelectorAll('[data-stage]')).map((node) => node.getAttribute('data-stage'))
    expect(columns).toEqual(['prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido'])
    expect(screen.getByRole('region', { name: 'Negociação' })).toBeTruthy()
  })

  it('sem funnel.columns.edit não há menu da coluna, alça nem "Nova coluna"', () => {
    render(<FunnelBoard {...boardProps({ canConfigure: false })} />)
    expect(screen.queryByRole('button', { name: /Ações da coluna/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Mover a coluna/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova coluna' })).toBeNull()
  })

  it('com funnel.columns.edit aparecem o menu da coluna e o "Nova coluna" no fim', () => {
    const onCreateAfter = vi.fn()
    render(<FunnelBoard {...boardProps({ canConfigure: true, onCreateAfter })} />)
    expect(screen.getAllByRole('button', { name: /Ações da coluna/ }).length).toBeGreaterThanOrEqual(5)
    fireEvent.click(screen.getByRole('button', { name: 'Nova coluna' }))
    expect(onCreateAfter).toHaveBeenCalledWith(null)
  })
})

describe('etapas visíveis (preferência do navegador)', () => {
  it('ocultar guarda a chave e o kanban deixa de renderizar a coluna', () => {
    const stages = kanbanColumns(config())
    function Harness() {
      const [hidden, setHidden] = useFunnelStageVisibility('acme')
      const visible = stages.filter((stage) => !hidden.includes(stage.key))
      return (
        <>
          <StageVisibilityMenu stages={stages} hidden={hidden} onChange={setHidden} />
          <FunnelBoard {...boardProps({ stages: visible })} />
        </>
      )
    }
    render(<Harness />)
    expect(screen.getByRole('region', { name: 'Negociação' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Etapas/ }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Etapas visíveis no kanban' })).getByLabelText('Negociação'))
    expect(JSON.parse(window.localStorage.getItem('crm:funil:etapas:acme')!)).toEqual(['col-negociacao'])
    expect(screen.queryByRole('region', { name: 'Negociação' })).toBeNull()
  })

  it('uma coluna criada depois entra visível (a preferência guarda o que está oculto)', () => {
    window.localStorage.setItem('crm:funil:etapas:acme', JSON.stringify(['venda_quente']))
    const { result } = renderHook(() => useFunnelStageVisibility('acme'))
    expect(result.current[0]).toEqual(['venda_quente'])
    expect(result.current[0].includes('col-nova')).toBe(false)
  })
})

describe('formulário da coluna', () => {
  it('valida com o MESMO schema da API: nome obrigatório e limite de caracteres', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FunnelColumnFormDialog open onOpenChange={vi.fn()} column={null} saving={false} onSubmit={onSubmit} />)
    fireEvent.click(screen.getByRole('button', { name: 'Criar coluna' }))
    expect(await screen.findByText('Informe o nome')).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'x'.repeat(41) } })
    expect(await screen.findByText('Máximo de 40 caracteres')).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('com nome e cor válidos envia os campos (cor em #RRGGBB)', async () => {
    const onSubmit = vi.fn(async () => undefined)
    render(<FunnelColumnFormDialog open onOpenChange={vi.fn()} column={null} saving={false} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText(/Nome/), { target: { value: 'Negociação' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar coluna' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ nome: 'Negociação', cor: expect.stringMatching(/^#[0-9A-F]{6}$/), permiteCriacao: true })
  })
})

describe('painel de automações', () => {
  const renderPanel = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <div>
          <FunnelBoard {...boardProps()} />
          <FunnelAutomationsPanel board={config()} open onClose={vi.fn()} panelId="painel" />
        </div>
      </QueryClientProvider>,
    )

  it('em tela larga fica ao lado do kanban, sem overlay, e o kanban continua na tela', () => {
    mocks.narrowScreen = false
    renderPanel()
    const panel = screen.getByTestId('funnel-automations-panel')
    expect(panel.tagName).toBe('ASIDE')
    expect(panel.getAttribute('id')).toBe('painel')
    // Sem fundo de modal: a tela do kanban continua acessível.
    expect(document.querySelector('.z-blanket')).toBeNull()
    expect(screen.getByRole('region', { name: 'Prospecção' })).toBeTruthy()
    expect(within(panel).getByLabelText(/Quando o cliente responde/)).toBeTruthy()
  })

  it('em tela estreita abre na janela (sem a coluna fixa)', () => {
    mocks.narrowScreen = true
    renderPanel()
    expect(screen.queryByTestId('funnel-automations-panel')).toBeNull()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('mutação otimista do quadro', () => {
  it('reordenar aplica na hora e, se o servidor recusar, reverte e avisa', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    client.setQueryData(funnelBoardKeys.all('acme'), config())
    mocks.put.mockRejectedValue({ message: 'As colunas mudaram enquanto você reorganizava.' })
    const { result } = renderHook(() => useReorderFunnelColumns(), { wrapper: wrapper(client) })
    act(() => result.current.mutate(['convertido', 'lead', 'prospeccao', 'venda_quente']))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('As colunas mudaram enquanto você reorganizava.'))
    expect(client.getQueryData<FunnelBoardDto>(funnelBoardKeys.all('acme'))!.ordem).toEqual(['prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido'])
  })

  it('renomear atualiza a coluna na hora, mantendo a chave', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    client.setQueryData(funnelBoardKeys.all('acme'), config())
    let resolve: (value: unknown) => void = () => {}
    mocks.patch.mockReturnValue(new Promise((done) => (resolve = done)))
    const { result } = renderHook(() => useUpdateFunnelColumn(), { wrapper: wrapper(client) })
    act(() => result.current.mutate({ key: 'col-negociacao', data: { nome: 'Em negociação' } }))
    await waitFor(() => expect(client.getQueryData<FunnelBoardDto>(funnelBoardKeys.all('acme'))!.colunas.find((column) => column.key === 'col-negociacao')?.nome).toBe('Em negociação'))
    await act(async () => resolve({ data: { success: true, data: config() } }))
  })
})

describe('preferência de etapas (chave por empresa)', () => {
  it('cada empresa tem a sua lista de etapas ocultas', () => {
    const { result } = renderHook(() => useStoredPreference<readonly string[]>('crm:funil:etapas:outra', [], (raw) => JSON.parse(raw) as string[], (value) => JSON.stringify(value)))
    act(() => result.current[1](['lead']))
    expect(window.localStorage.getItem('crm:funil:etapas:outra')).toBe('["lead"]')
    expect(window.localStorage.getItem('crm:funil:etapas:acme')).toBeNull()
  })
})
