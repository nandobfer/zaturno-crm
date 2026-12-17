import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  find: vi.fn(),
  findOne: vi.fn(),
  exists: vi.fn(),
  count: vi.fn(),
  updateOne: vi.fn(),
  bulkWrite: vi.fn(),
  save: vi.fn(),
  saved: null as Record<string, unknown> | null,
  source: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  dsUpdate: vi.fn(),
  dsFind: vi.fn(),
  branches: vi.fn(),
  warn: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn(), warn: mocks.warn }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (c: string, b: string) => `private-company-${c}-branch-${b}` }))
vi.mock('@/lib/db/models/Branch', () => ({
  Branch: { find: () => ({ select: () => ({ lean: () => mocks.branches() }) }) },
}))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: mocks.source }))
// Conector fictício com colunas e painéis: nenhum conector atual tem, mas o mecanismo genérico continua.
vi.mock('@/features/data-sources/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/data-sources/constants')>()
  const colunasCampos = [
    { coluna: 'categoria', rotulo: 'Categoria do cliente', tipo: 'lista', descricao: 'Categoria no ERP', permissao: null, padrao: {} },
    { coluna: 'limite_credito', rotulo: 'Limite de crédito', tipo: 'moeda', descricao: 'Limite liberado no ERP', permissao: 'clients.credit.view', padrao: {} },
    { coluna: 'notas_12m', rotulo: 'Notas em 12 meses', tipo: 'numero', casasDecimais: 'inteiro', descricao: 'Notas no ERP', permissao: null, padrao: {} },
    { coluna: 'frequencia_12m', rotulo: 'Frequência de compra', tipo: 'numero', descricao: 'Frequência no ERP', permissao: null, padrao: {} },
    { coluna: 'veiculos', rotulo: 'Veículos na frota', tipo: 'numero', casasDecimais: 'inteiro', descricao: 'Frota no ERP', permissao: null, padrao: {} },
  ]
  return { ...actual, CONNECTORS: { ...actual.CONNECTORS, erp: { id: 'erp', nome: 'ERP', entidades: ['clientes'], capacidades: ['compras', 'credito', 'frota'], colunasCampos } } }
})
vi.mock('@/lib/db/models/DataSource', () => ({ DataSource: { updateOne: mocks.dsUpdate, find: (...args: unknown[]) => chain(mocks.dsFind(...args)) } }))
vi.mock('@/lib/db/models/CustomField', () => {
  function CustomField(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'f0000000000000000000000f', arquivadoEm: null })
    mocks.saved = this
  }
  CustomField.prototype.set = vi.fn()
  CustomField.prototype.save = function () {
    return mocks.save(this)
  }
  Object.assign(CustomField, {
    find: (...args: unknown[]) => chain(mocks.find(...args)),
    findOne: (...args: unknown[]) => chain(mocks.findOne(...args)),
    exists: mocks.exists,
    countDocuments: mocks.count,
    updateOne: mocks.updateOne,
    bulkWrite: mocks.bulkWrite,
  })
  return { CustomField }
})

import { GET as settingsRoute, POST as createRoute } from '@/app/api/[slug]/settings/custom-fields/route'
import { PATCH as patchRoute } from '@/app/api/[slug]/settings/custom-fields/[id]/route'
import { GET as activeRoute } from '@/app/api/[slug]/clients/custom-fields/route'
import { createCustomField, getCustomFieldSettings, reorderCustomFields, updateClientPanels, updateCustomField } from '@/features/custom-fields/services/custom-field-service'
import { PUT as panelsRoute } from '@/app/api/[slug]/settings/client-panels/route'
import { customFieldInputSchema, customFieldUpdateSchema } from '@/features/custom-fields/schemas'
import { DEFAULT_USES } from '@/features/custom-fields/constants'
import { GET as productSettingsRoute, POST as productCreateRoute } from '@/app/api/[slug]/settings/products/custom-fields/route'
import { PATCH as productPatchRoute } from '@/app/api/[slug]/settings/products/custom-fields/[id]/route'
import { PUT as clientReorderRoute } from '@/app/api/[slug]/settings/custom-fields/reorder/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const ID = 'f0000000000000000000000f'
const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })
const STORED = { _id: ID, companyId: IDS.companyA, entidade: 'clientes', chave: 'categoria', rotulo: 'Categoria', descricao: '', tipo: 'lista', opcoes: ['Agro', 'Transportadora'], preenchidoPor: 'usuarios', obrigatorio: false, grupo: '', ordem: 1, usos: {}, arquivadoEm: null }

