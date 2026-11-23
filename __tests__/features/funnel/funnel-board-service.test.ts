import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Serviço do quadro configurável do funil (ZC-29), com coleções em memória: seed preguiçoso, criar
 * depois de uma coluna, renomear sem tocar em lead, exclusões recusadas (desfecho, automação e leads),
 * reordenar com conflito, automações validadas e restaurar padrão. Toda mutação audita e publica.
 */

const mocks = vi.hoisted(() => ({
  colunas: [] as Array<Record<string, unknown>>,
  layout: null as Record<string, unknown> | null,
  leads: [] as Array<Record<string, unknown>>,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  logInfo: vi.fn(),
  columnReads: 0,
}))

const company = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const same = (value: unknown) => String(value)

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.logInfo }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (id: string, filial: string) => `private-company-${id}-${filial}` }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: { countDocuments: async (filter: { etapa?: string }) => mocks.leads.filter((lead) => !filter.etapa || lead.etapa === filter.etapa).length },
}))
vi.mock('@/lib/db/models/FunnelColumn', () => {
  const matches = (column: Record<string, unknown>, filter: Record<string, unknown>) => Object.entries(filter).every(([key, value]) => same(column[key]) === same(value))
  class FunnelColumn {
    data: Record<string, unknown>
    constructor(data: Record<string, unknown>) {
      this.data = { ...data }
    }
    set(patch: Record<string, unknown>) {
      Object.assign(this.data, patch)
    }
    async save() {
      mocks.colunas.push(this.data)
      return this.data
    }
    static exists = async (filter: Record<string, unknown>) => (mocks.colunas.some((column) => matches(column, filter)) ? { _id: 'x' } : null)
    static insertMany = async (docs: Array<Record<string, unknown>>) => {
      for (const doc of docs) {
        if (mocks.colunas.some((column) => same(column.companyId) === same(doc.companyId) && column.key === doc.key)) {
          throw Object.assign(new Error('dup'), { code: 11000 })
        }
        mocks.colunas.push({ ...doc })
      }
      return docs
    }
    static find = (filter: Record<string, unknown>) => {
      mocks.columnReads += 1
      const query = { sort: () => query, lean: async () => mocks.colunas.filter((column) => matches(column, filter)) }
      return query
    }
    static findOne = (filter: Record<string, unknown>) => {
      const query = { lean: async () => mocks.colunas.find((column) => matches(column, filter)) ?? null }
      return query
    }
    static updateOne = async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $setOnInsert?: Record<string, unknown> }, options?: { upsert?: boolean }) => {
      const found = mocks.colunas.find((column) => matches(column, filter))
      if (!found && options?.upsert) {
        mocks.colunas.push({ ...filter, ...update.$set, ...update.$setOnInsert })
        return { modifiedCount: 1 }
      }
      if (!found) return { modifiedCount: 0 }
      Object.assign(found, update.$set ?? {})
      return { modifiedCount: 1 }
    }
    static deleteOne = async (filter: Record<string, unknown>) => {
      const index = mocks.colunas.findIndex((column) => matches(column, filter))
      if (index >= 0) mocks.colunas.splice(index, 1)
      return { deletedCount: index >= 0 ? 1 : 0 }
    }
    static create = async (doc: Record<string, unknown>) => {
      mocks.colunas.push({ ...doc })
      return doc
    }
  }
  return { FunnelColumn }
})
vi.mock('@/lib/db/models/FunnelLayout', () => {
  class FunnelLayout {
    static exists = async (filter: { companyId: string }) => (mocks.layout && same(mocks.layout.companyId) === same(filter.companyId) ? { _id: 'layout' } : null)
    static findOne = (filter: { companyId: string }) => {
      const found = () => (mocks.layout && same(mocks.layout.companyId) === same(filter.companyId) ? { ...mocks.layout } : null)
      const query = { select: () => query, lean: async () => found() }
      return query
    }
    static updateOne = async (filter: { companyId: string }, update: { $set?: Record<string, unknown>; $setOnInsert?: Record<string, unknown>; $inc?: Record<string, number> }, options?: { upsert?: boolean }) => {
      if (!mocks.layout) {
        if (!options?.upsert) return { modifiedCount: 0 }
        mocks.layout = { companyId: filter.companyId, ordem: [], automacoes: {}, ...update.$setOnInsert, ...update.$set }
        return { modifiedCount: 1 }
      }
      Object.assign(mocks.layout, update.$set ?? {})
      for (const [field, by] of Object.entries(update.$inc ?? {})) mocks.layout[field] = Number(mocks.layout[field] ?? 0) + by
      return { modifiedCount: 1 }
    }
  }
  return { FunnelLayout }
})

