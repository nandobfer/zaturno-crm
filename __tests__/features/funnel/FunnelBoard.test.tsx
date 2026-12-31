/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ patch: vi.fn(), post: vi.fn(), toastError: vi.fn(), permissions: new Set<string>() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: mocks.toastError, success: vi.fn() } }))
vi.mock('@/features/marketing/components/journey/OriginFilters', () => ({ OriginFilters: () => null }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.has(key) }) }))
vi.mock('@/lib/api', () => ({
  api: { patch: mocks.patch, post: mocks.post, get: vi.fn() },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
  apiErrorCode: (error: { code?: string }) => error?.code ?? null,
}))

import { convertedValue, useCreateLead, useMoveLead } from '@/features/funnel/hooks/useFunnelMutations'
import { useGuardedMove } from '@/features/funnel/hooks/useGuardedMove'
import { moveRequirement } from '@/features/funnel/utils/move-requirement'
import { DEFAULT_FUNNEL_FILTERS, funnelKeys } from '@/features/funnel/hooks/useFunnel'
import { FunnelBoard } from '@/features/funnel/components/FunnelBoard'
import { DEFAULT_FUNNEL_AUTOMATIONS, DEFAULT_FUNNEL_COLUMNS, DEFAULT_FUNNEL_ORDER, kanbanColumns, type FunnelBoardDto } from '@/features/funnel/board'
import { MoveJustificationDialog } from '@/features/funnel/components/MoveJustificationDialog'
import { FUNNEL_FILTER_SCHEMA, FunnelFilters } from '@/features/funnel/components/FunnelFilters'
import { useUrlFilters } from '@/features/cadastros/hooks/useUrlFilters'
import type { FunnelDto, LeadCardDto } from '@/features/funnel/types'

const card = (id: string, etapa: LeadCardDto['etapa'], over: Partial<LeadCardDto> = {}): LeadCardDto => ({
  id, clientId: `c-${id}`, contactId: null, celular: null, semCliente: false, razaoSocial: `Cliente ${id}`, etapa, ordem: 0, interesse: 2, valorCotacao: null, temCotacaoAberta: false, respondeu: true, responsavelId: 'u1', responsavelNome: 'Ana',
  conversationId: null, filialId: 'f', campanhaOrigemId: null, campanhaEncerrada: false, motivoPerda: null, ultimaMovimentacaoEm: '2026-09-01T00:00:00Z', ...over,
})
const col = (cards: LeadCardDto[]) => ({ cards, total: cards.length, emCotacao: 0 })

/** Quadro da empresa usado nos testes do kanban: o de fábrica (ZC-29). */
const config = (): FunnelBoardDto => ({ colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })), ordem: [...DEFAULT_FUNNEL_ORDER], automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS } })
const boardProps = () => ({
  config: config(),
  stages: kanbanColumns(config()),
  canConfigure: false,
  onReorder: vi.fn(),
  onEditColumn: vi.fn(),
  onDeleteColumn: vi.fn(),
  onCreateAfter: vi.fn(),
})
const board = (): FunnelDto => ({
  colunas: { prospeccao: col([]), lead: col([card('a', 'lead'), card('b', 'lead', { responsavelId: null, responsavelNome: null })]), venda_quente: col([]), convertido: col([]) },
  desfechos: { perdido: [], opt_out: [] },
})

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.permissions = new Set()
  window.history.replaceState(null, '', '/acme/funil')
})
afterEach(() => cleanup())