beforeEach(() => {
  mocks.branches.mockResolvedValue([{ _id: 'f1' }, { _id: 'f2' }])
  vi.clearAllMocks()
  mocks.find.mockReturnValue([])
  mocks.findOne.mockReturnValue(null)
  mocks.exists.mockResolvedValue(null)
  mocks.count.mockResolvedValue(0)
  mocks.save.mockResolvedValue(undefined)
  mocks.source.mockResolvedValue(null)
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
})

describe('rotas dos campos personalizados', () => {
  it('slug inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await settingsRoute(new NextRequest('http://x/api/nao-existe/settings/custom-fields'), params('nao-existe'))).status).toBe(404)
    expect((await activeRoute(new NextRequest('http://x/api/nao-existe/clients/custom-fields'), params('nao-existe'))).status).toBe(404)
  })

  it('criar exige settings.clientprofile.manage (403); a lista ativa só exige clients.view', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await createRoute(new NextRequest('http://x/api/acme/settings/custom-fields', { method: 'POST', body: JSON.stringify({ rotulo: 'Categoria', tipo: 'texto' }) }), params())
    expect(res.status).toBe(403)
    expect(mocks.save).not.toHaveBeenCalled()
    expect((await settingsRoute(new NextRequest('http://x/api/acme/settings/custom-fields'), params())).status).toBe(403)
    expect((await activeRoute(new NextRequest('http://x/api/acme/clients/custom-fields'), params())).status).toBe(200)
    expect(mocks.find).toHaveBeenCalledWith({ companyId: IDS.companyA, entidade: 'clientes', arquivadoEm: null })
  })

  it('campo de outra empresa → 404', async () => {
    const res = await patchRoute(new NextRequest(`http://x/api/acme/settings/custom-fields/${ID}`, { method: 'PATCH', body: JSON.stringify({ rotulo: 'Outro' }) }), { params: Promise.resolve({ slug: 'acme', id: ID }) })
    expect(res.status).toBe(404)
    // A Ficha do cliente só alcança campos de cliente e contato (campo de produto = 404 por aqui).
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: ID, companyId: IDS.companyA, entidade: { $in: ['clientes', 'contatos'] } })
  })
})

describe('criação', () => {
  it('gera a chave do rótulo, entra no fim da ordem, audita e avisa em tempo real', async () => {
    mocks.findOne.mockReturnValue({ ordem: 4 })
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Veículos na frota', tipo: 'numero' }))
    expect(field).toMatchObject({ chave: 'veiculos_na_frota', tipo: 'numero', preenchidoPor: 'usuarios' })
    expect(mocks.saved).toMatchObject({ ordem: 5, chave: 'veiculos_na_frota' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'CampoPersonalizado', acao: 'CRIAR', companyId: IDS.companyA }))
    // Também nos canais das filiais: quem só vê a própria filial assina só o canal dela (ZC-87).
    expect(mocks.publish).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'custom-fields-updated', companyId: IDS.companyA, extraChannels: [`private-company-${IDS.companyA}-branch-f1`, `private-company-${IDS.companyA}-branch-f2`] }),
    )
  })

  it('falha só na consulta de filiais: o campo criado volta normalmente, o aviso sai no canal geral e a falha fica no log', async () => {
    mocks.findOne.mockReturnValue({ ordem: 4 })
    mocks.branches.mockRejectedValue(new Error('timeout'))
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Ramo', tipo: 'texto' }))
    expect(field).toMatchObject({ chave: 'ramo' })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'custom-fields-updated', companyId: IDS.companyA, extraChannels: [] }))
    expect(mocks.warn).toHaveBeenCalled()
  })

  it('chave gerada do rótulo já usada: ganha _2 (chave digitada nunca muda)', async () => {
    mocks.exists.mockResolvedValueOnce({ _id: 'x' }).mockResolvedValue(null)
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Categoria do cliente', tipo: 'texto' }))
    expect(field.chave).toBe('categoria_do_cliente_2')
  })

  it('recusa: 50 ativos (409), chave já usada — mesmo arquivada (409), "da fonte" sem fonte dos clientes (422)', async () => {
    const ctx = companyCtx(['admin'])
    mocks.count.mockResolvedValue(50)
    await expect(createCustomField(ctx, customFieldInputSchema.parse({ rotulo: 'Ramo', tipo: 'texto' }))).rejects.toMatchObject({ status: 409, code: 'CUSTOM_FIELD_LIMIT' })
    mocks.count.mockResolvedValue(3)
    mocks.exists.mockResolvedValue({ _id: 'x' })
    await expect(createCustomField(ctx, customFieldInputSchema.parse({ rotulo: 'Categoria', tipo: 'texto' }))).rejects.toMatchObject({ status: 409, code: 'CUSTOM_FIELD_KEY_TAKEN' })
    mocks.exists.mockResolvedValue(null)
    await expect(createCustomField(ctx, customFieldInputSchema.parse({ rotulo: 'Categoria', tipo: 'texto', preenchidoPor: 'fonte' }))).rejects.toMatchObject({ status: 422, code: 'SOURCE_REQUIRED' })
    expect(mocks.save).not.toHaveBeenCalled()
  })
})