import {
  assertCreatableStage,
  assertStage,
  clearFunnelBoardCache,
  createFunnelColumn,
  deleteFunnelColumn,
  ensureFunnelBoard,
  getFunnelBoard,
  reorderFunnelColumns,
  restoreFunnelBoard,
  updateFunnelAutomations,
  updateFunnelColumn,
} from '@/features/funnel/services/funnel-board-service'
import { COLUMN_DESCRIPTION_MAX, COLUMN_NAME_MAX, MAX_FUNNEL_COLUMNS } from '@/features/funnel/board'
import { companyCtx } from '../../helpers/auth'

const ctx = () => companyCtx(['gerente'])
const fields = (over: Record<string, unknown> = {}) => ({
  nome: 'Negociação',
  cor: '#2563EB',
  icone: 'handshake' as const,
  descricao: 'Proposta na mesa.',
  permiteCriacao: false,
  cancelaCotacoes: false,
  exigeJustificativa: false,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.colunas = []
  mocks.layout = null
  mocks.leads = []
  mocks.columnReads = 0
  clearFunnelBoardCache()
})

describe('teto de colunas (F6)', () => {
  it(`com ${MAX_FUNNEL_COLUMNS} colunas, criar outra → 409 COLUMN_LIMIT e nada é gravado`, async () => {
    await getFunnelBoard(company)
    for (let i = mocks.colunas.length; i < MAX_FUNNEL_COLUMNS; i += 1) await createFunnelColumn(ctx(), fields({ nome: `Coluna ${i}` }))
    expect(mocks.colunas).toHaveLength(MAX_FUNNEL_COLUMNS)
    await expect(createFunnelColumn(ctx(), fields({ nome: 'Uma a mais' }))).rejects.toMatchObject({ status: 409, code: 'COLUMN_LIMIT' })
    expect(mocks.colunas).toHaveLength(MAX_FUNNEL_COLUMNS)
    // A ordem completa no teto ainda cabe no schema da reordenação.
    const { reorderColumnsSchema } = await import('@/features/funnel/board-schemas')
    const board = await getFunnelBoard(company)
    expect(reorderColumnsSchema.safeParse({ ordem: board.ordem }).success).toBe(true)
  })
})

describe('ordem das automações no kanban (F7)', () => {
  it('salvar automação que ficaria antes da origem → 409 AUTOMATION_ORDER (nada é gravado)', async () => {
    await getFunnelBoard(company)
    await expect(updateFunnelAutomations(ctx(), { entrada: 'lead', resposta: 'prospeccao', primeiraCotacao: null })).rejects.toMatchObject({ status: 409, code: 'AUTOMATION_ORDER' })
    await expect(updateFunnelAutomations(ctx(), { entrada: 'lead', resposta: null, primeiraCotacao: 'prospeccao' })).rejects.toMatchObject({ status: 409, code: 'AUTOMATION_ORDER' })
    expect((await getFunnelBoard(company)).automacoes).toEqual({ entrada: 'prospeccao', resposta: 'lead', primeiraCotacao: 'venda_quente' })
  })

  it('reordenar pondo a coluna da primeira cotação antes da resposta → 409 AUTOMATION_ORDER', async () => {
    await getFunnelBoard(company)
    await expect(reorderFunnelColumns(ctx(), ['prospeccao', 'venda_quente', 'lead', 'convertido'])).rejects.toMatchObject({ status: 409, code: 'AUTOMATION_ORDER' })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect((await getFunnelBoard(company)).ordem).toEqual(['prospeccao', 'lead', 'venda_quente', 'convertido'])
  })

  it('reordenar sem tocar na ordem relativa das automações passa', async () => {
    await getFunnelBoard(company)
    const board = await reorderFunnelColumns(ctx(), ['prospeccao', 'lead', 'convertido', 'venda_quente'])
    expect(board.ordem).toEqual(['prospeccao', 'lead', 'convertido', 'venda_quente'])
  })
})

