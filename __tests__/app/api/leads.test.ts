import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  lead: { findOne: vi.fn(), find: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), bulkWrite: vi.fn() },
  leadEventCreate: vi.fn(),
  quoteUpdateMany: vi.fn(),
  quoteExists: vi.fn(),
  quoteFind: vi.fn(),
  quoteCount: vi.fn(),
  quoteAccept: vi.fn(),
  proposalFindOne: vi.fn(),
  proposalFind: vi.fn(),
  proposalUpdateMany: vi.fn(),
  proposalUpdateOne: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  isMember: vi.fn(),
  garimpeiroSettings: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: vi.fn(async () => undefined) }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }), logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }))
// Compras pela conversão rodam depois da resposta: sem o dublê, iam ao banco real e falhavam fora do teste.
vi.mock('@/features/classificador/services/purchase-store-service', () => ({ recordConversionPurchases: vi.fn(async () => undefined), removeConversionPurchases: vi.fn(async () => undefined) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: mocks.isMember, memberNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/funnel/services/lead-query', () => ({ getLeadCard: vi.fn(async (_ctx: unknown, id: string) => ({ id })) }))
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: { create: mocks.leadEventCreate } }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({ loadGarimpeiroSettings: mocks.garimpeiroSettings }))
vi.mock('@/lib/db/models/Quote', () => ({
  Quote: {
    updateMany: mocks.quoteUpdateMany,
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.quoteAccept(...a)),
    exists: mocks.quoteExists,
    find: (...a: unknown[]) => chain(mocks.quoteFind(...a)),
    countDocuments: mocks.quoteCount,
  },
}))
vi.mock('@/lib/db/models/Proposal', () => ({
  Proposal: { findOne: (...a: unknown[]) => chain(mocks.proposalFindOne(...a)), find: (...a: unknown[]) => chain(mocks.proposalFind(...a)), updateMany: mocks.proposalUpdateMany, updateOne: mocks.proposalUpdateOne },
}))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    findOne: (...a: unknown[]) => chain(mocks.lead.findOne(...a)),
    find: (...a: unknown[]) => chain(mocks.lead.find(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.lead.findOneAndUpdate(...a)),
    updateOne: mocks.lead.updateOne,
    bulkWrite: mocks.lead.bulkWrite,
  },
}))

import { PATCH as moveRoute } from '@/app/api/[slug]/leads/[id]/move/route'
import * as leadsRoute from '@/app/api/[slug]/leads/route'
import { assignBulk, moveLead, roundRobin, roundRobinPreview } from '@/features/funnel/services/lead-service'
import { leadScopeFilter } from '@/features/funnel/services/lead-access'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const LEAD_ID = '0000000000000000000000a1'
const lead = (over: Record<string, unknown> = {}) => ({
  _id: LEAD_ID, companyId: IDS.companyA, clientId: 'c1', filialId: IDS.branch1, etapa: 'lead', ordem: 0, responsavelId: null, interesse: 1, ...over,
})
const patch = (body: unknown) => new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify(body) })
const params = { params: Promise.resolve({ slug: 'acme', id: LEAD_ID }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.lead.findOne.mockReturnValue(lead())
  mocks.lead.find.mockReturnValue([])
  mocks.lead.updateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.lead.findOneAndUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => lead(update.$set))
  mocks.isMember.mockResolvedValue(true)
  mocks.quoteExists.mockResolvedValue({ _id: 'q1' })
  mocks.quoteFind.mockReturnValue([{ _id: 'q1', total: 100 }])
  mocks.quoteCount.mockResolvedValue(0)
  mocks.quoteAccept.mockReturnValue({ _id: 'q1', total: 100 })
  mocks.proposalUpdateMany.mockResolvedValue({ modifiedCount: 0 })
  mocks.proposalFind.mockReturnValue([])
})

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.tsx?$/.test(name) ? [path] : []
  })
}