describe('campo ligado a uma coluna da fonte', () => {
  it('a coluna precisa existir no conector da fonte dona, ter o mesmo tipo e não alimentar outro campo', async () => {
    const ctx = companyCtx(['admin'])
    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'erp', nome: 'ERP' })
    const input = (extra: Record<string, unknown>) => customFieldInputSchema.parse({ rotulo: 'Categoria do cliente', tipo: 'lista', preenchidoPor: 'fonte', ...extra })
    await expect(createCustomField(ctx, input({ colunaFonte: 'segmento' }))).rejects.toMatchObject({ status: 422, code: 'SOURCE_COLUMN_UNKNOWN' })
    await expect(createCustomField(ctx, input({ colunaFonte: 'veiculos' }))).rejects.toMatchObject({ status: 422, code: 'SOURCE_COLUMN_TYPE' })
    mocks.exists.mockResolvedValueOnce({ _id: 'outro' })
    await expect(createCustomField(ctx, input({ colunaFonte: 'categoria' }))).rejects.toMatchObject({ status: 409, code: 'SOURCE_COLUMN_TAKEN' })
    expect(mocks.save).not.toHaveBeenCalled()

    // Lista da fonte começa sem opções: elas chegam pela sincronização.
    const field = await createCustomField(ctx, input({ colunaFonte: 'categoria' }))
    expect(field).toMatchObject({ preenchidoPor: 'fonte', colunaFonte: 'categoria', opcoes: [] })
  })

  it('coluna com permissão própria (crédito) passa a permissão ao campo', async () => {
    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'erp', nome: 'ERP' })
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Limite de crédito', tipo: 'moeda', preenchidoPor: 'fonte', colunaFonte: 'limite_credito' }))
    expect(field.permissao).toBe('clients.credit.view')
    expect(mocks.saved).toMatchObject({ permissao: 'clients.credit.view' })
  })

  it('campo das pessoas nunca guarda coluna', () => {
    expect(customFieldInputSchema.parse({ rotulo: 'Potencial', tipo: 'texto', colunaFonte: 'categoria' }).colunaFonte).toBeNull()
  })
})

describe('casas decimais do campo Número', () => {
  const NUMERO = { ...STORED, chave: 'peso', rotulo: 'Peso', tipo: 'numero', opcoes: [] }

  it('campo novo nasce inteiro; ligado à coluna da fonte, a coluna manda (notas inteiro, frequência decimal)', async () => {
    const ctx = companyCtx(['admin'])
    expect((await createCustomField(ctx, customFieldInputSchema.parse({ rotulo: 'Peças', tipo: 'numero' }))).casasDecimais).toBe('inteiro')
    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'erp', nome: 'ERP' })
    const fonte = (coluna: string) => customFieldInputSchema.parse({ rotulo: coluna, tipo: 'numero', preenchidoPor: 'fonte', colunaFonte: coluna, casasDecimais: 'decimal' })
    expect((await createCustomField(ctx, fonte('notas_12m'))).casasDecimais).toBe('inteiro')
    expect(mocks.saved).toMatchObject({ casasDecimais: 'inteiro' })
    expect((await createCustomField(ctx, fonte('frequencia_12m'))).casasDecimais).toBe('decimal')
  })

  it('campo Número antigo sem a opção é lido como decimal; outros tipos não têm casas decimais', async () => {
    mocks.find.mockReturnValue([NUMERO, STORED])
    mocks.dsFind.mockReturnValue([])
    const { campos } = await getCustomFieldSettings(companyCtx(['admin']))
    expect(campos.map((campo) => campo.casasDecimais)).toEqual(['decimal', null])
  })

  it('editar troca as casas decimais (auditado) só em campo Número', async () => {
    mocks.findOne.mockReturnValueOnce(NUMERO).mockReturnValueOnce({ ...NUMERO, casasDecimais: 'inteiro' })
    await updateCustomField(companyCtx(['admin']), ID, { casasDecimais: 'inteiro' })
    expect((mocks.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }).$set.casasDecimais).toBe('inteiro')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { casasDecimais: 'decimal' }, depois: { casasDecimais: 'inteiro' } }))

    mocks.updateOne.mockClear()
    mocks.findOne.mockReturnValueOnce(STORED).mockReturnValueOnce(STORED)
    await updateCustomField(companyCtx(['admin']), ID, { casasDecimais: 'inteiro' })
    expect((mocks.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }).$set).not.toHaveProperty('casasDecimais')
  })
})