describe('cache do quadro validado pela versão (F8/F9)', () => {
  it('leituras seguidas da mesma empresa relêem só a versão; a mutação devolve o quadro relido', async () => {
    await getFunnelBoard(company)
    const reads = mocks.columnReads
    await getFunnelBoard(company)
    await getFunnelBoard(company)
    expect(mocks.columnReads).toBe(reads)
    await updateFunnelColumn(ctx(), 'lead', { nome: 'Interessado' })
    expect((await getFunnelBoard(company)).colunas.find((column) => column.key === 'lead')?.nome).toBe('Interessado')
  })

  it('outra instância com cache quente enxerga a mutação na hora: GET e validação de etapa (sem limpar o cache dela)', async () => {
    // Instância B: uma segunda cópia do módulo, com o próprio Map de cache (como outro processo na Vercel).
    vi.resetModules()
    const instanceB = await import('@/features/funnel/services/funnel-board-service')
    expect(instanceB.getFunnelBoard).not.toBe(getFunnelBoard)

    // A cria a coluna; B aquece o cache já com ela.
    const created = await createFunnelColumn(ctx(), fields())
    const key = created.colunas.find((column) => column.nome === 'Negociação')!.key
    expect(instanceB.assertStage(await instanceB.getFunnelBoard(company), key).key).toBe(key)
    await instanceB.getFunnelBoard(company)

    // A renomeia e exclui; B (sem clearFunnelBoardCache) devolve o quadro novo e recusa a coluna excluída.
    await updateFunnelColumn(ctx(), 'lead', { nome: 'Interessado' })
    expect((await instanceB.getFunnelBoard(company)).colunas.find((column) => column.key === 'lead')?.nome).toBe('Interessado')
    await deleteFunnelColumn(ctx(), key)
    const boardB = await instanceB.getFunnelBoard(company)
    expect(boardB.ordem).not.toContain(key)
    expect(() => instanceB.assertStage(boardB, key)).toThrowError(expect.objectContaining({ status: 400, code: 'COLUMN_NOT_FOUND' }))

    // Sem nova mutação, B volta a servir do cache (só a versão é consultada).
    const reads = mocks.columnReads
    await instanceB.getFunnelBoard(company)
    expect(mocks.columnReads).toBe(reads)
  })

  it('em toda mutação, a versão já subiu quando o evento é publicado (o GET que ele dispara vê o quadro novo)', async () => {
    await getFunnelBoard(company)
    const seen: number[] = []
    mocks.publish.mockImplementation(async () => void seen.push(Number(mocks.layout!.versao ?? 0)))
    const created = await createFunnelColumn(ctx(), fields())
    const key = created.colunas.find((column) => column.nome === 'Negociação')!.key
    await updateFunnelColumn(ctx(), key, { nome: 'Em negociação' })
    await reorderFunnelColumns(ctx(), ['prospeccao', 'lead', 'venda_quente', key, 'convertido'])
    await updateFunnelAutomations(ctx(), { entrada: 'prospeccao', resposta: 'lead', primeiraCotacao: key })
    await updateFunnelAutomations(ctx(), { entrada: 'prospeccao', resposta: 'lead', primeiraCotacao: 'venda_quente' })
    await deleteFunnelColumn(ctx(), key)
    await restoreFunnelBoard(ctx())
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7])
    mocks.publish.mockReset()
  })

  it('a corrida da exclusão (coluna recriada) também sobe a versão', async () => {
    await getFunnelBoard(company)
    const created = await createFunnelColumn(ctx(), fields())
    const key = created.colunas.find((column) => column.nome === 'Negociação')!.key
    const versao = Number(mocks.layout!.versao)
    // O lead aparece entre a contagem e a exclusão: a 1ª contagem vê 0, a 2ª vê 1.
    const { Lead } = await import('@/lib/db/models/Lead')
    const count = vi.spyOn(Lead, 'countDocuments').mockResolvedValueOnce(0 as never).mockResolvedValueOnce(1 as never)
    await expect(deleteFunnelColumn(ctx(), key)).rejects.toMatchObject({ code: 'COLUMN_NOT_EMPTY' })
    count.mockRestore()
    expect(Number(mocks.layout!.versao)).toBeGreaterThan(versao)
  })
})

