/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ClientDocumentDto, ClientProposalDto, ClientQuoteDto } from '@/features/proposals/types'
import type { ClientHistoryPreferenceDto } from '@/features/sales-settings/types'
import { DEFAULT_HISTORY_FILTERS, type HistoryFilters } from '@/features/proposals/utils/client-history'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  download: vi.fn(),
  pdfUrl: vi.fn(),
  preference: { current: undefined as ClientHistoryPreferenceDto | undefined },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/proposals/hooks/useDocumentPdf', () => ({
  useDocumentPdfUrl: (doc: ClientDocumentDto | null) => {
    mocks.pdfUrl(doc)
    return { data: doc ? 'blob:pdf' : undefined, isError: false, refetch: vi.fn() }
  },
  useDownloadDocumentPdf: () => mocks.download,
}))
vi.mock('@/features/sales-settings/hooks/useClientHistoryPreference', () => ({
  useClientHistoryPreference: () => ({ data: mocks.preference.current }),
  effectiveShowCancelled: (preference: ClientHistoryPreferenceDto | undefined) => preference?.efetiva ?? true,
}))

import { ClientProposalsTab, type ClientHistoryPermissions } from '@/features/proposals/components/client-history/ClientProposalsTab'

const base: ClientProposalDto = {
  tipo: 'proposta', id: 'a', leadId: 'l1', quoteId: 'q', numero: '000124', versao: 2, templateNome: 'Padrão',
  categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, status: 'enviada',
  substituida: false, cancelada: false, vencida: false, desatualizada: false, atual: true, cotacaoAberta: true,
  resposta: { situacao: 'sem_resposta', origem: null, motivo: null, em: null, por: null },
  total: 1000, economia: 0, validaAte: '2026-10-30T12:00:00Z', fileName: 'x.pdf', envios: [], criadaEm: '2026-10-12T12:00:00Z', criadaPor: 'Ana',
  cancelamento: null,
  documentoKey: 'proposta:q', filialNome: 'Maringá', enviadaEm: '2026-10-12T15:00:00Z', vencimento: '2026-10-30T12:00:00Z', responsavelNome: 'Ana', naoEnviada: false,
}
const v2 = base
const v1: ClientProposalDto = { ...base, id: 'b', versao: 1, substituida: true, atual: false, criadaEm: '2026-10-11T12:00:00Z', enviadaEm: null, naoEnviada: true }

// Issue #123: COT-000001 aceita e Proposta 000001 v1 cancelada na conversão.
const conversion = { origem: 'conversao' as const, em: '2026-10-20T20:12:00Z', por: 'Helena', etapa: null, cotacaoAceita: 'COT-000001' }
const cot: ClientQuoteDto = {
  tipo: 'cotacao', id: 'q1', leadId: 'l1', codigo: 'COT-000001', situacao: 'aprovada', motivoPerda: null, montadaPeloAgente: true, total: 6395.6, itens: 2,
  ultimoEnvio: { id: 's1', status: 'entregue', contatoNome: 'Helena', em: '2026-10-20T20:06:00Z' }, criadaEm: '2026-10-20T19:50:00Z', criadaPor: 'Agente Atendente', cancelamento: null,
  documentoKey: 'cotacao:q1', filialNome: 'Cambé', enviadaEm: '2026-10-20T20:06:00Z', vencimento: '2026-10-27T12:00:00Z', responsavelNome: 'Agente Atendente', naoEnviada: false,
}
const draft: ClientQuoteDto = { ...cot, id: 'q2', codigo: 'COT-000002', situacao: 'aguardando', montadaPeloAgente: false, ultimoEnvio: null, documentoKey: 'cotacao:q2', enviadaEm: null, vencimento: null, responsavelNome: 'Ana', naoEnviada: true, criadaEm: '2026-10-19T12:00:00Z' }
const cancelled: ClientProposalDto = { ...base, id: 'p1', quoteId: 'q9', documentoKey: 'proposta:q9', numero: '000001', versao: 1, cancelada: true, total: 6319.6, criadaEm: '2026-10-20T20:10:00Z', enviadaEm: '2026-10-20T20:10:00Z', cancelamento: { ...conversion, cotacao: 'COT-000002' } }
const helena: ClientDocumentDto[] = [cancelled, cot]

