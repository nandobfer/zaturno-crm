import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown> & { _id: string; companyId: string; chave: string; padrao: string | null; ordem: number; ativo: boolean }

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  rows: [] as Row[],
  recordAudit: vi.fn(),
  publish: vi.fn(),
  prepare: vi.fn(),
  evaluate: vi.fn(),
  revenue: vi.fn(),
  rules: vi.fn(),
  sentQuote: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}
const matches = (row: Row, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === 'object' && '$ne' in value) return key === 'padrao' ? row.padrao !== null : String(row[key]) !== String((value as { $ne: unknown }).$ne)
    return String(row[key]) === String(value)
  })

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (c: string, b: string) => `private-company-${c}-branch-${b}` }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/CustomField', () => ({
  CustomField: { find: () => chain(() => [{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Indústria'], permissao: null, usos: { filtro: true } }]) },
}))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [] }))
vi.mock('@/features/campaigns/services/audience-service', () => ({
  prepareAudience: mocks.prepare,
  evaluatePrepared: mocks.evaluate,
  revenueStatus: mocks.revenue,
  withClientFieldMatches: async (_ctx: unknown, prepared: unknown) => prepared,
}))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: mocks.rules, usesRiskBand: (rules: { risco: boolean }) => rules.risco }))
vi.mock('@/features/unclosed-quotes/services/unclosed-quotes-service', () => ({ companyHasSentQuote: mocks.sentQuote }))
vi.mock('@/lib/db/models/AudiencePreset', () => {
  class AudiencePreset {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, { _id: `n${mocks.rows.length}`.padEnd(24, '0'), ...data })
    }
    set() {}
    async save() {
      mocks.rows.push(this as unknown as Row)
    }
    toObject() {
      return { ...this }
    }
    static find(filter: Record<string, unknown>) {
      return chain(() => mocks.rows.filter((row) => matches(row, filter)).sort((a, b) => a.ordem - b.ordem))
    }
    static findOne(filter: Record<string, unknown>) {
      return chain(() => mocks.rows.filter((row) => matches(row, filter)).sort((a, b) => b.ordem - a.ordem)[0] ?? null)
    }
    static async exists(filter: Record<string, unknown>) {
      return mocks.rows.some((row) => matches(row, filter)) ? { _id: 'x' } : null
    }
    static async countDocuments(filter: Record<string, unknown>) {
      return mocks.rows.filter((row) => matches(row, filter)).length
    }
    static async updateOne(filter: Record<string, unknown>, update: { $setOnInsert: Record<string, unknown> }) {
      if (!mocks.rows.some((row) => matches(row, filter))) mocks.rows.push({ _id: `d${mocks.rows.length}`.padEnd(24, '0'), companyId: String(filter.companyId), ...update.$setOnInsert, padrao: String(filter.padrao) } as Row)
    }
    static findOneAndUpdate(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) {
      return chain(() => {
        const row = mocks.rows.find((item) => matches(item, filter))
        if (row) Object.assign(row, update.$set)
        return row ?? null
      })
    }
    static async bulkWrite(ops: Array<{ updateOne: { filter: { _id: unknown }; update: { $set: { ordem: number } } } }>) {
      for (const op of ops) Object.assign(mocks.rows.find((row) => row._id === String(op.updateOne.filter._id))!, op.updateOne.update.$set)
    }
  }
  return { AudiencePreset }
})

import { GET, POST } from '@/app/api/[slug]/settings/audience-presets/route'
import { PATCH } from '@/app/api/[slug]/settings/audience-presets/[id]/route'
import { PUT } from '@/app/api/[slug]/settings/audience-presets/reorder/route'
import { POST as READY } from '@/app/api/[slug]/campaigns/ready-audiences/route'
import { presetAvailable, resolvePresetFilters } from '@/features/audience-presets/services/audience-preset-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const url = 'http://x/api/acme/settings/audience-presets'
const get = () => new NextRequest(url)
const body = (method: string, payload: unknown, target = url) => new NextRequest(target, { method, body: JSON.stringify(payload) })

const AVAILABLE = { faixaEmRisco: true, historicoDisponivel: true, faturamentoDisponivel: true, classificadorAtivo: false, carteiraRestrita: false, cotacaoEnviada: true }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rows = []
  mocks.prepare.mockResolvedValue({ historico: { disponivel: false }, classificador: null, carteiraRestrita: false })
  mocks.evaluate.mockResolvedValue({ clientes: 42 })
  mocks.revenue.mockResolvedValue({ disponivel: true, motivo: null })
  mocks.rules.mockResolvedValue({ risco: false })
  mocks.sentQuote.mockResolvedValue(true)
})