describe('seed do quadro', () => {
  it('semeia as 6 colunas de fábrica e o layout na PRIMEIRA leitura e não duplica depois', async () => {
    const first = await getFunnelBoard(company)
    expect(first.colunas.map((column) => column.key)).toEqual(['prospeccao', 'lead', 'venda_quente', 'convertido', 'perdido', 'opt_out'])
    expect(first.ordem).toEqual(['prospeccao', 'lead', 'venda_quente', 'convertido'])
    expect(first.automacoes).toEqual({ entrada: 'prospeccao', resposta: 'lead', primeiraCotacao: 'venda_quente' })
    await getFunnelBoard(company)
    expect(mocks.colunas).toHaveLength(6)
  })

  it('duas leituras ao mesmo tempo não duplicam (o índice único segura a corrida)', async () => {
    const [a, b] = await Promise.all([ensureFunnelBoard(company), ensureFunnelBoard(company)])
    void a
    void b
    expect(mocks.colunas).toHaveLength(6)
    await getFunnelBoard(company)
    expect(mocks.colunas).toHaveLength(6)
  })
})

describe('criar coluna', () => {
  it('cria logo depois de afterKey, no fim do kanban, com auditoria e evento', async () => {
    await getFunnelBoard(company)
    const board = await createFunnelColumn(ctx(), { ...fields({ nome: 'Negociação' }), afterKey: 'lead' })
    const nova = board.colunas.find((column) => column.nome === 'Negociação')!
    expect(nova.tipo).toBe('andamento')
    expect(board.ordem).toEqual(['prospeccao', 'lead', nova.key, 'venda_quente', 'convertido'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ColunaFunil', entidadeId: nova.key, acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'funnel-columns-updated', payload: {} }))
  })

  it('sem afterKey entra no fim', async () => {
    await getFunnelBoard(company)
    const board = await createFunnelColumn(ctx(), fields())
    expect(board.ordem.at(-1)).toBe(board.colunas.find((column) => column.nome === 'Negociação')!.key)
  })
})

describe('editar coluna', () => {
  it('renomear NÃO altera nenhum lead, evento ou cotação: a chave continua a mesma', async () => {
    await getFunnelBoard(company)
    mocks.leads = [{ _id: 'l1', etapa: 'lead' }, { _id: 'l2', etapa: 'venda_quente' }]
    const antes = JSON.stringify(mocks.leads)
    const board = await updateFunnelColumn(ctx(), 'lead', { nome: 'Cliente interessado' })
    expect(board.colunas.find((column) => column.key === 'lead')?.nome).toBe('Cliente interessado')
    expect(JSON.stringify(mocks.leads)).toBe(antes)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ColunaFunil', entidadeId: 'lead', acao: 'ATUALIZAR', antes: expect.objectContaining({ nome: 'Lead' }), depois: expect.objectContaining({ nome: 'Cliente interessado' }) }))
  })

  it('coluna inexistente → 404; nada para mudar não audita', async () => {
    await getFunnelBoard(company)
    await expect(updateFunnelColumn(ctx(), 'sumiu', { nome: 'X' })).rejects.toMatchObject({ status: 404, code: 'COLUMN_NOT_FOUND' })
    await updateFunnelColumn(ctx(), 'lead', { nome: 'Lead' })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('nas colunas de desfecho as regras são ignoradas', async () => {
    await getFunnelBoard(company)
    const board = await updateFunnelColumn(ctx(), 'convertido', { nome: 'Ganho', permiteCriacao: true })
    const sale = board.colunas.find((column) => column.key === 'convertido')!
    expect(sale.nome).toBe('Ganho')
    expect(sale.permiteCriacao).toBe(false)
  })
})

describe('excluir coluna', () => {
  it('coluna vazia e fora de uso é excluída (sai da ordem também)', async () => {
    await getFunnelBoard(company)
    const criada = await createFunnelColumn(ctx(), fields())
    const key = criada.colunas.find((column) => column.nome === 'Negociação')!.key
    const board = await deleteFunnelColumn(ctx(), key)
    expect(board.colunas.some((column) => column.key === key)).toBe(false)
    expect(board.ordem).not.toContain(key)
  })

  it('com leads → 409 COLUMN_NOT_EMPTY com a contagem', async () => {
    await getFunnelBoard(company)
    const criada = await createFunnelColumn(ctx(), fields())
    const key = criada.colunas.find((column) => column.nome === 'Negociação')!.key
    mocks.leads = [{ etapa: key }, { etapa: key }]
    await expect(deleteFunnelColumn(ctx(), key)).rejects.toMatchObject({ status: 409, code: 'COLUMN_NOT_EMPTY', details: { leads: 2 } })
    expect(mocks.colunas.some((column) => column.key === key)).toBe(true)
  })

  it('usada por automação → 409 COLUMN_AUTOMATION_IN_USE ("troque a coluna da automação antes")', async () => {
    await getFunnelBoard(company)
    const criada = await createFunnelColumn(ctx(), fields())
    const key = criada.colunas.find((column) => column.nome === 'Negociação')!.key
    await updateFunnelAutomations(ctx(), { entrada: 'prospeccao', resposta: key, primeiraCotacao: null })
    await expect(deleteFunnelColumn(ctx(), key)).rejects.toMatchObject({ status: 409, code: 'COLUMN_AUTOMATION_IN_USE', details: { automacoes: ['resposta'] } })
  })

  it('Convertido, Perdido e Opt-out não podem ser excluídos e a regra continua valendo', async () => {
    await getFunnelBoard(company)
    for (const key of ['convertido', 'perdido', 'opt_out']) {
      await expect(deleteFunnelColumn(ctx(), key)).rejects.toMatchObject({ status: 409, code: 'COLUMN_AUTOMATION_IN_USE' })
    }
    const board = await getFunnelBoard(company)
    expect(board.colunas.find((column) => column.key === 'convertido')?.tipo).toBe('venda')
    expect(board.colunas.find((column) => column.key === 'perdido')?.tipo).toBe('perdido')
    expect(board.colunas.find((column) => column.key === 'opt_out')?.tipo).toBe('opt_out')
  })
})

describe('reordenar', () => {
  it('conjunto diferente → 409 COLUMNS_CHANGED (e nada é gravado)', async () => {
    await getFunnelBoard(company)
    await expect(reorderFunnelColumns(ctx(), ['lead', 'prospeccao', 'venda_quente'])).rejects.toMatchObject({ status: 409, code: 'COLUMNS_CHANGED' })
  })

  it('mesma ordem não audita; ordem nova grava e audita MOVER no quadro', async () => {
    await getFunnelBoard(company)
    const ordem = ['prospeccao', 'lead', 'convertido', 'venda_quente']
    await reorderFunnelColumns(ctx(), ['prospeccao', 'lead', 'venda_quente', 'convertido'])
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    const board = await reorderFunnelColumns(ctx(), ordem)
    expect(board.ordem).toEqual(ordem)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidadeId: 'board', acao: 'MOVER', antes: { ordem: ['prospeccao', 'lead', 'venda_quente', 'convertido'] }, depois: { ordem } }))
  })
})

describe('automações', () => {
  it('chave inexistente → 400 COLUMN_NOT_FOUND; desfecho → 400 INVALID_AUTOMATION', async () => {
    await getFunnelBoard(company)
    await expect(updateFunnelAutomations(ctx(), { entrada: 'sumiu', resposta: null, primeiraCotacao: null })).rejects.toMatchObject({ status: 400, code: 'COLUMN_NOT_FOUND' })
    await expect(updateFunnelAutomations(ctx(), { entrada: 'convertido', resposta: null, primeiraCotacao: null })).rejects.toMatchObject({ status: 400, code: 'INVALID_AUTOMATION' })
  })

  it('salva e audita com o antes e o depois (nomes resolvidos)', async () => {
    await getFunnelBoard(company)
    const board = await updateFunnelAutomations(ctx(), { entrada: 'lead', resposta: null, primeiraCotacao: 'venda_quente' })
    expect(board.automacoes).toEqual({ entrada: 'lead', resposta: null, primeiraCotacao: 'venda_quente' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'AutomacoesFunil', acao: 'ATUALIZAR', depois: expect.objectContaining({ entrada: { key: 'lead', nome: 'Lead' }, resposta: null }) }))
  })
})