const ALL_PERMISSIONS: ClientHistoryPermissions = { cotacoes: true, propostas: true, baixarCotacao: true }
const onFiltersChange = vi.fn()

function renderTab(data: ClientDocumentDto[] | undefined, over: Partial<React.ComponentProps<typeof ClientProposalsTab>> = {}) {
  return render(
    <ClientProposalsTab
      query={{ data, isLoading: false, isError: false, refetch: vi.fn() }}
      filters={DEFAULT_HISTORY_FILTERS}
      page={1}
      onFiltersChange={onFiltersChange}
      funnelHref="/acme/funil/c1"
      can={ALL_PERMISSIONS}
      {...over}
    />,
  )
}

const rows = () => screen.queryAllByTestId('history-row')
const f = (over: Partial<HistoryFilters>): HistoryFilters => ({ ...DEFAULT_HISTORY_FILTERS, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.preference.current = { empresa: true, usuario: null, efetiva: true }
  // jsdom não implementa `URL.revokeObjectURL` (o modal libera o PDF ao fechar).
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => cleanup())

describe('aba Cotações e propostas da página do cliente', () => {
  it('regressão #123: a COT-000001 aparece Aprovada nos cards e na tabela, com as colunas pedidas', () => {
    renderTab(helena)
    expect(within(screen.getByTestId('summary-Aprovadas')).getByText('1')).toBeTruthy()
    expect(within(screen.getByTestId('summary-Canceladas')).getByText('1')).toBeTruthy()
    const row = rows().find((item) => item.textContent?.includes('Cotação COT-000001'))!
    expect(row.textContent).toContain('Montada pelo agente')
    expect(row.textContent).toContain('Cambé')
    expect(row.textContent).toContain('20/10/2026')
    expect(row.textContent).toContain('27/10/2026')
    expect(within(row).getByText('Agente Atendente').textContent).toBe('Agente Atendente')
    expect(within(row).getByTestId('document-status').textContent).toBe('Aprovada')
    for (const header of ['Proposta/Cotação', 'Filial', 'Data de envio', 'Vencimento', 'Vendedor/Atendente', 'Status']) expect(screen.getByRole('columnheader', { name: header })).toBeTruthy()
  })

  it('sem envio: data de criação com "Criada em" e chip "Não enviada"', () => {
    renderTab([draft])
    const row = rows()[0]!
    expect(row.textContent).toContain('19/10/2026')
    expect(row.textContent).toContain('Criada em')
    expect(row.textContent).toContain('Não enviada')
  })

  it('sem resultado nem cards de resultado: não há menu Resultado', () => {
    renderTab([v2])
    expect(screen.queryByRole('button', { name: /Resultado/ })).toBeNull()
    expect(screen.queryByText('Marcar como aprovada')).toBeNull()
    expect(screen.getByTestId('summary-Vigentes')).toBeTruthy()
  })

  it('canceladas desligadas: somem da tabela, do card e do filtro; só canceladas mostra o aviso', () => {
    mocks.preference.current = { empresa: false, usuario: null, efetiva: false }
    renderTab([cancelled])
    expect(screen.getByText('Só há documentos cancelados.')).toBeTruthy()
    expect(screen.queryByTestId('summary-Canceladas')).toBeNull()
  })

  it('clicar na linha (ou Enter) leva ao funil; ações não navegam; sem funil a linha não é clicável', () => {
    renderTab([cot])
    fireEvent.click(rows()[0]!)
    expect(mocks.push).toHaveBeenCalledWith('/acme/funil/c1')
    fireEvent.keyDown(rows()[0]!, { key: 'Enter' })
    expect(mocks.push).toHaveBeenCalledTimes(2)
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Baixar PDF' }))
    expect(mocks.download).toHaveBeenCalledWith(cot)
    expect(mocks.push).toHaveBeenCalledTimes(2)
    cleanup()
    renderTab([cot], { funnelHref: null })
    fireEvent.click(rows()[0]!)
    expect(mocks.push).toHaveBeenCalledTimes(2)
    expect(rows()[0]!.hasAttribute('tabindex')).toBe(false)
  })

  it('Visualizar PDF abre o modal; documento não enviado mostra o aviso', () => {
    renderTab([draft])
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Visualizar PDF' }))
    expect(mocks.push).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Esta cotação ainda não foi enviada ao cliente.')).toBeTruthy()
    expect(dialog.querySelector('iframe')?.getAttribute('src')).toBe('blob:pdf')
    expect(mocks.pdfUrl).toHaveBeenLastCalledWith(draft)
  })

  it('Baixar da cotação exige quotes.send; da proposta, sempre', () => {
    renderTab([cot, v2], { can: { ...ALL_PERMISSIONS, baixarCotacao: false } })
    const [first, second] = rows()
    expect(within(first!).queryByRole('button', { name: 'Baixar PDF' })).toBeNull()
    expect(within(second!).getByRole('button', { name: 'Baixar PDF' })).toBeTruthy()
  })

  it('versões agrupadas: a mais recente na linha; o chevron abre e fecha; "Expandir todas as versões"', () => {
    renderTab([v2, v1])
    expect(rows()).toHaveLength(1)
    expect(screen.queryAllByTestId('history-version-row')).toHaveLength(0)
    const chevron = screen.getByRole('button', { name: /Expandir versões anteriores/ })
    fireEvent.click(chevron)
    expect(mocks.push).not.toHaveBeenCalled()
    expect(screen.getAllByTestId('history-version-row')).toHaveLength(1)
    expect(within(screen.getByTestId('history-version-row')).getByTestId('document-status').textContent).toBe('Substituída')
    fireEvent.click(screen.getByRole('button', { name: /Recolher versões anteriores/ }))
    expect(screen.queryAllByTestId('history-version-row')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Expandir todas as versões' }))
    expect(screen.getAllByTestId('history-version-row')).toHaveLength(1)
  })

  it('25 linhas por página e troca de página pela URL', () => {
    const many = Array.from({ length: 26 }, (_, index): ClientQuoteDto => ({ ...draft, id: `q${index}`, documentoKey: `cotacao:q${index}`, codigo: `COT-${String(index).padStart(6, '0')}` }))
    renderTab(many)
    expect(rows()).toHaveLength(25)
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }))
    expect(onFiltersChange).toHaveBeenCalledWith({ pagina: '2' })
    cleanup()
    renderTab(many, { page: 2 })
    expect(rows()).toHaveLength(1)
  })

  it('filtros vindos do link valem só para a tabela; filtro sem resultado oferece "Limpar filtros"', () => {
    renderTab(helena, { filters: f({ categoria: 'propostas', status: ['aprovadas'] }) })
    expect(within(screen.getByTestId('summary-Aprovadas')).getByText('1')).toBeTruthy()
    expect(screen.getByText('Nenhum documento com estes filtros.')).toBeTruthy()
    // O "X" dos filtros tem o mesmo nome; aqui é a ação do estado vazio.
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpar filtros' }).find((button) => button.textContent === 'Limpar filtros')!)
    expect(onFiltersChange).toHaveBeenLastCalledWith(DEFAULT_HISTORY_FILTERS)
  })

  it('Categoria muda pela aba de opções; só com cotações e propostas', () => {
    renderTab(helena)
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Categoria' })).getByRole('radio', { name: 'Cotação' }))
    expect(onFiltersChange).toHaveBeenCalledWith({ categoria: 'cotacoes' })
    cleanup()
    renderTab([cot], { can: { ...ALL_PERMISSIONS, propostas: false } })
    expect(screen.queryByRole('radiogroup', { name: 'Categoria' })).toBeNull()
  })

  it('estados: carregando, erro com tentar de novo e vazio com Ver no funil', () => {
    render(<ClientProposalsTab query={{ isLoading: true, isError: false, refetch: vi.fn() }} filters={DEFAULT_HISTORY_FILTERS} page={1} onFiltersChange={onFiltersChange} funnelHref={null} can={ALL_PERMISSIONS} />)
    expect(screen.getByLabelText('Carregando o histórico')).toBeTruthy()
    cleanup()
    const refetch = vi.fn()
    render(<ClientProposalsTab query={{ isLoading: false, isError: true, refetch }} filters={DEFAULT_HISTORY_FILTERS} page={1} onFiltersChange={onFiltersChange} funnelHref={null} can={ALL_PERMISSIONS} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(refetch).toHaveBeenCalled()
    cleanup()
    renderTab([])
    expect(screen.getByText('Nenhuma proposta ou cotação enviada')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Ver no funil/ }).getAttribute('href')).toBe('/acme/funil/c1')
  })
})