describe('públicos prontos (Configurações › Públicos prontos, #197)', () => {
  it('lista com os seis padrão criados na primeira leitura, uma vez só, na ordem', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const first = await (await GET(get(), params)).json()
    expect(first.data.map((item: { nome: string }) => item.nome)).toEqual(['Reativar inativos', 'Segurar quem está esfriando', 'Compraram neste mês no ano passado', 'Maiores clientes', 'Prospects sem compra', 'Recuperar cotações não fechadas'])
    expect(first.data[2].filtros).toEqual({ periodoCompra: { modo: 'comprou_entre', atalho: 'mesmo_mes_ano_passado' } })
    // Sexto padrão com Perdida + Vencida e o atalho "Últimos 90 dias" (relativo).
    expect(first.data[5]).toMatchObject({
      descricao: 'Clientes que receberam cotação e não fecharam',
      padrao: true,
      filtros: { cotacaoNaoFechada: { situacoes: ['perdida', 'vencida'], periodo: { atalho: 'ultimos_90_dias' } } },
    })
    await GET(get(), params)
    expect(mocks.rows).toHaveLength(6)
    expect(mocks.rows.every((row) => row.companyId === IDS.companyA)).toBe(true)
  })

  it('empresa que já tinha os cinco padrão recebe o sexto no fim, sem mexer na ordem que ela definiu (idempotente)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    mocks.rows = ['reativar_inativos', 'segurar_esfriando', 'mesmo_mes_ano_passado', 'maiores_clientes', 'prospects_sem_compra'].map((padrao, index) => ({
      _id: `o${index}`.padEnd(24, '0'),
      companyId: IDS.companyA,
      chave: padrao,
      nome: padrao,
      descricao: '',
      icone: 'users',
      filtros: { situacaoCompra: ['inativo'] },
      padrao,
      // A empresa reordenou: o último padrão antigo é o primeiro.
      ordem: 4 - index,
      ativo: true,
    }))
    const first = await (await GET(get(), params)).json()
    expect(first.data.at(-1).nome).toBe('Recuperar cotações não fechadas')
    expect(first.data.slice(0, 5).map((item: { id: string }) => item.id)).toEqual([...mocks.rows.slice(0, 5)].sort((a, b) => a.ordem - b.ordem).map((row) => row._id))
    expect(mocks.rows.find((row) => row.padrao === 'recuperar_cotacoes_nao_fechadas')!.ordem).toBe(5)
    await GET(get(), params)
    expect(mocks.rows).toHaveLength(6)
  })

  it('criar exige ao menos um filtro e nome único (sem acento/caixa); audita e avisa em tempo real', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await POST(body('POST', { nome: 'Pneus de carga', icone: 'truck', filtros: {} }), params)).status).toBe(400)
    const res = await POST(body('POST', { nome: 'Pneus de carga', descricao: 'Compraram pneus de carga', icone: 'truck', filtros: { compraProdutos: [{ tipo: 'comprou', produtos: { categorias: ['Pneus de carga'] }, periodoMeses: 12 }] } }), params)
    expect(res.status).toBe(201)
    expect((await res.json()).data).toMatchObject({ nome: 'Pneus de carga', icone: 'truck', ativo: true, padrao: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'PublicoPronto', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'audience-presets-updated' }))
    expect((await POST(body('POST', { nome: 'PNEUS DE CÁRGA', icone: 'truck', filtros: { situacaoCompra: ['ativo'] } }), params)).status).toBe(409)
  })

  it('campos do cliente (ZC-87): gravados na grafia do campo e opção fora da lista → 422; a contagem do cartão recebe o filtro', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const created = await POST(body('POST', { nome: 'Indústrias', icone: 'users', filtros: { camposCliente: [{ chave: 'categoria', valores: ['industria'] }] } }), params)
    expect(created.status).toBe(201)
    expect((await created.json()).data.filtros).toEqual({ camposCliente: [{ chave: 'categoria', valores: ['Indústria'] }] })
    const invalid = await POST(body('POST', { nome: 'Governo', icone: 'users', filtros: { camposCliente: [{ chave: 'categoria', valores: ['Governo'] }] } }), params)
    expect(invalid.status).toBe(422)
    expect(await invalid.json()).toMatchObject({ error: 'Categoria: "Governo" não é uma opção do campo.' })
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    await READY(body('POST', { filiais: 'todas', lista: null }, 'http://x/api/acme/campaigns/ready-audiences'), params)
    expect(mocks.evaluate).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ filtros: { camposCliente: [{ chave: 'categoria', valores: ['Indústria'] }] } }), undefined)
  })

  it('editar e desativar com auditoria; reordenar exige a lista inteira; id de outra empresa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    await GET(get(), params)
    const first = mocks.rows[0]!
    const res = await PATCH(body('PATCH', { nome: 'Reativar clientes parados', ativo: false }, 'http://x'), { params: Promise.resolve({ slug: 'acme', id: first._id }) })
    expect((await res.json()).data).toMatchObject({ nome: 'Reativar clientes parados', ativo: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PublicoPronto', acao: 'ATUALIZAR' }))
    expect((await PATCH(body('PATCH', { ativo: true }, 'http://x'), { params: Promise.resolve({ slug: 'acme', id: 'ffffffffffffffffffffffff' }) })).status).toBe(404)
    const ids = mocks.rows.map((row) => row._id)
    expect((await PUT(body('PUT', { ids: ids.slice(1) }), params)).status).toBe(409)
    const reordered = await (await PUT(body('PUT', { ids: [...ids].reverse() }), params)).json()
    expect(reordered.data[0].id).toBe(ids[5])
  })

  it('permissões: configurar exige "Configurar públicos prontos" (Vendedor 403); slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await GET(get(), params)).status).toBe(403)
    expect((await POST(body('POST', { nome: 'Teste', icone: 'users', filtros: { situacaoCompra: ['ativo'] } }), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(get(), params)).status).toBe(404)
  })
})

