import { describe, expect, it } from 'vitest'
import type { ClientDocumentDto, ClientProposalDto, ClientQuoteDto } from '@/features/proposals/types'
import {
  approvedAmount,
  cancellationHint,
  cancellationLine,
  cancelledCaption,
  DEFAULT_HISTORY_FILTERS,
  documentLabel,
  documentName,
  documentStatus,
  documentStatusLabel,
  effectiveFilters,
  filterGroups,
  groupVersions,
  hasActiveFilters,
  historyCount,
  migrateLegacyFilters,
  paginate,
  secondaryChips,
  summarizeHistory,
  visibleHistory,
  type HistoryFilters,
} from '@/features/proposals/utils/client-history'

const base: ClientProposalDto = {
  tipo: 'proposta', id: 'p', leadId: 'l1', quoteId: 'q', numero: '000124', versao: 1, templateNome: 'Padrão',
  categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, status: 'emitida',
  substituida: false, cancelada: false, vencida: false, desatualizada: false, atual: true, cotacaoAberta: true,
  resposta: { situacao: 'sem_resposta', origem: null, motivo: null, em: null, por: null },
  total: 1000, economia: 0, validaAte: '2026-10-30T12:00:00Z', fileName: 'x.pdf', envios: [], criadaEm: '2026-10-10T12:00:00Z', criadaPor: 'Ana',
  cancelamento: null,
  documentoKey: 'proposta:q', filialNome: 'Cambé', enviadaEm: null, vencimento: '2026-10-30T12:00:00Z', responsavelNome: 'Ana', naoEnviada: true,
}
const doc = (over: Partial<ClientProposalDto>): ClientProposalDto => ({ ...base, ...over })

const quoteBase: ClientQuoteDto = {
  tipo: 'cotacao', id: 'q1', leadId: 'l1', codigo: 'COT-000001', situacao: 'aguardando', motivoPerda: null, montadaPeloAgente: false,
  total: 6395.6, itens: 2, ultimoEnvio: null, criadaEm: '2026-10-20T20:06:00Z', criadaPor: 'Ana', cancelamento: null,
  documentoKey: 'cotacao:q1', filialNome: 'Cambé', enviadaEm: null, vencimento: null, responsavelNome: 'Ana', naoEnviada: true,
}
const quote = (over: Partial<ClientQuoteDto>): ClientQuoteDto => ({ ...quoteBase, documentoKey: `cotacao:${over.id ?? 'q1'}`, ...over })

const f = (over: Partial<HistoryFilters>): HistoryFilters => ({ ...DEFAULT_HISTORY_FILTERS, ...over })
const NOW = new Date('2026-10-25T12:00:00Z')

// 000124 v2 aguardando, 000124 v1 substituída e 000120 v1 (lead de 2025) reprovada.
const v2 = doc({ id: 'a', numero: '000124', versao: 2, criadaEm: '2026-10-12T12:00:00Z' })
const v1 = doc({ id: 'b', numero: '000124', versao: 1, substituida: true, atual: false, criadaEm: '2026-10-11T12:00:00Z' })
const old = doc({ id: 'c', leadId: 'l0', quoteId: 'q0', documentoKey: 'proposta:q0', numero: '000120', versao: 1, criadaEm: '2025-05-01T12:00:00Z', vencimento: '2025-05-30T12:00:00Z', resposta: { situacao: 'reprovada', origem: 'manual', motivo: 'Preço acima do esperado', em: '2025-05-10T12:00:00Z', por: 'Maria' } })
const history = [v2, v1, old]

// CA-01 (issue #123): COT-000001 aceita (só o 112H) e a Proposta 000001 v1 cancelada na conversão.
const conversion = { origem: 'conversao' as const, em: '2026-10-20T20:12:00Z', por: 'Letícia', etapa: null, cotacaoAceita: 'COT-000001' }
const accepted = quote({ situacao: 'aprovada', total: 6395.6, enviadaEm: '2026-10-20T20:06:00Z', naoEnviada: false })
const cancelledProposal = doc({ id: 'p1', numero: '000001', cancelada: true, total: 6319.6, quoteId: 'q2', documentoKey: 'proposta:q2', enviadaEm: '2026-10-20T20:10:00Z', naoEnviada: false, cancelamento: { ...conversion, cotacao: 'COT-000002' } })
const leticia = [cancelledProposal, accepted]

