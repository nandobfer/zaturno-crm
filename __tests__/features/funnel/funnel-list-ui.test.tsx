/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/marketing/components/journey/OriginFilters', () => ({ OriginFilters: () => null }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
// Campos de entrada reais (banco de centavos, calendário, busca de produto) têm testes próprios.
vi.mock('@/components/crm/money-input', () => ({
  MoneyInput: ({ id, value, onChange }: { id: string; value: number | null; onChange: (value: number | null) => void }) => (
    <input id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))} />
  ),
}))
vi.mock('@/features/campaigns/components/wizard/purchase/RuleProductsField', () => ({ RuleProductsField: () => <p>seletor de produtos</p> }))

import { LeadTable } from '@/features/funnel/components/list/LeadTable'
import { FunnelListFilters } from '@/features/funnel/components/list/FunnelListFilters'
import { LeadBulkBar } from '@/features/funnel/components/list/LeadBulkBar'
import { ColumnsMenu } from '@/features/funnel/components/list/ColumnsMenu'
import { BulkResultDialog, bulkSummary } from '@/features/funnel/components/list/BulkResultDialog'
import { FUNNEL_FILTER_SCHEMA, FunnelFilters } from '@/features/funnel/components/FunnelFilters'
import { DEFAULT_FUNNEL_FILTERS, tableFilterBody, tableParams } from '@/features/funnel/hooks/useFunnel'
import { parseUrlFilters, serializeUrlFilters } from '@/features/cadastros/hooks/useUrlFilters'
import { DEFAULT_VISIBLE_COLUMNS, sanitizeVisibleColumns } from '@/features/funnel/utils/lead-table'
import { useFunnelPageSize, useFunnelView } from '@/features/funnel/hooks/useFunnelPreferences'
import { useLeadSelection } from '@/features/funnel/hooks/useLeadSelection'
import type { LeadRowDto } from '@/features/funnel/types'
import type { CustomFieldDto } from '@/features/custom-fields/types'

const row = (id: string, over: Partial<LeadRowDto> = {}): LeadRowDto => ({
  id, clientId: `c-${id}`, contactId: null, razaoSocial: `Cliente ${id}`, tags: [], celular: null, semCliente: false, etapa: 'lead', ordem: 0, interesse: 2, valorCotacao: null, temCotacaoAberta: false, respondeu: true,
  responsavelId: 'u1', responsavelNome: 'Ana', conversationId: null, filialId: 'f1', campanhaOrigemId: null, campanhaEncerrada: false, motivoPerda: null, ultimaMovimentacaoEm: '2026-10-01T12:00:00Z',
  documento: '12345678000190', cidade: 'Maringá', uf: 'PR', filialNome: 'Matriz', cotacao: null, ultimaAlteracaoEm: '2026-10-01T12:00:00Z', diasParado: 19, campanhaNome: null, ultimaMensagemEm: null, janelaAberta: false, campos: {},
  cotacaoNaoFechada: null,
  ...over,
})

const limite = { id: 'cf1', chave: 'limite_credito', rotulo: 'Limite de crédito', tipo: 'moeda' } as unknown as CustomFieldDto

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
})
afterEach(cleanup)

describe('LeadTable', () => {
  const actions = { canMarkLost: true, onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() }

  it('mostra as colunas, "—" sem cotação, ordena pelo cabeçalho e abre a ficha ao clicar na linha', () => {
    const onSort = vi.fn()
    render(<LeadTable rows={[row('a')]} columns={['cliente', 'etapa', 'cotacao', 'diasParado']} fields={[]} sort={{ coluna: 'diasParado', direcao: 'asc' }} onSort={onSort} selection={null} actions={actions} />)
    expect(screen.getByText('Cliente a')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.getByText('19 dias')).toBeTruthy()
    const header = screen.getByRole('columnheader', { name: /Dias parado/ })
    expect(header.getAttribute('aria-sort')).toBe('ascending')
    fireEvent.click(screen.getByRole('button', { name: /Dias parado/ }))
    expect(onSort).toHaveBeenCalledWith('diasParado')
    fireEvent.click(screen.getByTestId('lead-row-a'))
    expect(actions.onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))
  })

  it('a caixa do cabeçalho marca todos os leads da página (e não abre a ficha)', () => {
    const { result } = renderHook(() => useLeadSelection('k'))
    const view = render(<LeadTable rows={[row('a'), row('b')]} columns={['cliente', 'etapa']} fields={[]} sort={null} onSort={vi.fn()} selection={result.current} actions={actions} />)
    act(() => fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar os leads da página' })))
    view.rerender(<LeadTable rows={[row('a'), row('b')]} columns={['cliente', 'etapa']} fields={[]} sort={null} onSort={vi.fn()} selection={result.current} actions={actions} />)
    expect([...result.current.ids]).toEqual(['a', 'b'])
    expect(result.current.count(1240)).toBe(2)
    act(() => result.current.selectAllFilter())
    expect(result.current.count(1240)).toBe(1240)
    expect(actions.onOpen).not.toHaveBeenCalled()
  })
})