describe('restaurar padrão', () => {
  it('devolve nome/regra/ordem de fábrica, recria as que faltam e mantém a coluna criada no fim', async () => {
    await getFunnelBoard(company)
    const custom = await createFunnelColumn(ctx(), fields({ nome: 'Pós-venda', cor: '#16A34A', icone: 'star' }))
    const customKey = custom.colunas.find((column) => column.nome === 'Pós-venda')!.key
    await updateFunnelColumn(ctx(), customKey, { nome: 'Pós-venda VIP' })
    await updateFunnelColumn(ctx(), 'lead', { nome: 'Outro nome', exigeJustificativa: true })
    await updateFunnelAutomations(ctx(), { entrada: 'lead', resposta: null, primeiraCotacao: null })

    const board = await restoreFunnelBoard(ctx())
    expect(board.colunas.find((column) => column.key === 'lead')?.nome).toBe('Lead')
    expect(board.colunas.find((column) => column.key === 'lead')?.exigeJustificativa).toBe(false)
    expect(board.automacoes).toEqual({ entrada: 'prospeccao', resposta: 'lead', primeiraCotacao: 'venda_quente' })
    expect(board.colunas.find((column) => column.key === customKey)?.nome).toBe('Pós-venda VIP')
    expect(board.ordem).toEqual(['prospeccao', 'lead', 'venda_quente', 'convertido', customKey])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'AutomacoesFunil', acao: 'RESTAURAR' }))
  })
})