describe('públicos prontos na campanha', () => {
  it('só os ativos e disponíveis, com a contagem de hoje nas filiais e na lista da campanha', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    await GET(get(), params)
    mocks.rows[0]!.ativo = false
    const res = await READY(body('POST', { filiais: 'todas', lista: null }, 'http://x/api/acme/campaigns/ready-audiences'), params)
    const data = (await res.json()).data as Array<{ nome: string; clientes: number }>
    // Sem "Em risco" nas regras e sem histórico: somem "Segurar…" e "Compraram neste mês…"; o 1º está inativo.
    expect(data.map((item) => item.nome)).toEqual(['Maiores clientes', 'Prospects sem compra', 'Recuperar cotações não fechadas'])
    expect(data.every((item) => item.clientes === 42)).toBe(true)
    expect(mocks.prepare).toHaveBeenCalledTimes(1)
  })

  it('"Recuperar cotações não fechadas" não aparece quando a empresa não tem nenhuma cotação enviada', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.sentQuote.mockResolvedValue(false)
    const res = await READY(body('POST', { filiais: 'todas', lista: null }, 'http://x/api/acme/campaigns/ready-audiences'), params)
    const data = (await res.json()).data as Array<{ nome: string }>
    expect(data.map((item) => item.nome)).not.toContain('Recuperar cotações não fechadas')
    expect(data.map((item) => item.nome)).toContain('Prospects sem compra')
  })

  it('o período do público pronto de cotação não fechada segue relativo na campanha (o atalho vai junto)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    await READY(body('POST', { filiais: 'todas', lista: null }, 'http://x/api/acme/campaigns/ready-audiences'), params)
    const filtros = mocks.evaluate.mock.calls.map((call) => (call[2] as { filtros: { cotacaoNaoFechada?: { periodo?: { atalho?: string } } } }).filtros).find((item) => item.cotacaoNaoFechada)
    expect(filtros?.cotacaoNaoFechada?.periodo?.atalho).toBe('ultimos_90_dias')
  })

  it('disponibilidade de cada filtro e o período relativo resolvido no dia', () => {
    expect(presetAvailable({ situacaoCompra: ['em_risco'] }, { ...AVAILABLE, faixaEmRisco: false })).toBe(false)
    expect(presetAvailable({ faturamento12m: { de: 100_000, ate: null } }, { ...AVAILABLE, faturamentoDisponivel: false })).toBe(false)
    expect(presetAvailable({ compraProdutos: [{ tipo: 'comprou', produtos: { categorias: ['A'] }, periodoMeses: 6 }] }, { ...AVAILABLE, historicoDisponivel: false })).toBe(false)
    expect(presetAvailable({ carteira: { vendedores: [], incluirBolsao: false } }, { ...AVAILABLE, carteiraRestrita: true })).toBe(false)
    expect(presetAvailable({ situacaoCompra: ['inativo'] }, AVAILABLE)).toBe(true)
    expect(presetAvailable({ cotacaoNaoFechada: { periodo: null } }, { ...AVAILABLE, cotacaoEnviada: false })).toBe(false)
    expect(presetAvailable({ cotacaoNaoFechada: { periodo: null } }, AVAILABLE)).toBe(true)
    expect(resolvePresetFilters({ periodoCompra: { modo: 'comprou_entre', atalho: 'mesmo_mes_ano_passado' } }, '2026-10-29').periodoCompra).toEqual({ modo: 'comprou_entre', atalho: 'mesmo_mes_ano_passado', de: '2025-10-01', ate: '2025-10-31' })
  })
})