describe('cards e contagem do histórico do cliente', () => {
  it('cards contam só as versões vigentes (critério 3)', () => {
    expect(summarizeHistory(history, { exibirCanceladas: false })).toEqual({ vigentes: 2, aprovadas: 0, valorAprovado: 0, reprovadas: 1, aguardando: 1, canceladas: null })
  })

  it('cancelada fica fora dos cards como a substituída; aprovadas somam o valor', () => {
    const approved = doc({ id: 'e', total: 97000, resposta: { ...base.resposta, situacao: 'aprovada' } })
    expect(summarizeHistory([doc({ id: 'd', cancelada: true }), approved], { exibirCanceladas: false })).toMatchObject({ vigentes: 1, aprovadas: 1, valorAprovado: 97000 })
    expect(approvedAmount(97000).replace(/\s/g, ' ')).toBe('R$ 97.000')
  })

  it('regressão #123: a COT-000001 aparece Aprovada, a aba mostra 1 e Canceladas 1', () => {
    expect(historyCount(leticia)).toBe(1)
    expect(summarizeHistory(leticia, { exibirCanceladas: true })).toEqual({ vigentes: 1, aprovadas: 1, valorAprovado: 6395.6, reprovadas: 0, aguardando: 0, canceladas: { cotacoes: 0, propostas: 1 } })
    expect(documentStatus(accepted, NOW)).toBe('aprovada')
    expect(groupVersions(leticia).map((group) => group.principal.id)).toEqual(['p1', 'q1'])
  })

  it('canceladas: só a última versão de cada documento e somem com a configuração desligada', () => {
    const cancelledQuote = quote({ id: 'q5', situacao: 'cancelada' })
    const oldVersion = doc({ id: 'p0', cancelada: true, substituida: true, atual: false })
    const items = [cancelledQuote, cancelledProposal, oldVersion, accepted]
    expect(summarizeHistory(items, { exibirCanceladas: true }).canceladas).toEqual({ cotacoes: 1, propostas: 1 })
    expect(cancelledCaption({ cotacoes: 1, propostas: 2 })).toBe('1 cotação · 2 propostas')
    expect(visibleHistory(items, false).map((item) => item.id)).toEqual(['q1'])
  })
})

describe('status único e chips', () => {
  it('prioridade: Cancelada > Substituída > Aprovada > Reprovada > Vencida > Aguardando cliente', () => {
    expect(documentStatus(doc({ cancelada: true, substituida: true, resposta: { ...base.resposta, situacao: 'aprovada' } }), NOW)).toBe('cancelada')
    expect(documentStatus(v1, NOW)).toBe('substituida')
    expect(documentStatus(doc({ vencida: true, resposta: { ...base.resposta, situacao: 'aprovada' } }), NOW)).toBe('aprovada')
    expect(documentStatus(old, NOW)).toBe('reprovada')
    expect(documentStatus(doc({ vencida: true }), NOW)).toBe('vencida')
    expect(documentStatus(v2, NOW)).toBe('aguardando')
  })

  it('cotação: situação, Reprovada de lead Perdido e Vencida quando a validade do envio passou', () => {
    expect(documentStatus(quote({ situacao: 'reprovada' }), NOW)).toBe('reprovada')
    expect(documentStatus(quote({ situacao: 'cancelada' }), NOW)).toBe('cancelada')
    expect(documentStatus(quote({ vencimento: '2026-10-24T12:00:00Z' }), NOW)).toBe('vencida')
    expect(documentStatus(quote({ vencimento: '2026-10-26T12:00:00Z' }), NOW)).toBe('aguardando')
  })

  it('rótulo no gênero do documento e chips Desatualizada / Não enviada', () => {
    const budget = doc({ categoria: { nome: 'Orçamentos', titulo: 'Orçamento', artigo: 'o' }, resposta: { ...base.resposta, situacao: 'aprovada' } })
    expect(documentStatusLabel(budget, 'aprovada')).toBe('Aprovado')
    expect(documentStatusLabel(v2, 'aguardando')).toBe('Aguardando cliente')
    expect(secondaryChips(doc({ desatualizada: true }), 'aguardando')).toEqual(['desatualizada', 'nao_enviada'])
    expect(secondaryChips(doc({ desatualizada: true, naoEnviada: false }), 'substituida')).toEqual([])
    expect(secondaryChips(cancelledProposal, 'cancelada')).toEqual([])
  })

  it('dica do chip Cancelada: a causa do cancelamento', () => {
    expect(cancellationHint(cancelledProposal)).toBe('Cancelada com a cotação COT-000002 · Cancelada na conversão com a COT-000001 em 20/10/2026')
    expect(cancellationHint(quote({ situacao: 'cancelada', cancelamento: { origem: 'manual', em: '2026-10-21T12:00:00Z', por: 'Ana', etapa: null, cotacaoAceita: null } }))).toBe('Cancelada por Ana em 21/10/2026')
    expect(cancellationHint(v2)).toBeNull()
  })

  it('causa do cancelamento: conversão, volta de etapa, manual e dados antigos', () => {
    const em = '2026-10-20T15:00:00Z'
    expect(cancellationLine({ ...conversion, em, cotacaoAceita: null })).toBe('Cancelada na conversão em 20/10/2026')
    expect(cancellationLine({ origem: 'volta_etapa', em, por: 'Ana', etapa: 'lead', cotacaoAceita: null })).toBe('Cancelada ao voltar o lead para Lead em 20/10/2026')
    expect(cancellationLine({ origem: 'volta_etapa', em, por: null, etapa: null, cotacaoAceita: null })).toBe('Cancelada ao voltar o lead de etapa em 20/10/2026')
    expect(cancellationLine({ origem: 'manual', em, por: null, etapa: null, cotacaoAceita: null })).toBe('Cancelada manualmente em 20/10/2026')
    expect(cancellationLine({ origem: null, em, por: null, etapa: null, cotacaoAceita: null })).toBe('Cancelada em 20/10/2026')
  })

  it('nome da linha', () => {
    expect(documentLabel(v2)).toBe('Proposta nº 000124 · v2')
    expect(documentName(accepted)).toBe('Cotação COT-000001')
  })
})