describe('resposta otimista ao mover', () => {
  it('move o card na hora e, em falha, reverte o quadro e mostra toast', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const key = funnelKeys.board('acme', DEFAULT_FUNNEL_FILTERS)
    client.setQueryData(key, board())
    let reject: (error: Error) => void = () => {}
    mocks.patch.mockReturnValue(new Promise((_, r) => (reject = r)))

    const { result } = renderHook(() => useMoveLead(), { wrapper: wrapper(client) })
    act(() => result.current.mutate({ leadId: 'a', etapa: 'venda_quente', caminho: 'arrastar' }))

    await waitFor(() => expect(client.getQueryData<FunnelDto>(key)!.colunas.venda_quente.cards.map((c) => c.id)).toEqual(['a']))
    expect(client.getQueryData<FunnelDto>(key)!.colunas.lead.total).toBe(1)

    await act(async () => reject(new Error('Movimentação não permitida')))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Movimentação não permitida'))
    expect(client.getQueryData<FunnelDto>(key)!.colunas.lead.cards.map((c) => c.id)).toEqual(['a', 'b'])
    expect(client.getQueryData<FunnelDto>(key)!.colunas.venda_quente.cards).toEqual([])
  })
})

describe('conversão com itens não aceitos atualiza o card e o lead na hora (#122)', () => {
  const quoteItem = (id: string, subtotal: number) => ({ id, productId: null, offerId: null, ofertaNome: null, descricao: `Pneu ${id}`, unidade: 'un', quantidade: 4, precoTabela: null, pisoPreco: subtotal / 4, precoUnitario: subtotal / 4, subtotal, aceito: true })
  const quote = { id: 'q1', leadId: 'a', status: 'aberta', total: 12363.2, economia: 0, criadaEm: '2026-10-05T12:00:00Z', itensAlteradosEm: '2026-10-05T12:00:00Z', canceladaEm: null, propostas: 0, itens: [quoteItem('h', 6395.6), quoteItem('t', 5967.6)] }

  it('o card vai para Convertido já com o valor só dos itens aceitos e, depois, cotações e ficha são refeitas', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 }, mutations: { retry: false } } })
    const key = funnelKeys.board('acme', DEFAULT_FUNNEL_FILTERS)
    const b = board()
    b.colunas.venda_quente = { cards: [card('a', 'venda_quente', { valorCotacao: 12363.2, temCotacaoAberta: true })], total: 1, emCotacao: 12363.2 }
    client.setQueryData(key, b)
    // O diálogo da conversão carregou as cotações; a ficha do cliente também está em cache.
    client.setQueryData(funnelKeys.quotes('acme', 'a'), [quote])
    client.setQueryData(['clients', 'acme', 'detail', 'c-a'], { id: 'c-a' })
    let resolve: (value: unknown) => void = () => {}
    mocks.patch.mockReturnValue(new Promise((r) => (resolve = r)))

    const { result } = renderHook(() => useMoveLead(), { wrapper: wrapper(client) })
    act(() => result.current.mutate({ leadId: 'a', etapa: 'convertido', caminho: 'arrastar', cotacaoAceitaId: 'q1', itensAceitos: ['h'] }))

    await waitFor(() => expect(client.getQueryData<FunnelDto>(key)!.colunas.convertido.cards[0]?.valorCotacao).toBe(6395.6))
    expect(client.getQueryData<FunnelDto>(key)!.colunas.convertido.emCotacao).toBe(6395.6)

    await act(async () => resolve({ data: { success: true, data: card('a', 'convertido', { valorCotacao: 6395.6 }) } }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryState(funnelKeys.quotes('acme', 'a'))!.isInvalidated).toBe(true)
    expect(client.getQueryState(['clients', 'acme', 'detail', 'c-a'])!.isInvalidated).toBe(true)
  })

  it('sem cotações em cache, o card mantém o valor até a resposta do servidor', () => {
    expect(convertedValue(undefined, { etapa: 'convertido', cotacaoAceitaId: 'q1', itensAceitos: ['h'] })).toBeUndefined()
    expect(convertedValue([quote] as never, { etapa: 'convertido', cotacaoAceitaId: 'q1' })).toBe(12363.2)
    expect(convertedValue([quote] as never, { etapa: 'venda_quente', cotacaoAceitaId: 'q1' })).toBeUndefined()
  })
})