describe('LeadBulkBar', () => {
  const base = { count: 50, total: 1240, canSelectAll: true, allFilter: false, members: [], pending: false, onSelectAll: vi.fn(), onClear: vi.fn(), onAssign: vi.fn(), onMove: vi.fn(), onMarkLost: vi.fn(), onExport: vi.fn() }

  it('com a página inteira marcada oferece "Selecionar todos os 1.240 do filtro"', () => {
    render(<LeadBulkBar {...base} permissions={{ assign: true, move: true, markLost: true, export: true }} />)
    fireEvent.click(screen.getByText('Selecionar todos os 1.240 do filtro'))
    expect(base.onSelectAll).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Mover de etapa/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Marcar como perdido/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeTruthy()
  })

  it('a barra acompanha a largura do conteúdo e quebra linha em vez de vazar (Exportar dentro dela)', () => {
    render(<LeadBulkBar {...base} permissions={{ assign: true, move: true, markLost: true, export: true }} />)
    const bar = screen.getByRole('region', { name: 'Ações em lote' })
    expect(bar.classList.contains('w-fit')).toBe(true)
    expect(bar.classList.contains('max-w-[calc(100vw-2rem)]')).toBe(true)
    expect(bar.className).not.toContain('w-[min(640px')
    expect(screen.getByTestId('bulk-bar-actions').classList.contains('flex-wrap')).toBe(true)
    for (const name of [/Exportar/, /Mover de etapa/, /Marcar como perdido/]) expect(bar.contains(screen.getByRole('button', { name }))).toBe(true)
  })

  it('Vendedor (sem as permissões de lote) não vê Mover de etapa, Marcar como perdido nem Exportar', () => {
    render(<LeadBulkBar {...base} permissions={{ assign: false, move: false, markLost: false, export: false }} />)
    expect(screen.queryByRole('button', { name: /Mover de etapa/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Marcar como perdido/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Exportar/ })).toBeNull()
  })
})

describe('ColumnsMenu', () => {
  it('Cliente e Etapa não podem ser ocultadas; oculta Janela de 24 h e mostra Limite de crédito; Bolsão "Em desenvolvimento"', () => {
    const onChange = vi.fn()
    render(<ColumnsMenu visible={['cliente', 'etapa', 'janela']} fields={[limite]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Colunas/ }))
    expect((screen.getByLabelText('Cliente') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByLabelText(/Motivo do Bolsão/) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getAllByText('Em desenvolvimento')).toHaveLength(2)
    fireEvent.click(screen.getByLabelText('Janela de 24 h'))
    expect(onChange).toHaveBeenLastCalledWith(['cliente', 'etapa'])
    fireEvent.click(screen.getByLabelText('Limite de crédito'))
    expect(onChange).toHaveBeenLastCalledWith(['cliente', 'etapa', 'janela', 'campo:limite_credito'])
  })
})

describe('preferências do funil', () => {
  it('na primeira vez abre no Kanban e depois lembra a última visão e os itens por página', () => {
    const first = renderHook(() => useFunnelView())
    expect(first.result.current[0]).toBe('kanban')
    act(() => first.result.current[1]('lista'))
    first.unmount()
    expect(renderHook(() => useFunnelView()).result.current[0]).toBe('lista')

    const size = renderHook(() => useFunnelPageSize())
    expect(size.result.current[0]).toBe(50)
    act(() => size.result.current[1](100))
    size.unmount()
    expect(renderHook(() => useFunnelPageSize()).result.current[0]).toBe(100)
  })
})