describe('tabela: versões, filtros e páginas', () => {
  it('agrupa as versões: a mais recente é a linha, as anteriores ficam abaixo; ordem pela data de envio (ou criação)', () => {
    const groups = groupVersions([v1, old, v2, accepted])
    expect(groups.map((group) => group.principal.id)).toEqual(['q1', 'a', 'c'])
    expect(groups[1]!.anteriores.map((item) => item.id)).toEqual(['b'])
  })

  it('Categoria e vários status valem pela versão mais recente', () => {
    const groups = groupVersions([...history, accepted, quote({ id: 'q3', criadaEm: '2026-10-01T12:00:00Z' })])
    const ids = (filters: HistoryFilters) => filterGroups(groups, filters, NOW).map((group) => group.principal.id)
    expect(ids(f({ categoria: 'cotacoes' }))).toEqual(['q1', 'q3'])
    expect(ids(f({ categoria: 'propostas', status: ['reprovadas'] }))).toEqual(['c'])
    expect(ids(f({ status: ['aguardando', 'aprovadas'] }))).toEqual(['q1', 'a', 'q3'])
    expect(ids(DEFAULT_HISTORY_FILTERS)).toHaveLength(4)
  })

  it('Substituídas: entra o grupo com versão anterior substituída, já aberto', () => {
    const [group] = filterGroups(groupVersions(history), f({ status: ['substituidas'] }), NOW)
    expect(group).toMatchObject({ key: 'proposta:q', autoExpand: true })
    expect(filterGroups(groupVersions(history), f({ status: ['aguardando'] }), NOW)[0]!.autoExpand).toBe(false)
  })

  it('período de envio usa a criação sem envio (limites inclusivos); vencimento tira quem não tem', () => {
    const groups = groupVersions([accepted, old, quote({ id: 'q9', criadaEm: '2026-10-05T12:00:00Z' })])
    const ids = (filters: HistoryFilters) => filterGroups(groups, filters, NOW).map((group) => group.principal.id)
    expect(ids(f({ envioDe: '2026-10-05', envioAte: '2026-10-20' }))).toEqual(['q1', 'q9'])
    expect(ids(f({ envioAte: '2025-12-31' }))).toEqual(['c'])
    expect(ids(f({ vencDe: '2025-05-01', vencAte: '2025-05-31' }))).toEqual(['c'])
  })

  it('25 por página; página fora do intervalo vira a última', () => {
    const items = Array.from({ length: 26 }, (_, index) => index)
    expect(paginate(items, 1)).toMatchObject({ page: 1, totalPages: 2 })
    expect(paginate(items, 1).items).toHaveLength(25)
    expect(paginate(items, 2).items).toEqual([25])
    expect(paginate(items, 9).page).toBe(2)
    expect(paginate([], 3)).toMatchObject({ page: 1, totalPages: 1, items: [] })
  })

  it('filtros efetivos: Canceladas some com a configuração desligada; Categoria só com os dois tipos', () => {
    const filters = f({ categoria: 'cotacoes', status: ['canceladas', 'aprovadas'] })
    expect(effectiveFilters(filters, { exibirCanceladas: false, tipos: { cotacoes: true, propostas: false } })).toMatchObject({ categoria: 'todas', status: ['aprovadas'] })
    expect(effectiveFilters(filters, { exibirCanceladas: true, tipos: { cotacoes: true, propostas: true } })).toMatchObject({ categoria: 'cotacoes', status: ['canceladas', 'aprovadas'] })
    expect(hasActiveFilters(DEFAULT_HISTORY_FILTERS)).toBe(false)
    expect(hasActiveFilters(f({ envioDe: '2026-10-01' }))).toBe(true)
  })

  it('links antigos: tipo/situacao/resultado viram categoria/status', () => {
    expect(migrateLegacyFilters(DEFAULT_HISTORY_FILTERS, { tipo: 'cotacoes', situacao: 'canceladas', resultado: '' })).toMatchObject({ categoria: 'cotacoes', status: ['canceladas'] })
    expect(migrateLegacyFilters(DEFAULT_HISTORY_FILTERS, { tipo: 'todos', situacao: '', resultado: 'reprovadas' })).toMatchObject({ categoria: 'todas', status: ['reprovadas'] })
    expect(migrateLegacyFilters(f({ status: ['aprovadas'] }), { tipo: '', situacao: 'aguardando', resultado: '' }).status).toEqual(['aprovadas'])
  })

  it('a lista unificada respeita o tipo do documento (cotação e proposta com o mesmo id)', () => {
    const items: ClientDocumentDto[] = [quote({ id: 'x' }), doc({ id: 'x', documentoKey: 'proposta:x' })]
    expect(groupVersions(items)).toHaveLength(2)
  })
})