describe('requisito da coluna destino ao arrastar', () => {
  const target = { etapa: 'convertido' as const, antesDe: null, depoisDe: null }

  it('Convertido exige cotação aberta; sem cliente, vincular antes', () => {
    expect(moveRequirement(card('a', 'venda_quente'), 'convertido')).toBe('cotacao')
    expect(moveRequirement(card('a', 'lead', { clientId: null }), 'convertido')).toBe('vincular')
    expect(moveRequirement(card('a', 'venda_quente', { temCotacaoAberta: true }), 'convertido')).toBeNull()
    expect(moveRequirement(card('a', 'prospeccao'), 'lead')).toBeNull()
  })

  it('soltar em Convertido sem cotação abre o formulário e não chama a API; salvar conclui o movimento', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    client.setQueryData(funnelKeys.board('acme', DEFAULT_FUNNEL_FILTERS), board())
    mocks.patch.mockResolvedValue({ data: { success: true, data: card('a', 'convertido') } })
    const { result } = renderHook(() => useGuardedMove(board(), { canQuote: true, canLink: true }), { wrapper: wrapper(client) })

    act(() => result.current.requestMove('a', target))
    expect(result.current.converting?.card.id).toBe('a')
    expect(mocks.patch).not.toHaveBeenCalled()

    // Cotação criada: a conversão pede a escolha da cotação aceita (TEL-007) antes de mover.
    act(() => result.current.complete('a', target))
    expect(result.current.converting).toBeNull()
    expect(result.current.quoteGuard.pending?.kind).toBe('convert')
    expect(mocks.patch).not.toHaveBeenCalled()
    act(() => result.current.quoteGuard.confirm({ cotacaoAceitaId: 'q1' }))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/acme/leads/a/move', expect.objectContaining({ etapa: 'convertido', caminho: 'arrastar', cotacaoAceitaId: 'q1' })))
  })

  it('voltar para Lead com cotação aberta confirma o cancelamento antes; cancelar não move (CA-014)', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const b = board()
    b.colunas.lead = col([card('b', 'lead')])
    b.colunas.venda_quente = col([card('a', 'venda_quente', { temCotacaoAberta: true, respondeu: true })])
    mocks.patch.mockResolvedValue({ data: { success: true, data: card('a', 'lead') } })
    const { result } = renderHook(() => useGuardedMove(b, { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    const back = { etapa: 'lead' as const, antesDe: null, depoisDe: null }
    act(() => result.current.requestMove('a', back))
    expect(result.current.quoteGuard.pending?.kind).toBe('back')
    act(() => result.current.quoteGuard.cancel())
    expect(mocks.patch).not.toHaveBeenCalled()

    act(() => result.current.requestMove('a', back))
    act(() => result.current.quoteGuard.confirm({ cancelarCotacoes: true }))
    // Voltar etapa também pede justificativa (fora da categorização automática).
    if (result.current.justification.pending) act(() => result.current.justification.confirm('Cliente pediu mais prazo'))
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/acme/leads/a/move', expect.objectContaining({ etapa: 'lead', cancelarCotacoes: true })))
  })

  it('sem permissão de cotar, explica por toast e não move', () => {
    const client = new QueryClient()
    const { result } = renderHook(() => useGuardedMove(board(), { canQuote: false, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', target))
    expect(result.current.converting).toBeNull()
    expect(mocks.toastError).toHaveBeenCalled()
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('coluna sem requisito (Lead → Venda quente com cotação) move direto, sem formulário', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const b = board()
    b.colunas.lead = col([card('a', 'lead', { temCotacaoAberta: true })])
    mocks.patch.mockResolvedValue({ data: { success: true, data: card('a', 'lead') } })
    const { result } = renderHook(() => useGuardedMove(b, { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', { etapa: 'venda_quente', antesDe: null, depoisDe: null }))
    expect(result.current.converting).toBeNull()
    expect(result.current.justification.pending).toBeNull()
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
  })
})

describe('justificativa ao mover fora da categorização automática', () => {
  const toHot = { etapa: 'venda_quente' as const, antesDe: null, depoisDe: null }

  it('Lead → Venda quente sem cotação pede justificativa antes; cancelar não move', () => {
    const client = new QueryClient()
    const { result } = renderHook(() => useGuardedMove(board(), { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', toHot))
    expect(result.current.justification.pending).toMatchObject({ card: { id: 'a', etapa: 'lead' }, target: { etapa: 'venda_quente' }, caminho: 'arrastar' })
    act(() => result.current.justification.cancel())
    expect(result.current.justification.pending).toBeNull()
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('confirmar move com a justificativa', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    mocks.patch.mockResolvedValue({ data: { success: true, data: card('a', 'venda_quente') } })
    const { result } = renderHook(() => useGuardedMove(board(), { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', toHot))
    act(() => result.current.justification.confirm('Pediu preço por telefone'))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('/acme/leads/a/move', expect.objectContaining({ etapa: 'venda_quente', caminho: 'arrastar', justificativa: 'Pediu preço por telefone' })),
    )
    expect(result.current.justification.pending).toBeNull()
  })

  it('quem tem funnel.move_unjustified move direto', async () => {
    mocks.permissions = new Set(['funnel.move_unjustified'])
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    mocks.patch.mockResolvedValue({ data: { success: true, data: card('a', 'prospeccao') } })
    const { result } = renderHook(() => useGuardedMove(board(), { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', { etapa: 'prospeccao', antesDe: null, depoisDe: null }))
    expect(result.current.justification.pending).toBeNull()
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1))
  })

  it('se o servidor ainda exigir (corrida), reverte e abre o modal', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const b = board()
    b.colunas.lead = col([card('a', 'lead', { temCotacaoAberta: true })])
    mocks.patch.mockRejectedValue({ code: 'JUSTIFICATION_REQUIRED', message: 'Informe uma justificativa' })
    const { result } = renderHook(() => useGuardedMove(b, { canQuote: true, canLink: true }), { wrapper: wrapper(client) })
    act(() => result.current.requestMove('a', toHot))
    await waitFor(() => expect(result.current.justification.pending?.card.id).toBe('a'))
  })

  it('modal mostra origem e destino e só confirma com texto', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<MoveJustificationDialog pending={{ card: card('a', 'venda_quente'), target: { etapa: 'lead' }, caminho: 'card' }} onCancel={onCancel} onConfirm={onConfirm} />)
    expect(screen.getByText('Venda quente')).toBeTruthy()
    expect(screen.getByText('Lead')).toBeTruthy()
    const confirm = screen.getByRole('button', { name: 'Confirmar movimentação' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: '   ' } })
    expect(confirm.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: ' Visita presencial ' } })
    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledWith('Visita presencial')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

describe('resposta otimista ao criar (botão "+")', () => {
  it('o card aparece no topo da coluna na hora e some se o servidor recusar', async () => {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const key = funnelKeys.board('acme', DEFAULT_FUNNEL_FILTERS)
    client.setQueryData(key, board())
    let reject: (error: Error) => void = () => {}
    mocks.post.mockReturnValue(new Promise((_, r) => (reject = r)))

    const { result } = renderHook(() => useCreateLead(), { wrapper: wrapper(client) })
    const preview = card('novo', 'lead', { razaoSocial: 'Novo Cliente' })
    act(() => result.current.mutate({ body: { tipo: 'cliente', etapa: 'lead', clientId: 'c-novo' }, preview }))

    await waitFor(() => expect(client.getQueryData<FunnelDto>(key)!.colunas.lead.cards.map((c) => c.id)).toEqual(['novo', 'a', 'b']))
    await act(async () => reject(new Error('Já está no funil, em Lead.')))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Já está no funil, em Lead.'))
    expect(client.getQueryData<FunnelDto>(key)!.colunas.lead.cards.map((c) => c.id)).toEqual(['a', 'b'])
  })
})

describe('FunnelBoard', () => {
  it('renderiza as 4 colunas e destaca o card sem responsável', () => {
    render(<FunnelBoard {...boardProps()} board={board()} canDrag actionsFor={() => ({ members: [], canAssign: false, canSelect: false, canMarkLost: false, selected: false, onToggleSelect: vi.fn(), onAssign: vi.fn(), onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() })} onMove={vi.fn()} />)
    expect(screen.getAllByRole('region').length).toBeGreaterThanOrEqual(4)
    const semDono = screen.getByRole('button', { name: 'Abrir ficha de Cliente b' })
    expect(semDono.hasAttribute('data-sem-responsavel')).toBe(true)
    expect(screen.getByRole('button', { name: 'Abrir ficha de Cliente a' }).hasAttribute('data-sem-responsavel')).toBe(false)
    expect(screen.getByText('Sem responsável')).toBeTruthy()
  })

  const noActions = () => ({ members: [], canAssign: false, canSelect: false, canMarkLost: false, selected: false, onToggleSelect: vi.fn(), onAssign: vi.fn(), onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() })

  it('"+" só aparece com permissão e só em Prospecção, Lead e Venda quente', () => {
    const onCreate = vi.fn()
    const { unmount } = render(<FunnelBoard {...boardProps()} board={board()} canDrag actionsFor={noActions} onMove={vi.fn()} onCreate={onCreate} />)
    expect(screen.getByRole('button', { name: 'Novo lead em Prospecção' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Novo lead em Venda quente' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Novo lead em Convertido' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Novo lead em Lead' }))
    expect(onCreate).toHaveBeenCalledWith('lead')
    unmount()
    render(<FunnelBoard {...boardProps()} board={board()} canDrag actionsFor={noActions} onMove={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Novo lead em/ })).toBeNull()
  })

  it('card sem cliente mostra o selo "Sem cliente" e o celular', () => {
    const b = board()
    b.colunas.prospeccao = col([card('t', 'prospeccao', { clientId: null, contactId: 'ct', semCliente: true, razaoSocial: 'Maria', celular: '5541999990000' })])
    render(<FunnelBoard {...boardProps()} board={b} canDrag actionsFor={noActions} onMove={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Abrir lead sem cliente Maria' })).toBeTruthy()
    expect(screen.getByText('Sem cliente')).toBeTruthy()
    expect(screen.getByText('+55 (41) 99999-0000')).toBeTruthy()
  })
})

describe('filtros (padrão das listas)', () => {
  function Harness({ campaigns = [] as Array<{ id: string; label: string }> }) {
    const [values, setValues, reset] = useUrlFilters(DEFAULT_FUNNEL_FILTERS, FUNNEL_FILTER_SCHEMA)
    return <FunnelFilters values={values} onChange={setValues} onClear={reset} total={3} branches={[]} members={[]} campaigns={campaigns} />
  }

  it('usa o card "FILTROS" com contador, e interesse/ordenação por OptionTabs gravam na URL', () => {
    render(<Harness />)
    expect(screen.getByText('Filtros')).toBeTruthy()
    expect(screen.getByText('3 REGISTROS')).toBeTruthy()
    expect(screen.getByLabelText('Busca')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Apenas 4+' }))
    expect(window.location.search).toContain('quentes=1')
    fireEvent.click(screen.getByRole('radio', { name: 'Por interesse' }))
    expect(window.location.search).toContain('ordenar=interesse')
    expect(screen.getByRole('radio', { name: 'Por interesse' }).getAttribute('aria-checked')).toBe('true')
  })

  it('"Campanha de origem" só aparece com campanhas; Limpar filtros zera a URL', () => {
    const { unmount } = render(<Harness />)
    expect(screen.queryByRole('radiogroup', { name: 'Campanha de origem' })).toBeNull()
    unmount()
    render(<Harness campaigns={[{ id: 'c1', label: 'Setembro' }]} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Encerrada' }))
    expect(window.location.search).toContain('encerrada=sim')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(window.location.search).toBe('')
  })
})