describe('validação de etapa usada pelo funil', () => {
  it('assertStage: chave inexistente → 400 COLUMN_NOT_FOUND', async () => {
    const board = await getFunnelBoard(company)
    expect(assertStage(board, 'lead').nome).toBe('Lead')
    expect(() => assertStage(board, 'sumiu')).toThrowError(expect.objectContaining({ status: 400, code: 'COLUMN_NOT_FOUND' }))
  })

  it('assertCreatableStage: só coluna de andamento que permite criação', async () => {
    const board = await getFunnelBoard(company)
    expect(assertCreatableStage(board, 'prospeccao').key).toBe('prospeccao')
    expect(() => assertCreatableStage(board, 'convertido')).toThrowError(expect.objectContaining({ status: 400, code: 'COLUMN_NOT_CREATABLE' }))
    const after = await createFunnelColumn(ctx(), fields())
    const key = after.colunas.find((column) => column.nome === 'Negociação')!.key
    expect(() => assertCreatableStage(after, key)).toThrowError(expect.objectContaining({ code: 'COLUMN_NOT_CREATABLE' }))
  })

  it('os limites de nome e descrição das colunas são os publicados', () => {
    expect(COLUMN_NAME_MAX).toBe(40)
    expect(COLUMN_DESCRIPTION_MAX).toBe(400)
  })
})