describe('FunnelFilters com Exibir', () => {
  const props = { onChange: vi.fn(), onClear: vi.fn(), total: 3, branches: [], members: [], campaigns: [], onViewChange: vi.fn() }

  it('Kanban: sem os filtros da lista e com Ordenar; Lista: com Etapa, Dias parado e Bolsão "Em desenvolvimento", sem Ordenar', () => {
    const view = render(<FunnelFilters {...props} values={DEFAULT_FUNNEL_FILTERS} view="kanban" />)
    expect(screen.queryByTestId('funnel-list-filters')).toBeNull()
    expect(screen.getByRole('radiogroup', { name: 'Ordenar' })).toBeTruthy()
    view.rerender(<FunnelFilters {...props} values={DEFAULT_FUNNEL_FILTERS} view="lista" />)
    expect(screen.getByTestId('funnel-list-filters')).toBeTruthy()
    expect(screen.getByLabelText('Dias parado')).toBeTruthy()
    expect(screen.queryByRole('radiogroup', { name: 'Ordenar' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Kanban' }))
    expect(props.onViewChange).toHaveBeenCalledWith('kanban')
  })
})

describe('resumo da ação em lote', () => {
  // (os testes de "Não fechada" ficam no fim do arquivo)
  it('"1.180 leads movidos. 60 não puderam ser movidos." e Ver motivos lista cada lead', () => {
    expect(bulkSummary('mover', { aplicados: 1180, ignorados: Array.from({ length: 60 }, (_, index) => ({ leadId: String(index), nome: 'x', motivo: 'y' })) })).toBe('1.180 leads movidos. 60 não puderam ser movidos.')
    render(<BulkResultDialog result={{ kind: 'mover', data: { total: 2, aplicados: 1, ignorados: [{ leadId: 'b', nome: 'Agro Silva', motivo: 'Sem cotação aberta: crie a cotação para converter.' }] } }} onClose={vi.fn()} />)
    expect(screen.getByText('1 lead movido. 1 não pôde ser movido.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ver motivos/ }))
    expect(screen.getByText('Agro Silva')).toBeTruthy()
  })
})

describe('Cotação "Não fechada" na Lista', () => {
  const actions = { canMarkLost: true, onOpen: vi.fn(), onOpenChat: vi.fn(), onMarkLost: vi.fn() }
  const props = { onChange: vi.fn() }

  it('a coluna mostra valor, data do envio, selo Perdida com o motivo e o "+N"; Vencida sem motivo; sem cotação, "—"', () => {
    const rows = [
      row('a', { etapa: 'perdido', motivoPerda: 'Preço acima do esperado', cotacaoNaoFechada: { valor: 12000, enviadaEm: '2026-09-10T15:00:00.000Z', situacao: 'perdida', motivo: 'Preço acima do esperado', extras: 2 } }),
      row('b', { cotacaoNaoFechada: { valor: 500, enviadaEm: '2026-09-11T15:00:00.000Z', situacao: 'vencida', motivo: null, extras: 0 } }),
      row('c'),
    ]
    render(<LeadTable rows={rows} columns={['cliente', 'cotacaoNaoFechada']} fields={[]} sort={null} onSort={vi.fn()} selection={null} actions={actions} />)
    expect(screen.getByRole('columnheader', { name: /Cotação não fechada/ })).toBeTruthy()
    const text = (testId: string) => screen.getByTestId(testId).textContent!.replace(/\u00a0/g, ' ')
    expect(text('lead-row-a')).toContain('R$ 12.000,00')
    expect(text('lead-row-a')).toContain('Enviada em 10/09/2026')
    expect(text('lead-row-a')).toContain('Perdida · Preço acima do esperado')
    expect(text('lead-row-a')).toContain('+2')
    expect(text('lead-row-b')).toContain('Vencida')
    expect(text('lead-row-b')).not.toContain('+')
    expect(screen.getByTestId('lead-row-c').textContent).toContain('—')
  })

  it('a coluna é opcional: o menu Colunas oferece e ela nasce oculta (inclusive para quem já tem colunas guardadas)', () => {
    expect(DEFAULT_VISIBLE_COLUMNS).not.toContain('cotacaoNaoFechada')
    expect(sanitizeVisibleColumns(['cliente', 'etapa', 'cotacao'], [])).not.toContain('cotacaoNaoFechada')
    expect(sanitizeVisibleColumns(['cliente', 'etapa', 'cotacaoNaoFechada'], [])).toContain('cotacaoNaoFechada')
    const onChange = vi.fn()
    render(<ColumnsMenu visible={['cliente', 'etapa']} fields={[]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Colunas/ }))
    expect((screen.getByLabelText('Cotação não fechada') as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByLabelText('Cotação não fechada'))
    expect(onChange).toHaveBeenLastCalledWith(['cliente', 'etapa', 'cotacaoNaoFechada'])
  })

  it('os recortes só aparecem com "Não fechada" escolhida; os outros filtros de cotação não os mostram', () => {
    const view = render(<FunnelListFilters values={DEFAULT_FUNNEL_FILTERS} {...props} />)
    expect(screen.queryByTestId('funnel-unclosed-filters')).toBeNull()
    view.rerender(<FunnelListFilters values={{ ...DEFAULT_FUNNEL_FILTERS, cotacao: 'vencida' }} {...props} />)
    expect(screen.queryByTestId('funnel-unclosed-filters')).toBeNull()
    view.rerender(<FunnelListFilters values={{ ...DEFAULT_FUNNEL_FILTERS, cotacao: 'nao_fechada' }} {...props} />)
    const box = screen.getByTestId('funnel-unclosed-filters')
    for (const label of ['Período da cotação', 'Situação', 'Motivo da perda', 'Produto cotado', 'Valor da cotação']) expect(box.textContent).toContain(label)
  })

  it('escolher um recorte devolve os parâmetros da URL e volta à primeira página', () => {
    const onChange = vi.fn()
    render(<FunnelListFilters values={{ ...DEFAULT_FUNNEL_FILTERS, cotacao: 'nao_fechada', pagina: '3' }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Últimos 90 dias' }))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ncPeriodo: 'ultimos_90_dias', ncDe: '', ncAte: '', pagina: '' }))
    fireEvent.click(screen.getByRole('button', { name: 'Perdida' }))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ncSituacao: ['perdida'], pagina: '' }))
  })

  it('o filtro e os recortes ficam no endereço (sem os valores padrão) e voltam iguais ao abrir o link', () => {
    const values = { ...DEFAULT_FUNNEL_FILTERS, cotacao: 'nao_fechada', ncPeriodo: 'ultimos_90_dias', ncSituacao: ['perdida', 'vencida'], ncMotivo: ['preco'], ncValorDe: '10000' }
    const search = serializeUrlFilters('', values, DEFAULT_FUNNEL_FILTERS, FUNNEL_FILTER_SCHEMA)
    const params = new URLSearchParams(search)
    expect(params.get('cotacao')).toBe('nao_fechada')
    expect(params.get('ncSituacao')).toBe('perdida,vencida')
    expect(params.get('ncValorDe')).toBe('10000')
    expect(params.has('ncDe')).toBe(false)
    expect(params.has('ncProduto')).toBe(false)
    expect(parseUrlFilters(search, DEFAULT_FUNNEL_FILTERS, FUNNEL_FILTER_SCHEMA)).toEqual(values)
    // Valor fora da lista (link velho ou editado à mão) cai no padrão.
    expect(parseUrlFilters('ncPeriodo=ontem&ncSituacao=aceita', DEFAULT_FUNNEL_FILTERS, FUNNEL_FILTER_SCHEMA)).toMatchObject({ ncPeriodo: '', ncSituacao: [] })
  })

  it('a consulta e o corpo da seleção/exportação levam os recortes só com "Não fechada"; a coluna pede as cotações da página', () => {
    const values = { ...DEFAULT_FUNNEL_FILTERS, cotacao: 'nao_fechada', ncPeriodo: 'entre', ncDe: '2026-09-01', ncAte: '2026-09-30', ncSituacao: ['perdida'], ncProduto: ['64b00000000000000000e001'], ncValorAte: '900' }
    expect(tableParams(values, 50, [], true)).toMatchObject({ cotacao: 'nao_fechada', ncPeriodo: 'entre', ncDe: '2026-09-01', ncAte: '2026-09-30', ncSituacao: 'perdida', ncProduto: '64b00000000000000000e001', ncValorAte: '900', ncColuna: '1' })
    expect(tableParams(values, 50, [])).toMatchObject({ ncColuna: undefined })
    expect(tableFilterBody(values)).toMatchObject({ cotacao: 'nao_fechada', ncPeriodo: 'entre', ncSituacao: ['perdida'], ncValorAte: 900 })
    // Outra opção de cotação não carrega recortes que sobraram no endereço.
    const stale = { ...values, cotacao: 'vencida' }
    expect(tableParams(stale, 50, [])).not.toHaveProperty('ncPeriodo')
    expect(tableParams(stale, 50, [])).not.toHaveProperty('ncSituacao')
    expect(tableFilterBody(stale)).not.toHaveProperty('ncPeriodo')
  })
})