describe('criação de lead', () => {
  it('só o lead-creation-service cria lead (entrada de mensagem, manual e importação passam por ele)', () => {
    const allowed = ['models/Lead.ts', 'funnel/services/lead-creation-service.ts']
    const offenders = sourceFiles('src').filter(
      (file) => !allowed.some((suffix) => file.replaceAll('\\', '/').endsWith(suffix)) && /new Lead\(|Lead\.create\(|Lead\.insertMany\(|Lead\.bulkWrite\(\[\s*\{\s*insertOne/.test(readFileSync(file, 'utf8')),
    )
    expect(offenders).toEqual([])
    expect('POST' in leadsRoute).toBe(true)
  })

  it('nenhuma escrita em massa de lead escapa do modelo (o emAndamento depende dos ganchos)', () => {
    // bulkWrite e a coleção nativa NÃO passam pelos ganchos do modelo: gravar `etapa` por eles deixaria
    // emAndamento desatualizado e furaria o índice de lead ativo (ZC-29). bulkWrite só por `ordem` passa.
    const offenders = sourceFiles('src')
      .filter((file) => !file.replaceAll('\\', '/').endsWith('models/Lead.ts'))
      .filter((file) => {
        const source = readFileSync(file, 'utf8')
        return /Lead\.bulkWrite\([\s\S]{0,300}?etapa/.test(source) || /Lead\.collection\.(?:updateOne|updateMany|bulkWrite|findOneAndUpdate|replaceOne)\(/.test(source)
      })
    expect(offenders).toEqual([])
  })
})

describe('PATCH /api/{slug}/leads/{id}/move', () => {
  it('valida a transição, grava LeadEvent + AuditLog e publica lead-moved', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await moveRoute(patch({ etapa: 'venda_quente', caminho: 'arrastar' }), params)
    expect(res.status).toBe(200)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa', de: 'lead', para: 'venda_quente', caminho: 'arrastar', companyId: IDS.companyA }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'MOVER', entidade: 'Lead', companyId: IDS.companyA }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'lead-moved', filialId: IDS.branch1 }))
  })

  it('lead garimpado na coluna de "Mover" da desqualificação pela rota comum → 422 pedindo o motivo (ZC-50)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.garimpeiroSettings.mockResolvedValue({ desqualificacao: { acao: 'mover', coluna: 'venda_quente' } })
    mocks.lead.findOne.mockReturnValue(lead({ garimpagem: { runId: 'r1', em: new Date(), desqualificacao: null } }))
    const res = await moveRoute(patch({ etapa: 'venda_quente', caminho: 'arrastar' }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('DISQUALIFY_REASON_REQUIRED')
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('lead não garimpado continua movendo para essa coluna normalmente', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.garimpeiroSettings.mockResolvedValue({ desqualificacao: { acao: 'mover', coluna: 'venda_quente' } })
    const res = await moveRoute(patch({ etapa: 'venda_quente', caminho: 'arrastar' }), params)
    expect(res.status).toBe(200)
    expect(mocks.garimpeiroSettings).not.toHaveBeenCalled()
  })

  it('transição inválida → 422 com mensagem pt-BR, sem gravar', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await moveRoute(patch({ etapa: 'perdido', caminho: 'arrastar' }), params)
    expect(res.status).toBe(422)
    expect((await res.json()).error).toContain('Marcar como perdido')
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('reabrir exige funnel.reopen (Vendedor não tem) → 403', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'perdido', motivoPerda: 'Preço' }))
    await expect(moveLead(companyCtx(['vendedor']), LEAD_ID, { etapa: 'lead', caminho: 'card' })).rejects.toMatchObject({ status: 403 })
  })

  it('converter com uma só cotação aberta: ela é a aceita, sem pedir escolha (CA-012)', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente' }))
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card' })
    expect(mocks.quoteAccept).toHaveBeenCalledWith(expect.objectContaining({ _id: 'q1', status: 'aberta' }), expect.objectContaining({ $set: expect.objectContaining({ status: 'aceita' }) }), expect.anything())
  })

  it('converter com A e B abertas escolhendo B: B aceita, A e as propostas de A canceladas (CA-011, CA-048)', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente' }))
    const A = 'a0000000000000000000000a'
    const B = 'b0000000000000000000000b'
    mocks.quoteFind.mockImplementation((filter: { _id?: { $ne?: string } }) => (filter._id?.$ne ? [{ _id: A, total: 55800 }] : [{ _id: A }, { _id: B }]))
    await expect(moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card' })).rejects.toMatchObject({ status: 409, code: 'QUOTE_CHOICE_REQUIRED' })
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()

    mocks.proposalUpdateMany.mockResolvedValue({ modifiedCount: 1 })
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card', cotacaoAceitaId: B })
    expect(mocks.quoteAccept).toHaveBeenCalledWith(expect.objectContaining({ _id: B }), expect.objectContaining({ $set: expect.objectContaining({ status: 'aceita' }) }), expect.anything())
    expect(mocks.quoteUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ _id: { $in: [A] } }), expect.objectContaining({ $set: expect.objectContaining({ status: 'cancelada', cancelamentoOrigem: 'conversao' }) }))
    expect(mocks.proposalUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ quoteId: { $in: [A] } }), { $set: { canceladaEm: expect.any(Date) } })
  })

  describe('cotação com alternativas: valor convertido só dos itens aceitos (#122)', () => {
    const PNEU_H = 'd0000000000000000000000d'
    const PNEU_T = 'e0000000000000000000000e'
    const alternativas = [{ _id: 'q1', total: 12363.2, itens: [{ _id: PNEU_H, descricao: '265/65 R17 112H', subtotal: 6395.6 }, { _id: PNEU_T, descricao: '265/65 R17 112T', subtotal: 5967.6 }] }]

    beforeEach(() => {
      mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente' }))
      mocks.quoteFind.mockReturnValue(alternativas)
    })

    it('sem marcar os itens → 409 QUOTE_ITEMS_CHOICE_REQUIRED, nada muda', async () => {
      await expect(moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card' })).rejects.toMatchObject({ status: 409, code: 'QUOTE_ITEMS_CHOICE_REQUIRED' })
      expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()
      expect(mocks.quoteAccept).not.toHaveBeenCalled()
    })

    it('só o 112H aceito: total da aceita = R$ 6.395,60, 112T fica "não aceito" e vai para a auditoria', async () => {
      await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card', itensAceitos: [PNEU_H] })
      expect(mocks.quoteAccept).toHaveBeenCalledWith(
        expect.objectContaining({ _id: 'q1', status: 'aberta' }),
        expect.objectContaining({ $set: expect.objectContaining({ status: 'aceita', total: 6395.6, 'itens.$[recusado].aceito': false }) }),
        expect.objectContaining({ arrayFilters: [{ 'recusado._id': { $in: [PNEU_T] } }] }),
      )
      expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cotacao', depois: { status: 'aceita', total: 6395.6, itensNaoAceitos: ['265/65 R17 112T'] } }))
    })

    it('todos os itens aceitos: total intacto, nenhum item marcado', async () => {
      await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card', itensAceitos: [PNEU_H, PNEU_T] })
      const [, update, options] = mocks.quoteAccept.mock.calls[0]!
      expect(update.$set).toEqual({ status: 'aceita', aceitaEm: expect.any(Date) })
      expect(options).not.toHaveProperty('arrayFilters')
    })

    it('item que não é da cotação → 422 QUOTE_ITEM_NOT_FOUND; lista vazia → 400 pela rota', async () => {
      await expect(moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card', itensAceitos: ['f0000000000000000000000f'] })).rejects.toMatchObject({ status: 422, code: 'QUOTE_ITEM_NOT_FOUND' })
      mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
      expect((await moveRoute(patch({ etapa: 'convertido', caminho: 'card', itensAceitos: [] }), params)).status).toBe(400)
      expect(mocks.quoteAccept).not.toHaveBeenCalled()
    })
  })

  it('conversão aprova a proposta vigente da cotação aceita que aguardava o cliente (origem funil, RN-040)', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente' }))
    const PROPOSAL = 'c0000000000000000000000c'
    mocks.proposalFind.mockReturnValue([{ _id: PROPOSAL, numero: '000123', versao: 1 }])
    mocks.proposalUpdateOne.mockResolvedValue({ modifiedCount: 1 })
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'card' })
    expect(mocks.proposalFind).toHaveBeenCalledWith(expect.objectContaining({ quoteId: 'q1', substituidaEm: null, canceladaEm: null }))
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: PROPOSAL }), { $set: { resposta: expect.objectContaining({ situacao: 'aprovada', origem: 'funil' }) } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Proposta', acao: 'RESPONDER' }))
  })

  it('marcar como Perdido reprova as propostas que aguardavam o cliente, com o motivo (CA-062)', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente' }))
    mocks.proposalFind.mockReturnValue([{ _id: 'c0000000000000000000000c', numero: '000123', versao: 1 }])
    mocks.proposalUpdateOne.mockResolvedValue({ modifiedCount: 1 })
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'perdido', caminho: 'card', motivoPerda: 'Preço' })
    const filter = mocks.proposalFind.mock.calls[0]![0]
    expect(filter).not.toHaveProperty('quoteId')
    expect(mocks.proposalUpdateOne).toHaveBeenCalledWith(expect.anything(), { $set: { resposta: expect.objectContaining({ situacao: 'reprovada', motivo: 'Preço', origem: 'funil' }) } })
  })

  it('voltar para Lead com 2 cotações abertas pede confirmação e, confirmado, cancela as duas (CA-014, CA-015)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente', respondeuEm: new Date() }))
    mocks.quoteCount.mockResolvedValue(2)
    const res = await moveRoute(patch({ etapa: 'lead', caminho: 'arrastar' }), params)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'OPEN_QUOTES_WILL_BE_CANCELLED', error: expect.stringContaining('2 cotações abertas serão canceladas') })
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()

    mocks.quoteFind.mockReturnValue([{ _id: 'q1', total: 10 }, { _id: 'q2', total: 20 }])
    expect((await moveRoute(patch({ etapa: 'lead', caminho: 'arrastar', cancelarCotacoes: true }), params)).status).toBe(200)
    expect(mocks.quoteUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ _id: { $in: ['q1', 'q2'] } }), expect.objectContaining({ $set: expect.objectContaining({ status: 'cancelada', cancelamentoOrigem: 'volta_etapa' }) }))
    // Causa no histórico do cliente (issue #123): etapa de destino e quem cancelou.
    const [, update] = mocks.quoteUpdateMany.mock.calls.at(-1) as [unknown, { $set: { canceladaEtapa: string; canceladaPor: { nome: string | null } } }]
    expect(update.$set.canceladaEtapa).toBe('lead')
    expect(update.$set).toHaveProperty('canceladaPor')
  })

  it('arrastar Prospecção → Lead (inclusive lead sem cliente) move e registra o caminho', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'prospeccao', clientId: null, contactId: 'ct1', respondeuEm: new Date() }))
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await moveRoute(patch({ etapa: 'lead', caminho: 'arrastar' }), params)
    expect(res.status).toBe(200)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa', de: 'prospeccao', para: 'lead', caminho: 'arrastar' }))
  })

  it('converter sem cotação aberta → 422 QUOTE_REQUIRED, sem gravar', async () => {
    mocks.quoteExists.mockResolvedValue(null)
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'lead' }))
    mocks.quoteFind.mockReturnValue([])
    await expect(moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'convertido', caminho: 'arrastar' })).rejects.toMatchObject({ status: 422, code: 'QUOTE_REQUIRED' })
    expect(mocks.quoteFind).toHaveBeenCalledWith({ companyId: IDS.companyA, leadId: LEAD_ID, status: 'aberta' })
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('sair de Convertido é reabertura (evento reabertura, exige funnel.reopen)', async () => {
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'convertido' }))
    await expect(moveLead(companyCtx(['vendedor']), LEAD_ID, { etapa: 'venda_quente', caminho: 'arrastar' })).rejects.toMatchObject({ status: 403 })
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'venda_quente', caminho: 'arrastar' })
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'reabertura', de: 'convertido', para: 'venda_quente' }))
  })

  it('fora da automação sem justificativa → 422 JUSTIFICATION_REQUIRED, sem gravar (Vendedor)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.quoteExists.mockResolvedValue(null)
    for (const body of [{ etapa: 'venda_quente', caminho: 'arrastar' }, { etapa: 'prospeccao', caminho: 'card', justificativa: '   ' }]) {
      const res = await moveRoute(patch(body), params)
      expect(res.status).toBe(422)
      expect((await res.json()).error).toContain('justificativa')
    }
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'prospeccao' }))
    expect((await moveRoute(patch({ etapa: 'lead', caminho: 'arrastar' }), params)).status).toBe(422)
    expect(mocks.lead.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('com justificativa: move e registra o texto no histórico e na auditoria', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'venda_quente', respondeuEm: new Date() }))
    const res = await moveRoute(patch({ etapa: 'lead', caminho: 'arrastar', justificativa: '  Cliente pediu para esperar  ' }), params)
    expect(res.status).toBe(200)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa', de: 'venda_quente', para: 'lead', caminho: 'arrastar', justificativa: 'Cliente pediu para esperar', userId: expect.anything() }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'MOVER', depois: expect.objectContaining({ justificativa: 'Cliente pediu para esperar' }) }))
  })

  it('movimento que coincide com a automação segue sem justificativa (Lead com cotação → Venda quente)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await moveRoute(patch({ etapa: 'venda_quente', caminho: 'arrastar' }), params)
    expect(res.status).toBe(200)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ para: 'venda_quente', justificativa: null }))
  })

  it('quem tem funnel.move_unjustified (Gerente) é dispensado; reabertura sem dispensa exige justificativa', async () => {
    mocks.quoteExists.mockResolvedValue(null)
    await moveLead(companyCtx(['gerente']), LEAD_ID, { etapa: 'prospeccao', caminho: 'card' })
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ de: 'lead', para: 'prospeccao', justificativa: null }))
    mocks.lead.findOne.mockReturnValue(lead({ etapa: 'perdido', motivoPerda: 'Preço', respondeuEm: new Date() }))
    const reopener = companyCtx(['vendedor'])
    const ctx = { ...reopener, can: (key: string) => key === 'funnel.reopen' || reopener.can(key as never) }
    await expect(moveLead(ctx as typeof reopener, LEAD_ID, { etapa: 'lead', caminho: 'card' })).rejects.toMatchObject({ status: 422, code: 'JUSTIFICATION_REQUIRED' })
  })

  it('slug inexistente → 404; sem permissão de mover → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await moveRoute(patch({ etapa: 'lead' }), params)).status).toBe(404)
    const viewer = companyCtx(['diretoria'])
    mocks.requireCompany.mockResolvedValueOnce({ ...viewer, can: (key: string) => key !== 'funnel.move' && viewer.can(key as never) })
    expect((await moveRoute(patch({ etapa: 'lead' }), params)).status).toBe(403)
  })
})