describe('edição, arquivo e ordem', () => {
  it('opções só crescem: remover uma opção é recusado (422)', async () => {
    mocks.findOne.mockReturnValue(STORED)
    await expect(updateCustomField(companyCtx(['admin']), ID, { opcoes: ['Agro'] })).rejects.toMatchObject({ status: 422, code: 'OPTION_REMOVAL_NOT_ALLOWED' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('arquivar grava arquivadoEm e audita antes/depois; acrescentar opção vale', async () => {
    mocks.findOne.mockReturnValueOnce(STORED).mockReturnValueOnce({ ...STORED, opcoes: ['Agro', 'Transportadora', 'Governo'], arquivadoEm: new Date() })
    const field = await updateCustomField(companyCtx(['admin']), ID, { arquivado: true, opcoes: ['Agro', 'Transportadora', 'Governo'] })
    expect(field.arquivado).toBe(true)
    const update = mocks.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }
    expect(update.$set.arquivadoEm).toBeInstanceOf(Date)
    expect(update.$set.opcoes).toEqual(['Agro', 'Transportadora', 'Governo'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: expect.objectContaining({ arquivado: false }), depois: expect.objectContaining({ arquivado: true }) }))
  })

  it('reordenar exige exatamente os campos ativos (409 se a lista mudou)', async () => {
    const [A, B] = ['a0000000000000000000000a', 'b0000000000000000000000b']
    mocks.find.mockReturnValue([{ _id: A }, { _id: B }])
    await expect(reorderCustomFields(companyCtx(['admin']), 'clientes', [A])).rejects.toMatchObject({ status: 409, code: 'CUSTOM_FIELDS_CHANGED' })
    await reorderCustomFields(companyCtx(['admin']), 'clientes', [B, A])
    expect(mocks.bulkWrite.mock.calls[0]![0]).toHaveLength(2)
  })
})

describe('painéis da ficha (fase 5)', () => {
  const ERP = { id: 'ffffffffffffffffffffff01', conector: 'erp', nome: 'ERP', paineis: [{ painel: 'compras', ativo: true }, { painel: 'credito', ativo: true }, { painel: 'frota', ativo: true }] }
  const put = (body: unknown) => new NextRequest('http://x/api/acme/settings/client-panels', { method: 'PUT', body: JSON.stringify(body) })
  const params = { params: Promise.resolve({ slug: 'acme' }) }

  it('grava ligados/ordem na fonte dos clientes (completando os que faltam), audita e avisa em tempo real', async () => {
    mocks.source.mockResolvedValue(ERP)
    const paineis = await updateClientPanels(companyCtx(['admin']), [{ painel: 'frota', ativo: false }, { painel: 'compras', ativo: true }])
    expect(paineis).toEqual([{ painel: 'frota', ativo: false }, { painel: 'compras', ativo: true }, { painel: 'credito', ativo: true }])
    const [filter, update] = mocks.dsUpdate.mock.calls[0]!
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(update).toEqual({ $set: { 'parametros.paineis': paineis } })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'FonteDeDados', acao: 'ATUALIZAR', depois: { paineis } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, event: 'custom-fields-updated' }))
  })

  it('fonte sem painéis → 409; painel repetido → 400; sem settings.clientprofile.manage → 403; slug sem acesso → 404', async () => {
    mocks.source.mockResolvedValue({ id: 'f2', conector: 'api', nome: 'API de entrada', paineis: [] })
    await expect(updateClientPanels(companyCtx(['admin']), [])).rejects.toMatchObject({ status: 409, code: 'NO_SOURCE_PANELS' })
    mocks.source.mockResolvedValue(ERP)
    await expect(updateClientPanels(companyCtx(['admin']), [{ painel: 'frota', ativo: true }, { painel: 'frota', ativo: false }])).rejects.toMatchObject({ status: 400, code: 'INVALID_PANELS' })
    expect(mocks.dsUpdate).not.toHaveBeenCalled()

    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await panelsRoute(put({ paineis: [] }), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await panelsRoute(put({ paineis: [] }), params)).status).toBe(404)
  })
})