describe('escopos', () => {
  it('Vendedor: filial + carteira (responsavelId próprio ou nulo); Gerente: só filial', async () => {
    const vendedor = await leadScopeFilter(companyCtx(['vendedor']))
    expect((vendedor.responsavelId as { $in: unknown[] }).$in.map((v) => (v === null ? null : String(v)))).toEqual([IDS.user, null])
    const gerente = await leadScopeFilter(companyCtx(['gerente']))
    expect(gerente).not.toHaveProperty('responsavelId')
    expect((gerente.filialId as { $in: unknown[] }).$in.map(String)).toEqual([IDS.branch1])
  })
})

describe('atribuição', () => {
  it('lote atribui os leads do escopo e registra caminho "lote"', async () => {
    mocks.lead.find.mockReturnValue([lead(), lead({ _id: '0000000000000000000000a2' })])
    const result = await assignBulk(companyCtx(['gerente']), [LEAD_ID, '0000000000000000000000a2'], IDS.user)
    expect(result.atribuidos).toBe(2)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'responsavel', caminho: 'lote', para: IDS.user }))
  })

  it('responsável sem acesso à empresa → 400', async () => {
    mocks.isMember.mockResolvedValue(false)
    await expect(assignBulk(companyCtx(['gerente']), [LEAD_ID], IDS.user)).rejects.toMatchObject({ status: 400 })
  })

  it('rodízio: prévia conta só leads sem responsável e a execução nunca troca responsável existente', async () => {
    mocks.lead.find.mockReturnValue([lead(), lead({ _id: '0000000000000000000000a2' }), lead({ _id: '0000000000000000000000a3' })])
    expect(await roundRobinPreview(companyCtx(['gerente']))).toEqual({ total: 3 })
    expect(mocks.lead.find.mock.calls[0]![0]).toMatchObject({ responsavelId: null })

    mocks.lead.updateOne.mockResolvedValueOnce({ modifiedCount: 1 }).mockResolvedValueOnce({ modifiedCount: 0 }).mockResolvedValueOnce({ modifiedCount: 1 })
    const result = await roundRobin(companyCtx(['gerente']), ['aaaaaaaaaaaaaaaaaaaaaaa1', 'aaaaaaaaaaaaaaaaaaaaaaa2'])
    expect(result.atribuidos).toBe(2)
    for (const [filter] of mocks.lead.updateOne.mock.calls) expect(filter).toMatchObject({ responsavelId: null })
  })
})