describe('integração que não é a fonte dos clientes (desligada ou trocada)', () => {
  it('desligada (ativo: false): informa a integração com colunas, com o motivo; a API sem colunas não conta', async () => {
    mocks.find.mockReturnValue([])
    mocks.source.mockResolvedValue(null)
    mocks.dsFind.mockReturnValue([{ conector: 'api', nome: 'API de entrada', ativo: false }, { conector: 'erp', nome: 'ERP', ativo: false }])
    const settings = await getCustomFieldSettings(companyCtx(['admin']))
    expect(settings.fonteClientes).toBeNull()
    expect(settings.fontePausada).toMatchObject({ nome: 'ERP', conector: 'erp', motivo: 'desligada' })
    expect(settings.fontePausada!.colunas.length).toBeGreaterThan(0)
    expect(mocks.dsFind).toHaveBeenCalledWith({ companyId: IDS.companyA, $or: [{ ativo: false }, { entidades: { $ne: 'clientes' } }] })
  })

  it('fonte trocada (API dona dos clientes, ERP ativo sem clientes): o ERP aparece como outra fonte; o próprio dono nunca', async () => {
    mocks.find.mockReturnValue([])
    mocks.source.mockResolvedValue({ id: 'f2', conector: 'api', nome: 'API de entrada', paineis: [] })
    mocks.dsFind.mockReturnValue([{ conector: 'erp', nome: 'ERP', ativo: true }])
    expect((await getCustomFieldSettings(companyCtx(['admin']))).fontePausada).toMatchObject({ nome: 'ERP', motivo: 'outra_fonte' })

    mocks.source.mockResolvedValue({ id: 'f1', conector: 'erp', nome: 'ERP', paineis: [] })
    expect((await getCustomFieldSettings(companyCtx(['admin']))).fontePausada).toBeNull()
  })
})

describe('campo de coluna com permissão própria', () => {
  it('trocar quem preenche ou tirar a coluna de um campo de crédito → 422, sem gravar (os valores ficariam sem a permissão)', async () => {
    const credit = { ...STORED, chave: 'limite', rotulo: 'Limite de crédito', tipo: 'moeda', opcoes: [], preenchidoPor: 'fonte', colunaFonte: 'limite_credito', permissao: 'clients.credit.view' }
    mocks.findOne.mockReturnValue(credit)
    await expect(updateCustomField(companyCtx(['admin']), ID, { preenchidoPor: 'usuarios' })).rejects.toMatchObject({ status: 422, code: 'SOURCE_COLUMN_LOCKED' })
    await expect(updateCustomField(companyCtx(['admin']), ID, { colunaFonte: null })).rejects.toMatchObject({ status: 422, code: 'SOURCE_COLUMN_LOCKED' })
    expect(mocks.updateOne).not.toHaveBeenCalled()
    // Renomear continua valendo.
    await updateCustomField(companyCtx(['admin']), ID, { rotulo: 'Limite' }).catch(() => undefined)
    expect(mocks.updateOne).toHaveBeenCalled()
  })
})

describe('campos do produto (Configurações › Produtos)', () => {
  const ctxWith = (...keys: string[]) => Object.assign(companyCtx(['vendedor']), { can: (key: string) => keys.includes(key) })
  const post = (url: string, body: unknown) => new NextRequest(url, { method: 'POST', body: JSON.stringify(body) })

  it('cria pela rota de produtos com settings.products.manage: entidade e quem preenche vêm da rota', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith('settings.products.view', 'settings.products.manage'))
    const res = await productCreateRoute(post('http://x/api/acme/settings/products/custom-fields', { entidade: 'clientes', rotulo: 'Aro', tipo: 'numero', preenchidoPor: 'fonte', colunaFonte: 'x' }), params())
    expect(res.status).toBe(201)
    expect(mocks.saved).toMatchObject({ entidade: 'produtos', chave: 'aro', preenchidoPor: 'usuarios', colunaFonte: null })
    expect(mocks.source).not.toHaveBeenCalled()
    const list = await productSettingsRoute(new NextRequest('http://x/api/acme/settings/products/custom-fields'), params())
    expect(list.status).toBe(200)
    expect((await list.json()).data).toMatchObject({ fonteClientes: null, fontePausada: null })
    expect(mocks.find).toHaveBeenCalledWith({ companyId: IDS.companyA, entidade: 'produtos' })
  })

  it('permissões não se cruzam: Ficha do cliente não cria nem edita campo de produto; Produtos exige a sua', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith('settings.clientprofile.view', 'settings.clientprofile.manage'))
    expect((await productCreateRoute(post('http://x/api/acme/settings/products/custom-fields', { rotulo: 'Aro', tipo: 'numero' }), params())).status).toBe(403)
    const wrong = await createRoute(post('http://x/api/acme/settings/custom-fields', { entidade: 'produtos', rotulo: 'Aro', tipo: 'numero' }), params())
    expect(wrong.status).toBe(422)
    expect((await wrong.json()).code).toBe('WRONG_ENTITY')
    const reorder = await clientReorderRoute(new NextRequest('http://x', { method: 'PUT', body: JSON.stringify({ entidade: 'produtos', ids: [ID] }) }), params())
    expect(reorder.status).toBe(422)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('a rota de produtos só alcança campos de produto (campo de cliente = 404)', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith('settings.products.manage'))
    const res = await productPatchRoute(new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify({ rotulo: 'Outro' }) }), { params: Promise.resolve({ slug: 'acme', id: ID }) })
    expect(res.status).toBe(404)
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: ID, companyId: IDS.companyA, entidade: { $in: ['produtos'] } })
  })

  it('campo de produto não pode ser preenchido pela fonte (serviço)', async () => {
    const input = customFieldInputSchema.parse({ entidade: 'produtos', rotulo: 'Aro', tipo: 'numero', preenchidoPor: 'fonte' })
    await expect(createCustomField(companyCtx(['admin']), input)).rejects.toMatchObject({ status: 422, code: 'SOURCE_REQUIRED' })
  })
})

describe('uso "Card do funil" (ZC-46)', () => {
  it('campo novo nasce com o uso desligado e o padrão da tela também', async () => {
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Porte', tipo: 'texto' }))
    expect(field.usos).toEqual({ lista: false, filtro: false, funil: false })
    expect(DEFAULT_USES.funil).toBe(false)
  })

  it('cria campo de cliente com o uso ligado e devolve no DTO', async () => {
    const field = await createCustomField(companyCtx(['admin']), customFieldInputSchema.parse({ rotulo: 'Porte', tipo: 'texto', usos: { funil: true } }))
    expect(mocks.saved).toMatchObject({ usos: { funil: true } })
    expect(field.usos.funil).toBe(true)
  })

  it('fora do cliente (produto e contato) o uso é gravado desligado', () => {
    expect(customFieldInputSchema.parse({ entidade: 'produtos', rotulo: 'Aro', tipo: 'numero', usos: { funil: true } }).usos.funil).toBe(false)
    expect(customFieldInputSchema.parse({ entidade: 'contatos', rotulo: 'Hobby', tipo: 'texto', usos: { funil: true } }).usos.funil).toBe(false)
  })

  it('editar só o uso grava só `usos.funil` (o filtro continua) e campo antigo sem a chave é lido desligado', async () => {
    mocks.findOne.mockReturnValueOnce({ ...STORED, usos: { lista: false, filtro: true } }).mockReturnValueOnce({ ...STORED, usos: { lista: false, filtro: true, funil: true } })
    const field = await updateCustomField(companyCtx(['admin']), ID, customFieldUpdateSchema.parse({ usos: { funil: true } }), ['clientes', 'contatos'])
    const update = mocks.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }
    expect(update.$set).toMatchObject({ 'usos.funil': true })
    expect(update.$set).not.toHaveProperty('usos.filtro')
    expect(field.usos).toEqual({ lista: false, filtro: true, funil: true })
    mocks.find.mockReturnValue([STORED])
    const res = await activeRoute(new NextRequest('http://x/api/acme/clients/custom-fields'), params())
    expect((await res.json()).data[0].usos.funil).toBe(false)
  })

  it('campo de contato não liga o uso nem pela edição', async () => {
    mocks.findOne.mockReturnValueOnce({ ...STORED, entidade: 'contatos' }).mockReturnValueOnce({ ...STORED, entidade: 'contatos', usos: { funil: true } })
    const field = await updateCustomField(companyCtx(['admin']), ID, { usos: { funil: true } }, ['clientes', 'contatos'])
    expect((mocks.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }).$set['usos.funil']).toBe(false)
    expect(field.usos.funil).toBe(false)
  })
})
