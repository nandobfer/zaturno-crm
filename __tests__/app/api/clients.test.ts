import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  client: { find: vi.fn(), findOne: vi.fn(), exists: vi.fn(), countDocuments: vi.fn(), updateOne: vi.fn(), save: vi.fn(), last: null as Record<string, unknown> | null },
  contact: { find: vi.fn(), exists: vi.fn(), updateMany: vi.fn(), findOne: vi.fn(), updateOne: vi.fn(), save: vi.fn(), last: null as Record<string, unknown> | null },
  branch: { exists: vi.fn(), find: vi.fn() },
  members: vi.fn(),
  recordAudit: vi.fn(),
  source: vi.fn(),
  customFields: vi.fn(),
  conversations: vi.fn(async () => new Map()),
  purchaseRules: vi.fn(),
  purchaseProfile: vi.fn(),
  linkContact: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

function modelCtor(bucket: { save: ReturnType<typeof vi.fn>; last?: Record<string, unknown> | null }, id: string) {
  function Model(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: id })
    bucket.last = this
  }
  Model.prototype.set = vi.fn()
  Model.prototype.toObject = function () {
    return { ...this }
  }
  Model.prototype.save = function () {
    return bucket.save(this)
  }
  return Model
}

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/features/classificador/services/settings-store', () => ({ activeClassificador: async () => null }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/company-members', () => ({
  memberNames: vi.fn(async () => new Map()),
  isCompanyMember: vi.fn(async (_c: string, id: string) => (await mocks.members()).includes(id)),
}))
vi.mock('@/lib/db/models/Client', () => {
  const Client = modelCtor(mocks.client, 'c0000000000000000000000c')
  Object.assign(Client, {
    find: (...args: unknown[]) => chain(mocks.client.find(...args)),
    findOne: (...args: unknown[]) => chain(mocks.client.findOne(...args)),
    exists: mocks.client.exists,
    countDocuments: mocks.client.countDocuments,
    updateOne: mocks.client.updateOne,
  })
  return { Client }
})
vi.mock('@/lib/db/models/Contact', () => {
  const Contact = modelCtor(mocks.contact, 'd0000000000000000000000d')
  Object.assign(Contact, {
    find: (...args: unknown[]) => chain(mocks.contact.find(...args)),
    findOne: (...args: unknown[]) => chain(mocks.contact.findOne(...args)),
    exists: mocks.contact.exists,
    updateMany: mocks.contact.updateMany,
    updateOne: mocks.contact.updateOne,
  })
  return { Contact }
})
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: mocks.branch.exists, find: (...a: unknown[]) => chain(mocks.branch.find(...a)) } }))
vi.mock('@/lib/db/models/ClientMemory', () => ({ ClientMemory: { find: () => chain([]) } }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({
  getEntitySource: mocks.source,
  getSyncState: vi.fn(async () => ({ sincronizadoEm: null, falha: null })),
}))

vi.mock('@/lib/pusher/channels', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/pusher/channels')>()), publishCompanyEvent: mocks.publish }))
vi.mock('@/features/conversations/services/conversation-preview', () => ({ contactConversationIds: mocks.conversations }))
vi.mock('@/features/conversations/services/conversation-service', () => ({ linkContact: mocks.linkContact }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { findOne: () => chain(null), find: () => chain([]) } }))
vi.mock('@/features/clients/services/purchase-status-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/clients/services/purchase-status-service')>()),
  getPurchaseRules: mocks.purchaseRules,
}))
vi.mock('@/features/clients/services/purchase-profile-service', () => ({ getPurchaseProfile: mocks.purchaseProfile }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({
  getActiveCustomFields: mocks.customFields,
  getVisibleCustomFields: async (ctx: { can: (key: string) => boolean }) => ((await mocks.customFields()) as Array<{ permissao?: string | null }>).filter((def) => !def.permissao || ctx.can(def.permissao)),
}))

import * as XLSX from 'xlsx'
import { GET as listRoute, POST as createRoute } from '@/app/api/[slug]/clients/route'
import { POST as exportRoute } from '@/app/api/[slug]/clients/export/route'
import { sheetToRows } from '@/features/spreadsheet-import/utils/spreadsheet'
import { documentFromRow } from '@/features/campaigns/utils/audience-list'
import { AUDIENCE_LIST_HEADERS } from '@/features/campaigns/constants'
import { GET as branchSummaryRoute } from '@/app/api/[slug]/branches/summary/route'
import { quotableFilter } from '@/features/offers/services/offer-service'
import { addContact, addContactDetailed, removeContact, updateContact } from '@/features/clients/services/contact-service'
import { POST as newNumberRoute } from '@/app/api/[slug]/clients/[id]/conversation-contacts/route'
import { createClient, getClient, listClients, updateClient } from '@/features/clients/services/client-service'
import { DEFAULT_PURCHASE_PROFILE } from '@/features/clients/constants'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS, sellerWithBolsaoCtx } from '../../helpers/auth'

const params = (slug = 'acme') => ({ params: Promise.resolve({ slug }) })
const post = (body: unknown) => new NextRequest('http://x/api/acme/clients', { method: 'POST', body: JSON.stringify(body) })
const input = {
  tipoPessoa: 'pj' as const,
  documento: '11222333000181',
  razaoSocial: 'Transportes Exemplo',
  nomeFantasia: null,
  cidade: 'Curitiba',
  uf: 'PR' as const,
  filialId: IDS.branch1,
  vendedorId: null,
  contatos: [] as Array<{ nome: string; cargo: string; celular: string; principal: boolean }>,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.client.find.mockReturnValue([])
  mocks.client.countDocuments.mockResolvedValue(0)
  mocks.client.exists.mockResolvedValue(null)
  mocks.branch.exists.mockResolvedValue({ _id: IDS.branch1 })
  mocks.branch.find.mockReturnValue([])
  mocks.contact.find.mockReturnValue([])
  mocks.contact.findOne.mockReturnValue(null)
  mocks.members.mockResolvedValue([IDS.user])
  mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA })
  mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'api', nome: 'ERP' })
  mocks.customFields.mockResolvedValue([])
  mocks.purchaseRules.mockResolvedValue({ empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map() })
  mocks.purchaseProfile.mockResolvedValue(DEFAULT_PURCHASE_PROFILE)
})

describe('rotas /api/{slug}/clients', () => {
  it('slug inexistente ou sem vínculo → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    const res = await listRoute(new NextRequest('http://x/api/nao-existe/clients'), params('nao-existe'))
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ success: false, error: 'Não encontrado' })
  })

  it('sem clients.edit → 403 (Diretoria só visualiza)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const res = await createRoute(post(input), params())
    expect(res.status).toBe(403)
    expect(mocks.client.save).not.toHaveBeenCalled()
  })

  it('payload inválido (documento com dígito errado) → 400 com mensagem pt-BR', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await createRoute(post({ ...input, documento: '11222333000182' }), params())
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(JSON.stringify(body.details)).toContain('Informe um CNPJ válido')
  })

  it('cadastro grava na empresa resolvida pelo slug (companyId nunca vem do corpo)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await createRoute(post({ ...input, companyId: IDS.companyB }), params())
    expect(res.status).toBe(201)
    expect(mocks.client.last).toMatchObject({ companyId: IDS.companyA, documento: '11222333000181' })
  })
})

describe('lista de clientes com campos personalizados', () => {
  const usos = (over = {}) => ({ lista: false, filtro: true, ...over })

  it('filtro de campo vira consulta em campos.{chave} e a coluna traz só os campos marcados "lista"', async () => {
    mocks.customFields.mockResolvedValue([
      { chave: 'frota', rotulo: 'Frota', tipo: 'numero', opcoes: [], permissao: null, usos: usos({ lista: true }) },
      { chave: 'obs', rotulo: 'Obs', tipo: 'texto', opcoes: [], permissao: null, usos: usos() },
    ])
    mocks.client.find.mockReturnValue([{ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, campos: { frota: 12, obs: 'x' } }])
    const page = await listClients(companyCtx(['gerente']), { campos: ['frota~fx~10~'], limit: 50 })
    expect(JSON.stringify(mocks.client.find.mock.calls[0]![0])).toContain('{"campos.frota":{"$gte":10}}')
    expect(page.items[0]!.campos).toEqual({ frota: 12 })
  })

  it('filtro em campo sem "Filtro na lista", desconhecido ou de tipo errado → 400', async () => {
    mocks.customFields.mockResolvedValue([{ chave: 'obs', rotulo: 'Obs', tipo: 'texto', opcoes: [], permissao: null, usos: usos({ filtro: false }) }])
    for (const campos of [['obs~pr~1'], ['sumiu~sn~1'], ['obs~fx~1~2']]) {
      await expect(listClients(companyCtx(['gerente']), { campos, limit: 50 })).rejects.toMatchObject({ status: 400, code: 'INVALID_FIELD_FILTER' })
    }
  })
})

describe('busca da lista de clientes por celular (#129, DEF-06)', () => {
  it('celular com máscara encontra o cliente do contato, sem sair do escopo do usuário', async () => {
    mocks.contact.find.mockReturnValue([{ clientId: 'cl1' }])
    await listClients(sellerWithBolsaoCtx(), { limit: 50, busca: '(11) 99999-0001' })

    expect(mocks.contact.find).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, arquivadoEm: null, $or: [{ celular: { $regex: '11999990001' } }, { telefone: { $regex: '11999990001' } }] }))
    const filter = mocks.client.countDocuments.mock.calls[0]![0]
    // Escopo (filial + carteira) continua no filtro; a busca só restringe dentro dele.
    expect(filter.$and[0].filialId.$in.map(String)).toEqual([IDS.branch1])
    expect(filter.$and[1]).toEqual({ $or: [{ busca: expect.any(RegExp) }, { _id: { $in: ['cl1'] } }] })
  })

  it('busca por nome não consulta contatos', async () => {
    await listClients(companyCtx(['gerente']), { limit: 50, busca: 'transportes' })
    expect(mocks.contact.find).not.toHaveBeenCalled()
    expect(mocks.client.countDocuments.mock.calls[0]![0].$and[1]).toEqual({ busca: /transportes/ })
  })
})

describe('regras de cliente', () => {
  it('documento é único por empresa', async () => {
    mocks.client.exists.mockResolvedValue({ _id: 'outro' })
    // O 409 aponta o campo: a tela mostra o erro no CNPJ/CPF, na aba Geral (#137).
    await expect(createClient(companyCtx(['gerente']), input)).rejects.toMatchObject({
      status: 409,
      code: 'DOCUMENT_TAKEN',
      details: { fieldErrors: [{ field: 'documento', reason: 'Já existe um cliente com este documento nesta empresa' }] },
    })
  })

  describe('documento e razão social opcionais (ZC-43)', () => {
    const stored = (extra: Record<string, unknown> = {}) => ({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, ...extra })

    it('POST: PJ sem CNPJ grava documento null e o tipo, sem checar duplicidade', async () => {
      mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
      const res = await createRoute(post({ ...input, documento: '' }), params())
      expect(res.status).toBe(201)
      expect(mocks.client.exists).not.toHaveBeenCalledWith(expect.objectContaining({ documento: expect.anything() }))
      expect(mocks.client.last).toMatchObject({ companyId: IDS.companyA, documento: null, tipoPessoa: 'pj', razaoSocial: 'Transportes Exemplo', razaoSocialDaFantasia: false })
    })

    it('POST: PJ só com nome fantasia grava a fantasia como razão social', async () => {
      mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
      const res = await createRoute(post({ ...input, documento: null, razaoSocial: '', nomeFantasia: 'Padaria do Bairro' }), params())
      expect(res.status).toBe(201)
      expect(mocks.client.last).toMatchObject({ documento: null, razaoSocial: 'Padaria do Bairro', nomeFantasia: 'Padaria do Bairro', razaoSocialDaFantasia: true })
    })

    it('POST: PF sem CPF exige só o nome completo', async () => {
      mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
      const res = await createRoute(post({ ...input, tipoPessoa: 'pf', documento: '', razaoSocial: 'Maria da Silva' }), params())
      expect(res.status).toBe(201)
      expect(mocks.client.last).toMatchObject({ documento: null, tipoPessoa: 'pf', razaoSocial: 'Maria da Silva', nomeFantasia: null })

      const semNome = await createRoute(post({ ...input, tipoPessoa: 'pf', documento: '', razaoSocial: '' }), params())
      expect(semNome.status).toBe(400)
      expect(JSON.stringify((await semNome.json()).details)).toContain('Informe o nome completo')
    })

    it('POST: PJ sem razão social e sem fantasia → 400 nos dois campos', async () => {
      mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
      const res = await createRoute(post({ ...input, documento: '', razaoSocial: '', nomeFantasia: null }), params())
      expect(res.status).toBe(400)
      const details = JSON.stringify((await res.json()).details)
      expect(details).toContain('razaoSocial')
      expect(details).toContain('nomeFantasia')
      expect(details).toContain('Informe a razão social ou o nome fantasia')
      expect(mocks.client.save).not.toHaveBeenCalled()
    })

    it('leitura: o tipo gravado vale mesmo sem documento; registro antigo deduz do documento', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pf', razaoSocial: 'Maria da Silva' }))
      const detail = await getClient(companyCtx(['gerente']), 'c0000000000000000000000c')
      expect(detail).toMatchObject({ documento: null, tipoPessoa: 'pf' })
      // Registro antigo, sem o campo: deduzido do documento.
      mocks.client.findOne.mockReturnValue(stored({ documento: '52998224725', tipoPessoa: undefined }))
      expect((await getClient(companyCtx(['gerente']), 'c0000000000000000000000c')).tipoPessoa).toBe('pf')
    })

    it('PATCH: cliente sem documento recebe o documento com checagem de duplicidade', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pj' }))
      mocks.client.exists.mockResolvedValue({ _id: 'outro' })
      await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { documento: '11222333000181' })).rejects.toMatchObject({ status: 409, code: 'DOCUMENT_TAKEN' })
      expect(mocks.client.exists).toHaveBeenCalledWith({ companyId: IDS.companyA, documento: '11222333000181' })

      mocks.client.exists.mockResolvedValue(null)
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { documento: '11222333000181' }).catch(() => undefined)
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).toMatchObject({ documento: '11222333000181' })
    })

    it('PATCH: documento de outro tipo → 400 no campo', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pj' }))
      await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { documento: '52998224725' })).rejects.toMatchObject({ status: 400, code: 'INVALID_DOCUMENT', details: { fieldErrors: [{ field: 'documento', reason: 'Informe um CNPJ válido' }] } })
      expect(mocks.client.updateOne).not.toHaveBeenCalled()
    })

    it('PATCH: sem documento o tipo troca (PF zera a fantasia); com documento, 409 CLIENT_TYPE_LOCKED', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pj', nomeFantasia: 'Fantasia' }))
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { tipoPessoa: 'pf' }).catch(() => undefined)
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).toMatchObject({ tipoPessoa: 'pf', nomeFantasia: null })

      mocks.client.updateOne.mockClear()
      mocks.client.findOne.mockReturnValue(stored())
      await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { tipoPessoa: 'pf' })).rejects.toMatchObject({ status: 409, code: 'CLIENT_TYPE_LOCKED' })
      expect(mocks.client.updateOne).not.toHaveBeenCalled()
    })

    it('PATCH: documento gravado não pode ser removido (409 DOCUMENT_LOCKED)', async () => {
      await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { documento: null })).rejects.toMatchObject({ status: 409, code: 'DOCUMENT_LOCKED' })
      expect(mocks.client.updateOne).not.toHaveBeenCalled()
    })

    it('PATCH: PJ cadastrada só com a fantasia — renomear a fantasia renomeia o cliente; trocar a razão social a desliga da fantasia', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pj', razaoSocial: 'Loja X', nomeFantasia: 'Loja X', razaoSocialDaFantasia: true }))
      // O formulário ou a API reenviam a razão social copiada sem mudança.
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: 'Loja X', nomeFantasia: 'Loja Y' }).catch(() => undefined)
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).toMatchObject({ razaoSocial: 'Loja Y', nomeFantasia: 'Loja Y' })
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).not.toHaveProperty('razaoSocialDaFantasia')

      mocks.client.updateOne.mockClear()
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: 'Loja X Comércio Ltda', nomeFantasia: 'Loja Y' }).catch(() => undefined)
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).toMatchObject({ razaoSocial: 'Loja X Comércio Ltda', nomeFantasia: 'Loja Y', razaoSocialDaFantasia: false })
    })

    it('PATCH com o payload do formulário (razão = fantasia nova): a marca de cópia se mantém em renomeações seguidas', async () => {
      const copia = (nome: string) => stored({ documento: null, tipoPessoa: 'pj', razaoSocial: nome, nomeFantasia: nome, razaoSocialDaFantasia: true })
      for (const [de, para] of [['Loja X', 'Loja Y'], ['Loja Y', 'Loja Z']] as const) {
        mocks.client.updateOne.mockClear()
        mocks.client.findOne.mockReturnValue(copia(de))
        // O resolver do formulário já resolve a razão social vazia para a fantasia nova.
        await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: para, nomeFantasia: para }).catch(() => undefined)
        const $set = mocks.client.updateOne.mock.calls[0]![1].$set
        expect($set).toMatchObject({ razaoSocial: para, nomeFantasia: para })
        // Marca não é regravada: continua `true` para a próxima renomeação.
        expect($set).not.toHaveProperty('razaoSocialDaFantasia')
      }
    })

    it('PATCH: razão social igual à fantasia sem a marca de cópia (cliente antigo, com CNPJ) não muda ao renomear a fantasia', async () => {
      mocks.client.findOne.mockReturnValue(stored({ razaoSocial: 'ACME', nomeFantasia: 'ACME' }))
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: 'ACME', nomeFantasia: 'Acme Store' }).catch(() => undefined)
      const $set = mocks.client.updateOne.mock.calls[0]![1].$set
      expect($set).toMatchObject({ razaoSocial: 'ACME', nomeFantasia: 'Acme Store' })
      expect($set).not.toHaveProperty('razaoSocialDaFantasia')
    })

    it('PATCH: apagar a razão social da PJ usa a fantasia; sem as duas, 400 nos dois campos', async () => {
      mocks.client.findOne.mockReturnValue(stored({ documento: null, tipoPessoa: 'pj', nomeFantasia: 'Fantasia' }))
      await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: '' }).catch(() => undefined)
      expect(mocks.client.updateOne.mock.calls[0]![1].$set).toMatchObject({ razaoSocial: 'Fantasia' })

      mocks.client.updateOne.mockClear()
      await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: '', nomeFantasia: null })).rejects.toMatchObject({
        status: 400,
        code: 'INVALID_CLIENT_NAME',
        details: { fieldErrors: [{ field: 'razaoSocial' }, { field: 'nomeFantasia' }] },
      })
      expect(mocks.client.updateOne).not.toHaveBeenCalled()
    })
  })

  it('filial precisa ser da própria empresa', async () => {
    mocks.branch.exists.mockResolvedValue(null)
    await expect(createClient(companyCtx(['gerente']), input)).rejects.toMatchObject({ status: 400, code: 'INVALID_BRANCH' })
    expect(mocks.branch.exists).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA }))
  })

  it('Vendedor com "Ver o Bolsão" lista a própria filial e carteira (próprios + sem vendedor)', async () => {
    await listClients(sellerWithBolsaoCtx(), { limit: 50 })
    const filter = mocks.client.countDocuments.mock.calls[0]![0]
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(filter.filialId.$in.map(String)).toEqual([IDS.branch1])
    expect(filter.vendedorId.$in.map((v: unknown) => (v === null ? null : String(v)))).toEqual([IDS.user, null])
  })

  it('Vendedor sem "Ver o Bolsão" (de fábrica) lista só os próprios; o filtro "Bolsão" (vendedor=sem) é ignorado', async () => {
    await listClients(companyCtx(['vendedor']), { limit: 50, vendedor: ['sem'] })
    const filter = mocks.client.countDocuments.mock.calls[0]![0]
    expect(filter.vendedorId.$in.map(String)).toEqual([IDS.user])
  })

  it('compras: ativo, em risco, inativo e sem compra registrada; as quatro juntas não filtram', async () => {
    const filterOf = (call: number) => JSON.stringify(mocks.client.countDocuments.mock.calls[call]![0])

    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['ativo'] })
    expect(filterOf(0)).toContain('{"$or":[{"ultimaCompraEm":{"$gte"')

    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['inativo'] })
    expect(filterOf(1)).toContain('{"$or":[{"ultimaCompraEm":{"$lt"')

    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['em_risco'] })
    expect(filterOf(2)).toMatch(/\{"\$or":\[\{"ultimaCompraEm":\{"\$gte":"[^"]+","\$lt"/)

    // Cliente cadastrado à mão (sem compra conhecida) não some: tem opção própria.
    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['ativo', 'sem_compra'] })
    expect(filterOf(3)).toContain('{"ultimaCompraEm":null}')

    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['ativo', 'em_risco', 'inativo', 'sem_compra'] })
    expect(filterOf(4)).not.toContain('ultimaCompraEm')
  })

  it('sem a faixa Em risco em nenhuma regra: em_risco (link antigo) é ignorado e a resposta avisa a tela', async () => {
    const filterOf = (call: number) => JSON.stringify(mocks.client.countDocuments.mock.calls[call]![0])
    expect((await listClients(companyCtx(['gerente']), { limit: 50 })).faixaEmRisco).toBe(true)

    mocks.purchaseRules.mockResolvedValue({ empresa: { ativoMeses: 6, inativoMeses: 6 }, filiais: new Map([[IDS.branch1, { nome: 'Cascavel', regra: { ativoMeses: 3, inativoMeses: 3 } }]]) })
    const res = await listClients(companyCtx(['gerente']), { limit: 50, compras: ['em_risco'] })
    expect(res.faixaEmRisco).toBe(false)
    expect(filterOf(1)).not.toContain('ultimaCompraEm')
    // Ativo + Inativo + Sem compra = todas as opções que sobraram: não filtra.
    await listClients(companyCtx(['gerente']), { limit: 50, compras: ['ativo', 'inativo', 'sem_compra'] })
    expect(filterOf(2)).not.toContain('ultimaCompraEm')
  })

  it('situação de compra de cada cliente pela regra da filial dele (ou a da empresa)', async () => {
    mocks.purchaseRules.mockResolvedValue({ empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map([[IDS.branch1, { nome: 'Cascavel', regra: { ativoMeses: 3, inativoMeses: 6 } }]]) })
    const fourMonthsAgo = new Date()
    fourMonthsAgo.setMonth(fourMonthsAgo.getMonth() - 4)
    mocks.client.find.mockReturnValue([
      { ...input, _id: 'c00000000000000000000001', filialId: IDS.branch1, ultimaCompraEm: fourMonthsAgo },
      { ...input, _id: 'c00000000000000000000002', razaoSocial: 'Z', filialId: IDS.branch2, ultimaCompraEm: fourMonthsAgo },
    ])
    const { items } = await listClients(companyCtx(['gerente']), { limit: 50, compras: ['em_risco'] })
    expect(items.map((item) => item.situacaoCompra)).toEqual([
      { status: 'em_risco', ativoMeses: 3, inativoMeses: 6, filial: 'Cascavel' },
      { status: 'ativo', ativoMeses: 6, inativoMeses: 12, filial: null },
    ])
    // A regra é lida uma vez e serve ao filtro e aos itens.
    expect(mocks.purchaseRules).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(mocks.client.countDocuments.mock.calls[0]![0])).toContain('"$nin":["' + IDS.branch1 + '"]')
  })

  it('perfil de compra: tags em cada cliente e filtro por qualquer tag escolhida; tag desligada some do filtro e das opções', async () => {
    const day = 86_400_000
    mocks.client.find.mockReturnValue([
      { ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, ultimaCompraEm: new Date(Date.now() - 10 * day), frequenciaCompra12mDias: 20, primeiraCompraEm: new Date(Date.now() - 30 * day) },
    ])
    const res = await listClients(companyCtx(['gerente']), { limit: 50, perfil: ['compra_frequente', 'novo_cliente'] })
    expect(res.items[0]!.tags).toEqual(['compra_frequente', 'novo_cliente'])
    expect(res.tagsAtivas).toEqual(['compra_frequente', 'esfriando', 'novo_cliente'])
    const filter = JSON.stringify(mocks.client.countDocuments.mock.calls[0]![0])
    expect(filter).toContain('"frequenciaCompra12mDias":{"$gt":0,"$lte":30}')
    expect(filter).toContain('"primeiraCompraEm":{"$gte"')

    mocks.purchaseProfile.mockResolvedValue({ ...DEFAULT_PURCHASE_PROFILE, novoCliente: { ativo: false, dias: 90 } })
    const off = await listClients(companyCtx(['gerente']), { limit: 50, perfil: ['novo_cliente'] })
    expect(off.tagsAtivas).not.toContain('novo_cliente')
    expect(off.items[0]!.tags).toEqual(['compra_frequente'])
    expect(JSON.stringify(mocks.client.countDocuments.mock.calls[1]![0])).not.toContain('primeiraCompraEm')
  })

  it('edição comum não troca a filial (409, troca só com motivo); cliente sem filial pode ganhar uma', async () => {
    await expect(updateClient(companyCtx(['admin']), 'c0000000000000000000000c', { filialId: IDS.branch2 })).rejects.toMatchObject({ status: 409, code: 'BRANCH_CHANGE_REQUIRES_REASON' })
    expect(mocks.client.updateOne).not.toHaveBeenCalled()

    mocks.client.findOne.mockReturnValue({ ...input, filialId: null, _id: 'c0000000000000000000000c', companyId: IDS.companyA })
    await updateClient(companyCtx(['admin']), 'c0000000000000000000000c', { filialId: IDS.branch2 }).catch(() => undefined)
    expect(mocks.client.updateOne).toHaveBeenCalled()
  })

  it('cliente da fonte (ERP): nome, cidade, UF e filial são somente leitura (409, com o nome da fonte); vendedor segue editável', async () => {
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })

    await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: 'Outro nome' })).rejects.toMatchObject({ status: 409, code: 'ERP_MANAGED', message: expect.stringMatching(/^Cliente do ERP:/) })
    expect(mocks.client.updateOne).not.toHaveBeenCalled()

    // O formulário reenvia os campos travados sem mudança: não é recusado.
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: input.razaoSocial, cidade: input.cidade, vendedorId: IDS.user }).catch(() => undefined)
    expect(mocks.client.updateOne).toHaveBeenCalled()
  })

  it('regressão (revisão do PR #248): trocar o vendedor no formulário encerra o prazo para vender do anterior', async () => {
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { vendedorId: IDS.user }).catch(() => undefined)
    expect(mocks.client.updateOne.mock.calls[0]![1].$set.carteiraTeste).toBeNull()
  })

  it('editar o cliente mantendo o mesmo vendedor não mexe no prazo para vender (issue #245)', async () => {
    // O formulário reenvia o vendedor atual (aqui, sem vendedor): não é troca de dono.
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { vendedorId: null }).catch(() => undefined)
    expect(mocks.client.updateOne.mock.calls[0]![1].$set).not.toHaveProperty('carteiraTeste')
  })

  it('cadastro grava e-mail e endereço; cliente do ERP não troca e-mail nem endereço (409), mas reenviar os mesmos passa', async () => {
    const endereco = { logradouro: 'RUA EXEMPLO, 100', complemento: '', bairro: 'CENTRO', cep: '01310100' }
    await createClient(companyCtx(['gerente']), { ...input, email: 'compras@exemplo.com.br', endereco })
    expect(mocks.client.last).toMatchObject({ email: 'compras@exemplo.com.br', endereco })
    expect(mocks.recordAudit.mock.calls[0]![0].depois).toMatchObject({ email: 'compras@exemplo.com.br', endereco })

    mocks.client.findOne.mockReturnValue({ ...input, email: 'compras@exemplo.com.br', endereco, _id: 'c0000000000000000000000c', companyId: IDS.companyA, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })
    await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { email: 'outro@exemplo.com.br' })).rejects.toMatchObject({ status: 409, code: 'ERP_MANAGED' })
    await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { endereco: { ...endereco, bairro: 'OUTRO' } })).rejects.toMatchObject({ status: 409 })
    expect(mocks.client.updateOne).not.toHaveBeenCalled()
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { email: 'compras@exemplo.com.br', endereco: { ...endereco }, vendedorId: IDS.user }).catch(() => undefined)
    expect(mocks.client.updateOne).toHaveBeenCalled()
  })

  it('campos personalizados: cadastro e edição gravam em campos.{chave} e auditam; campo da fonte travado no cliente da fonte', async () => {
    mocks.customFields.mockResolvedValue([
      { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Agro', 'Transportadora'], obrigatorio: false, preenchidoPor: 'fonte' },
      { chave: 'potencial', rotulo: 'Potencial', tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios' },
    ])
    await createClient(companyCtx(['gerente']), { ...input, campos: { categoria: 'agro', potencial: 'Alto' } })
    expect(mocks.client.last).toMatchObject({ campos: { categoria: 'Agro', potencial: 'Alto' } })
    expect(mocks.recordAudit.mock.calls[0]![0].depois).toMatchObject({ campos: { categoria: 'Agro', potencial: 'Alto' } })

    mocks.recordAudit.mockClear()
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, campos: { categoria: 'Agro' }, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })
    await expect(updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { campos: { categoria: 'Transportadora' } })).rejects.toMatchObject({ status: 409, code: 'SOURCE_MANAGED' })
    expect(mocks.client.updateOne).not.toHaveBeenCalled()

    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { campos: { potencial: 'Baixo' } }).catch(() => undefined)
    const update = mocks.client.updateOne.mock.calls[0]![1] as { $set: Record<string, unknown> }
    expect(update.$set['campos.potencial']).toBe('Baixo')
    expect(update.$set.campos).toBeUndefined()
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { campos: { potencial: null } }, depois: { campos: { potencial: 'Baixo' } } }))
  })

  it('campos do cliente (ZC-87): cadastrar com campo personalizado publica client-updated (público de campanha recalcula); sem campo, não', async () => {
    mocks.customFields.mockResolvedValue([{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Agro', 'Transportadora'], obrigatorio: false, preenchidoPor: 'usuarios' }])
    const updated = () => mocks.publish.mock.calls.map(([event]) => event).filter((event) => event.event === 'client-updated')
    await createClient(companyCtx(['gerente']), input).catch(() => undefined)
    expect(updated()).toHaveLength(0)
    mocks.publish.mockClear()
    await createClient(companyCtx(['gerente']), { ...input, campos: { categoria: 'agro' } }).catch(() => undefined)
    expect(updated()).toEqual([expect.objectContaining({ companyId: IDS.companyA, filialId: input.filialId, payload: { clientId: expect.any(String) } })])
  })

  it('card do funil (ZC-46): editar campos ou cidade publica client-updated; mudar só o vendedor não publica', async () => {
    mocks.customFields.mockResolvedValue([{ chave: 'potencial', rotulo: 'Potencial', tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios' }])
    mocks.members.mockResolvedValue([IDS.user])
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, filialId: IDS.branch1, campos: {} })
    const updated = () => mocks.publish.mock.calls.map(([event]) => event).filter((event) => event.event === 'client-updated')

    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { campos: { potencial: 'Alto' } }).catch(() => undefined)
    expect(updated()).toEqual([expect.objectContaining({ companyId: IDS.companyA, filialId: IDS.branch1, payload: { clientId: 'c0000000000000000000000c' } })])

    mocks.publish.mockClear()
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { cidade: 'Toledo' }).catch(() => undefined)
    expect(updated()).toHaveLength(1)

    mocks.publish.mockClear()
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { vendedorId: IDS.user }).catch(() => undefined)
    expect(mocks.client.updateOne).toHaveBeenCalled()
    expect(updated()).toHaveLength(0)
  })

  it('card do funil (ZC-46): trocar o telefone do contato principal publica client-updated; o de outro contato, não', async () => {
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, filialId: IDS.branch1 })
    mocks.contact.find.mockReturnValue([])
    mocks.contact.exists.mockResolvedValue(null)
    const updated = () => mocks.publish.mock.calls.map(([event]) => event).filter((event) => event.event === 'client-updated')

    mocks.contact.findOne.mockReturnValue({ _id: 'd0000000000000000000000d', clientId: 'c0000000000000000000000c', nome: 'Maria', celular: '5545999887766', telefone: null, principal: true })
    await updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', 'd0000000000000000000000d', { telefone: '4532221111' }).catch(() => undefined)
    expect(updated()).toEqual([expect.objectContaining({ payload: { clientId: 'c0000000000000000000000c' } })])

    mocks.publish.mockClear()
    mocks.contact.findOne.mockReturnValue({ _id: 'd0000000000000000000000e', clientId: 'c0000000000000000000000c', nome: 'João', celular: '5545988887777', telefone: null, principal: false })
    await updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', 'd0000000000000000000000e', { telefone: '4532221111' }).catch(() => undefined)
    expect(updated()).toHaveLength(0)
  })

  it('campo com permissão própria (crédito): quem não tem a permissão não recebe o valor na ficha', async () => {
    mocks.customFields.mockResolvedValue([
      { chave: 'veiculos', rotulo: 'Veículos', tipo: 'numero', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte', permissao: null },
      { chave: 'limite', rotulo: 'Limite', tipo: 'moeda', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte', permissao: 'clients.credit.view' },
    ])
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, campos: { veiculos: 2, limite: 50000, arquivado_antigo: 'x' } })
    const gerente = companyCtx(['gerente'])
    expect((await getClient({ ...gerente, can: (key: string) => key !== 'clients.credit.view' && gerente.can(key as never) } as never, 'c0000000000000000000000c')).campos).toEqual({ veiculos: 2 })
    expect((await getClient(companyCtx(['admin']), 'c0000000000000000000000c')).campos).toEqual({ veiculos: 2, limite: 50000 })
  })

  it('ficha: cada contato traz a conversa que a pessoa vê (atalho do WhatsApp)', async () => {
    mocks.customFields.mockResolvedValue([])
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA })
    mocks.contact.find.mockReturnValue([
      { _id: 'd0000000000000000000000d', nome: 'Maria', celular: '5545999887766', whatsappValido: true },
      { _id: 'd0000000000000000000000e', nome: 'João', celular: '5545988887777', whatsappValido: true },
    ])
    mocks.conversations.mockResolvedValueOnce(new Map([['d0000000000000000000000d', 'v1']]))
    const detail = await getClient(companyCtx(['gerente']), 'c0000000000000000000000c')
    expect(detail.contatos.map((contato) => contato.conversaId)).toEqual(['v1', null])
  })

  it('fonte trocada: cliente que veio da fonte anterior fica editável (só a fonte dona trava)', async () => {
    mocks.client.findOne.mockReturnValue({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '1', sincronizadoEm: new Date() } })
    mocks.source.mockResolvedValue(null)
    await updateClient(companyCtx(['gerente']), 'c0000000000000000000000c', { razaoSocial: 'Outro nome' }).catch(() => undefined)
    expect(mocks.client.updateOne).toHaveBeenCalled()
  })

  it('Vendedor não cadastra cliente na carteira de outro vendedor', async () => {
    mocks.members.mockResolvedValue([IDS.user, 'eeeeeeeeeeeeeeeeeeeeeeee'])
    await expect(createClient(companyCtx(['vendedor']), { ...input, vendedorId: 'eeeeeeeeeeeeeeeeeeeeeeee' })).rejects.toMatchObject({ status: 403 })
  })

  it('cadastro NÃO cria lead e audita com a empresa', async () => {
    await createClient(companyCtx(['gerente']), input)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', acao: 'CRIAR', companyId: IDS.companyA }))
    expect(mocks.recordAudit.mock.calls.some(([arg]) => arg.entidade === 'Lead')).toBe(false)
  })
})

describe('empresa sem filiais', () => {
  it('cadastra cliente sem filial quando a empresa não possui filiais', async () => {
    mocks.branch.exists.mockResolvedValue(null)
    await createClient(companyCtx(['admin']), { ...input, filialId: null })
    expect(mocks.client.last).toMatchObject({ companyId: IDS.companyA, filialId: null })
    expect(mocks.branch.exists).toHaveBeenCalledWith({ companyId: IDS.companyA, ativa: true })
  })

  it('empresa com filiais exige a filial → 400 BRANCH_REQUIRED', async () => {
    await expect(createClient(companyCtx(['gerente']), { ...input, filialId: null })).rejects.toMatchObject({ status: 400, code: 'BRANCH_REQUIRED' })
    expect(mocks.client.save).not.toHaveBeenCalled()
  })

  it('rota POST aceita filialId null (schema da API)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    mocks.branch.exists.mockResolvedValue(null)
    const res = await createRoute(post({ ...input, filialId: null }), params())
    expect(res.status).toBe(201)
  })

  it('cargo restrito por filial não cadastra cliente sem filial (ficaria fora do próprio escopo)', async () => {
    mocks.branch.exists.mockResolvedValue(null)
    await expect(createClient(companyCtx(['gerente']), { ...input, filialId: null })).rejects.toMatchObject({ status: 403, code: 'OUT_OF_SCOPE' })
  })

  it('GET branches/summary informa se a empresa possui filiais (e 404 para slug sem acesso)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.branch.exists.mockResolvedValue(null)
    const res = await branchSummaryRoute(new NextRequest('http://x/api/acme/branches/summary'), params())
    expect(await res.json()).toMatchObject({ success: true, data: { possuiFiliais: false } })

    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    const denied = await branchSummaryRoute(new NextRequest('http://x/api/outra/branches/summary'), params('outra'))
    expect(denied.status).toBe(404)
  })

  it('cliente sem filial só cota ofertas válidas para todas as filiais', () => {
    expect(quotableFilter(IDS.companyA, null).$or).toEqual([{ filiais: 'todas' }])
    expect((quotableFilter(IDS.companyA, IDS.branch1).$or as unknown[]).length).toBe(2)
  })
})

describe('cadastro com vários contatos', () => {
  it('grava todos os contatos informados, com o principal definido pelo schema', async () => {
    const saved: Array<Record<string, unknown>> = []
    mocks.contact.save.mockImplementation(async (doc: Record<string, unknown>) => void saved.push({ ...doc }))
    await createClient(companyCtx(['gerente']), {
      ...input,
      contatos: [
        { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false },
        { nome: 'Ana', cargo: 'Compras', celular: '5541988887777', principal: true },
      ],
    })
    expect(saved.map((c) => [c.nome, c.principal, c.filialId])).toEqual([
      ['Maria', false, IDS.branch1],
      ['Ana', true, IDS.branch1],
    ])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', depois: expect.objectContaining({ contatos: ['5541999990000', '5541988887777'] }) }))
  })
})

describe('contatos', () => {
  it('novo contato principal desmarca o principal anterior (exatamente um)', async () => {
    mocks.contact.exists.mockResolvedValueOnce({ _id: 'existente' })
    await addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: '5541999990000', principal: true })
    expect(mocks.contact.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ principal: true, _id: { $ne: 'd0000000000000000000000d' } }),
      { $set: { principal: false } },
    )
  })

  it('primeiro contato nasce principal', async () => {
    mocks.contact.exists.mockResolvedValue(null)
    await addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false })
    expect(mocks.contact.last).toMatchObject({ principal: true, whatsappValido: true })
  })

  it('contato só com telefone fixo: grava o fixo, sem celular, e não procura celular repetido', async () => {
    mocks.contact.exists.mockResolvedValue(null)
    await addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Recepção', cargo: '', celular: null, telefone: '554533334444', principal: false })
    expect(mocks.contact.last).toMatchObject({ celular: null, telefone: '554533334444', whatsappValido: false })
    expect(mocks.contact.exists.mock.calls.some(([filter]) => 'celular' in (filter as object))).toBe(false)
  })

  it('contato não fica sem nenhum telefone (400), nem ao criar nem ao editar', async () => {
    await expect(addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: null, telefone: null, principal: false })).rejects.toMatchObject({ status: 400, code: 'PHONE_REQUIRED' })
    mocks.contact.findOne.mockReturnValue({ _id: 'd0000000000000000000000d', companyId: IDS.companyA, clientId: 'c0000000000000000000000c', nome: 'Maria', celular: null, telefone: '554533334444', principal: false })
    await expect(updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', 'd0000000000000000000000d', { telefone: null })).rejects.toMatchObject({ status: 400 })
    expect(mocks.contact.updateOne).not.toHaveBeenCalled()
  })

  it('celular repetido no mesmo cliente → 409 no campo Celular (#157)', async () => {
    mocks.contact.findOne.mockReturnValue({ _id: 'x', celular: '5541999990000', arquivadoEm: null })
    await expect(
      addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false }),
    ).rejects.toMatchObject({ status: 409, code: 'CELULAR_TAKEN', details: { fieldErrors: [{ field: 'celular', reason: 'Este celular já está cadastrado para o cliente' }] } })
  })
})

describe('celular único na empresa', () => {
  const OTHER_CLIENT = 'e0000000000000000000000e'
  const owner = { _id: 'd1111111111111111111111d', companyId: IDS.companyA, clientId: OTHER_CLIENT, nome: 'João Compras', celular: '5541999990000', arquivadoEm: null }
  /** `findOne` pelo filtro: contato de outro cliente (`clientId.$type`) ou não identificado (`clientId: null`). */
  const contactsBy = (found: { other?: unknown; unidentified?: unknown }) => (filter: { clientId?: unknown }) =>
    filter.clientId === null ? (found.unidentified ?? null) : typeof filter.clientId === 'object' && filter.clientId && '$type' in filter.clientId ? (found.other ?? null) : null

  it('celular de contato de outro cliente → 409 com o contato e o cliente donos (ficha, edição e cadastro de cliente)', async () => {
    mocks.contact.findOne.mockImplementation(contactsBy({ other: owner }))
    const ctx = companyCtx(['gerente'])
    await expect(addContact(ctx, 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false })).rejects.toMatchObject({
      status: 409,
      code: 'CELULAR_TAKEN_COMPANY',
      message: 'Este celular já é do contato João Compras, do cliente Transportes Exemplo',
      // Os donos continuam nos details; o campo Celular recebe a mensagem (#157).
      details: {
        contactId: owner._id,
        clientId: OTHER_CLIENT,
        contatoNome: 'João Compras',
        clienteNome: 'Transportes Exemplo',
        fieldErrors: [{ field: 'celular', reason: 'Este celular já é do contato João Compras, do cliente Transportes Exemplo' }],
      },
    })
    await expect(createClient(ctx, { ...input, contatos: [{ nome: 'Maria', cargo: '', celular: '5541999990000', principal: true }] })).rejects.toMatchObject({ status: 409, code: 'CELULAR_TAKEN_COMPANY' })
    expect(mocks.client.save).not.toHaveBeenCalled()
    expect(mocks.contact.save).not.toHaveBeenCalled()
  })

  it('cliente dono fora do escopo de quem grava: 409 sem revelar nomes', async () => {
    mocks.contact.findOne.mockImplementation(contactsBy({ other: owner }))
    mocks.client.findOne.mockReturnValueOnce({ ...input, _id: 'c0000000000000000000000c', companyId: IDS.companyA }).mockReturnValue(null)
    const error = await addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false }).catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 409, code: 'CELULAR_TAKEN_COMPANY', message: 'Este celular já está cadastrado em outro cliente da empresa' })
    // Só o campo, sem os nomes do contato e do cliente fora do escopo.
    expect((error as { details?: unknown }).details).toEqual({ fieldErrors: [{ field: 'celular', reason: 'Este celular já está cadastrado em outro cliente da empresa' }] })
  })

  it('cadastro de cliente: o erro vai para o celular do contato certo (contatos.<n>.celular, #157)', async () => {
    mocks.contact.findOne.mockImplementation((filter: { celular?: string; clientId?: unknown }) =>
      filter.celular === '5541999990000' && typeof filter.clientId === 'object' && filter.clientId && '$type' in filter.clientId ? owner : null,
    )
    const contatos = [
      { nome: 'Ana', cargo: '', celular: '5541999990001', principal: true },
      { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false },
    ]
    await expect(createClient(companyCtx(['gerente']), { ...input, contatos })).rejects.toMatchObject({
      status: 409,
      code: 'CELULAR_TAKEN_COMPANY',
      details: { fieldErrors: [{ field: 'contatos.1.celular', reason: 'Este celular já é do contato João Compras, do cliente Transportes Exemplo' }] },
    })
    expect(mocks.client.save).not.toHaveBeenCalled()
  })

  it('celular de contato não identificado (chegou pelo WhatsApp): vincula ao cliente e grava nome e cargo', async () => {
    const unidentified = { _id: 'd2222222222222222222222d', companyId: IDS.companyA, clientId: null, nome: '+55 41 99999-0000', celular: '5541999990000', whatsappValido: true }
    mocks.contact.findOne.mockImplementation(contactsBy({ unidentified }))
    const result = await addContactDetailed(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Maria', cargo: 'Compras', celular: '5541999990000', principal: false })
    expect(mocks.linkContact).toHaveBeenCalledWith(expect.anything(), unidentified._id, { clientId: 'c0000000000000000000000c' })
    expect(mocks.contact.updateOne).toHaveBeenCalledWith({ _id: unidentified._id, companyId: IDS.companyA }, expect.objectContaining({ $set: { nome: 'Maria', cargo: 'Compras' } }))
    expect(result).toMatchObject({ contactId: unidentified._id, vinculado: true })
    expect(mocks.contact.save).not.toHaveBeenCalled()
  })

  it('Nova conversa só aceita celular de WhatsApp (fixo → 422), na rota e no serviço', async () => {
    await expect(addContactDetailed(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Recepção', cargo: '', celular: null, telefone: '554533334444', principal: false }, { exigirWhatsapp: true })).rejects.toMatchObject({
      status: 422,
      code: 'NOT_WHATSAPP',
    })
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const req = (body: unknown) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) })
    const routeParams = { params: Promise.resolve({ slug: 'acme', id: 'c0000000000000000000000c' }) }
    const res = await newNumberRoute(req({ nome: 'Recepção', celular: '(45) 3333-4444' }), routeParams)
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('É um telefone fixo')

    mocks.contact.exists.mockResolvedValue(null)
    const okRes = await newNumberRoute(req({ nome: 'Maria', celular: '(41) 99999-0000' }), routeParams)
    expect(okRes.status).toBe(201)
    expect((await okRes.json()).data).toEqual({ contactId: 'd0000000000000000000000d', vinculado: false })
  })

  it('"+ Novo número" sem clients.edit → 403; slug sem acesso → 404', async () => {
    const routeParams = { params: Promise.resolve({ slug: 'acme', id: 'c0000000000000000000000c' }) }
    const req = () => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ nome: 'Maria', celular: '41999990000' }) })
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await newNumberRoute(req(), routeParams)).status).toBe(403)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await newNumberRoute(req(), routeParams)).status).toBe(404)
    expect(mocks.contact.save).not.toHaveBeenCalled()
  })
})

describe('contatos da fonte dona (ERP/API)', () => {
  const ERP = 'ffffffffffffffffffffff01'
  const fromSource = { _id: 'd0000000000000000000000d', companyId: IDS.companyA, clientId: 'c0000000000000000000000c', nome: 'TRANSPORTES', cargo: '', celular: '5545999887766', telefone: '554533334444', principal: true, origem: 'fonte', fonteId: ERP, arquivadoEm: null }

  it('nome e cargo editáveis; celular ou fixo diferentes → 409 SOURCE_MANAGED', async () => {
    mocks.contact.findOne.mockReturnValue(fromSource)
    await updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id, { nome: 'Compras', cargo: 'Comprador' })
    expect(mocks.contact.updateOne).toHaveBeenCalledWith({ _id: fromSource._id }, expect.objectContaining({ $set: { nome: 'Compras', cargo: 'Comprador' } }))
    await expect(updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id, { celular: '5545988887777' })).rejects.toMatchObject({ status: 409, code: 'SOURCE_MANAGED' })
    await expect(updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id, { telefone: null })).rejects.toMatchObject({ status: 409, code: 'SOURCE_MANAGED' })
  })

  it('fonte trocada: o contato da fonte antiga volta a ser editável', async () => {
    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff02', conector: 'api', nome: 'API de entrada' })
    mocks.contact.findOne.mockReturnValue(fromSource)
    await updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id, { telefone: null })
    expect(mocks.contact.updateOne).toHaveBeenCalledWith({ _id: fromSource._id }, expect.objectContaining({ $set: { telefone: null } }))
  })

  it('remover contato da fonte ARQUIVA (não apaga) e passa o principal adiante; contato do CRM continua sendo apagado', async () => {
    const deleteOne = vi.fn()
    Object.assign(await import('@/lib/db/models/Contact').then((m) => m.Contact), { deleteOne })
    mocks.contact.findOne.mockReturnValue(fromSource)
    await removeContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id)
    expect(deleteOne).not.toHaveBeenCalled()
    expect(mocks.contact.updateOne).toHaveBeenCalledWith({ _id: fromSource._id }, expect.objectContaining({ $set: { arquivadoEm: expect.any(Date), principal: false } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Contato', acao: 'ATUALIZAR', antes: { arquivadoEm: null } }))

    mocks.contact.findOne.mockReturnValue({ ...fromSource, origem: 'cadastro', fonteId: null, principal: false })
    await removeContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id)
    expect(deleteOne).toHaveBeenCalledWith({ _id: fromSource._id })
  })

  it('cadastrar de novo o celular de um contato arquivado o restaura, sem duplicar', async () => {
    // 1º: o arquivado do próprio cliente; depois, nenhum contato de outro cliente nem não identificado.
    mocks.contact.findOne.mockReturnValueOnce({ ...fromSource, principal: false, arquivadoEm: new Date('2026-10-01T10:00:00Z') }).mockReturnValue(null)
    mocks.contact.exists.mockResolvedValue({ _id: 'outro' })
    await addContact(companyCtx(['gerente']), 'c0000000000000000000000c', { nome: 'Compras', cargo: '', celular: '5545999887766', principal: false })
    expect(mocks.contact.save).not.toHaveBeenCalled()
    expect(mocks.contact.updateOne).toHaveBeenCalledWith({ _id: fromSource._id }, expect.objectContaining({ $set: { arquivadoEm: null, nome: 'Compras', cargo: '', principal: false } }))
  })

  it('a ficha e a lista de contatos ignoram os arquivados', async () => {
    mocks.contact.findOne.mockReturnValue(fromSource)
    await updateContact(companyCtx(['gerente']), 'c0000000000000000000000c', fromSource._id, { cargo: 'Comprador' })
    expect(mocks.contact.findOne).toHaveBeenCalledWith(expect.objectContaining({ _id: fromSource._id, arquivadoEm: null }))
    expect(mocks.contact.find).toHaveBeenCalledWith(expect.objectContaining({ clientId: expect.anything(), arquivadoEm: null }))
  })
})

describe('contato principal no card do funil (ZC-46): client-updated', () => {
  const CLIENT = 'c0000000000000000000000c'
  const ERP = 'ffffffffffffffffffffff01'
  const published = () => mocks.publish.mock.calls.map(([event]) => event).filter((event) => event.event === 'client-updated')
  const contato = (over: Record<string, unknown> = {}) => ({ _id: 'd0000000000000000000000d', companyId: IDS.companyA, clientId: CLIENT, nome: 'Maria', cargo: '', celular: '5545999887766', telefone: null, principal: false, origem: 'cadastro', fonteId: null, arquivadoEm: null, ...over })
  const deleteOne = vi.fn()

  beforeEach(async () => {
    mocks.client.findOne.mockReturnValue({ ...input, _id: CLIENT, companyId: IDS.companyA, filialId: IDS.branch1 })
    mocks.contact.findOne.mockReset().mockReturnValue(null)
    mocks.contact.exists.mockReset().mockResolvedValue(null)
    mocks.contact.save.mockReset().mockResolvedValue(undefined)
    Object.assign(await import('@/lib/db/models/Contact').then((m) => m.Contact), { deleteOne })
  })

  it('adicionar: o primeiro contato (vira principal) publica; contato comum de quem já tem principal, não', async () => {
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false })
    expect(published()).toEqual([expect.objectContaining({ companyId: IDS.companyA, filialId: IDS.branch1, payload: { clientId: CLIENT } })])

    mocks.publish.mockClear()
    mocks.contact.exists.mockResolvedValue({ _id: 'outro' })
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'João', cargo: '', celular: '5541988887777', principal: false })
    expect(published()).toHaveLength(0)
  })

  it('vincular número não identificado: publica só quando ele vira o principal', async () => {
    const unidentified = { _id: 'd2222222222222222222222d', companyId: IDS.companyA, clientId: null, nome: '+55 41 99999-0000', celular: '5541999990000', filialId: IDS.branch1 }
    mocks.contact.findOne.mockImplementation((filter: { clientId?: unknown }) => (filter.clientId === null ? unidentified : null))
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'Maria', cargo: '', celular: '5541999990000', principal: false })
    expect(published()).toHaveLength(0)
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'Maria', cargo: '', celular: '5541999990000', principal: true })
    expect(published()).toEqual([expect.objectContaining({ payload: { clientId: CLIENT } })])
  })

  it('editar: promover a principal publica; mudar só o cargo do principal, não', async () => {
    mocks.contact.findOne.mockReturnValue(contato())
    await updateContact(companyCtx(['gerente']), CLIENT, 'd0000000000000000000000d', { principal: true })
    expect(published()).toHaveLength(1)

    mocks.publish.mockClear()
    mocks.contact.findOne.mockReturnValue(contato({ principal: true }))
    await updateContact(companyCtx(['gerente']), CLIENT, 'd0000000000000000000000d', { cargo: 'Compras' })
    expect(published()).toHaveLength(0)
  })

  it('remover o principal publica, ao arquivar (contato da fonte) e ao excluir; remover contato comum, não', async () => {
    mocks.contact.findOne.mockReturnValue(contato({ principal: true, origem: 'fonte', fonteId: ERP }))
    await removeContact(companyCtx(['gerente']), CLIENT, 'd0000000000000000000000d')
    expect(deleteOne).not.toHaveBeenCalled()
    expect(published()).toEqual([expect.objectContaining({ payload: { clientId: CLIENT } })])

    mocks.publish.mockClear()
    mocks.contact.findOne.mockReturnValue(contato({ principal: true }))
    await removeContact(companyCtx(['gerente']), CLIENT, 'd0000000000000000000000d')
    expect(deleteOne).toHaveBeenCalled()
    expect(published()).toHaveLength(1)

    mocks.publish.mockClear()
    mocks.contact.findOne.mockReturnValue(contato({ principal: false }))
    await removeContact(companyCtx(['gerente']), CLIENT, 'd0000000000000000000000d')
    expect(published()).toHaveLength(0)
  })

  it('restaurar o arquivado publica quando ele volta como principal; restaurado comum, não', async () => {
    const archived = contato({ arquivadoEm: new Date('2026-10-01T10:00:00Z') })
    mocks.contact.findOne.mockReturnValueOnce(archived).mockReturnValue(null)
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'Maria', cargo: '', celular: '5545999887766', principal: false })
    expect(mocks.contact.save).not.toHaveBeenCalled()
    expect(published()).toHaveLength(1)

    mocks.publish.mockClear()
    mocks.contact.findOne.mockReturnValueOnce(archived).mockReturnValue(null)
    mocks.contact.exists.mockResolvedValue({ _id: 'outro' })
    await addContactDetailed(companyCtx(['gerente']), CLIENT, { nome: 'Maria', cargo: '', celular: '5545999887766', principal: false })
    expect(published()).toHaveLength(0)
  })
})

describe('período da última compra', () => {
  const filterOf = (call = 0) => JSON.stringify(mocks.client.countDocuments.mock.calls[call]![0])

  it('de/até inclusivos em ultimaCompraEm; quem não tem compra fica de fora; combina com a situação', async () => {
    await listClients(companyCtx(['gerente']), { limit: 50, compraDe: '2025-01-01', compraAte: '2025-06-30', compras: ['inativo'] })
    expect(filterOf()).toContain('{"ultimaCompraEm":{"$ne":null,"$gte":"2025-01-01T00:00:00.000Z","$lt":"2025-07-01T00:00:00.000Z"}}')
    expect(filterOf()).toContain('{"$or":[{"ultimaCompraEm":{"$lt"')
  })

  it('uma ponta só = limite aberto; sem período, nada muda', async () => {
    await listClients(companyCtx(['gerente']), { limit: 50, compraAte: '2025-03-31' })
    expect(filterOf(0)).toContain('{"ultimaCompraEm":{"$ne":null,"$lt":"2025-04-01T00:00:00.000Z"}}')
    await listClients(companyCtx(['gerente']), { limit: 50 })
    expect(filterOf(1)).not.toContain('ultimaCompraEm')
  })

  it('GET com data inválida ou início depois do fim → 400', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    for (const query of ['compraDe=2025-02-30', 'compraDe=2025-06-01&compraAte=2025-01-01']) {
      const res = await listRoute(new NextRequest(`http://x/api/acme/clients?${query}`), params())
      expect(res.status).toBe(400)
    }
  })
})

describe('exportar clientes', () => {
  const client = (id: string, documento: string, razaoSocial: string, extra: Record<string, unknown> = {}) => ({ ...input, _id: id, companyId: IDS.companyA, documento, razaoSocial, ...extra })
  const exportReq = (body: unknown, slug = 'acme') => exportRoute(new NextRequest(`http://x/api/${slug}/clients/export`, { method: 'POST', body: JSON.stringify(body) }), params(slug))
  const readSheet = async (res: Response) => XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' })
  const filtro = { tipo: 'filtro', filtros: { compraAte: '2025-03-31' } }

  beforeEach(() => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.client.countDocuments.mockResolvedValue(2)
    mocks.client.find.mockReturnValue([client('c0000000000000000000000a', '11222333000181', 'Alfa Transportes', { email: 'compras@alfa.test' }), client('c0000000000000000000000b', '52998224725', 'Beta Silva')])
  })

  it('slug sem acesso → 404; sem clients.export (Vendedor de fábrica) → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await exportReq({ formato: 'completa', selecao: filtro }, 'nao-existe')).status).toBe(404)
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await exportReq({ formato: 'completa', selecao: filtro })).status).toBe(403)
    expect(mocks.client.find).not.toHaveBeenCalled()
  })

  it('lista para campanha: o cabeçalho do modelo da campanha, lido pelo mesmo leitor da lista importada; auditada', async () => {
    const res = await exportReq({ formato: 'campanha', selecao: filtro })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-disposition')).toMatch(/lista-campanha-.+\.xlsx/)
    const workbook = await readSheet(res)
    const [header] = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[workbook.SheetNames[0]!]!, { header: 1 })
    expect(header).toEqual([AUDIENCE_LIST_HEADERS.documento, AUDIENCE_LIST_HEADERS.cliente])
    expect(sheetToRows(workbook).map(documentFromRow)).toEqual(['11.222.333/0001-81', '529.982.247-25'])
    // O filtro da tela é refeito no servidor (período incluso).
    expect(JSON.stringify(mocks.client.countDocuments.mock.calls[0]![0])).toContain('"$lt":"2025-04-01T00:00:00.000Z"')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'Cliente', acao: 'EXPORTAR', depois: { formato: 'campanha', total: 2, selecao: 'filtro' } }))
  })

  it('cliente sem documento (ZC-43): sai na lista para campanha com o documento vazio e na planilha completa com a célula vazia', async () => {
    mocks.client.find.mockReturnValue([client('c0000000000000000000000a', '11222333000181', 'Alfa Transportes'), client('c0000000000000000000000b', null as never, 'Padaria Sem CNPJ', { tipoPessoa: 'pj' })])
    const campanha = XLSX.utils.sheet_to_json<string[]>((await readSheet(await exportReq({ formato: 'campanha', selecao: filtro }))).Sheets.Lista!, { header: 1, defval: '' })
    expect(campanha.slice(1)).toEqual([['11.222.333/0001-81', 'Alfa Transportes'], ['', 'Padaria Sem CNPJ']])

    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const completa = XLSX.utils.sheet_to_json<string[]>((await readSheet(await exportReq({ formato: 'completa', selecao: filtro }))).Sheets.Clientes!, { header: 1, defval: '' })
    expect(completa[2]!.slice(0, 3)).toEqual(['', 'PJ', 'Padaria Sem CNPJ'])
  })

  it('planilha completa (Diretoria): cadastro e só os campos personalizados que a pessoa vê', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    mocks.customFields.mockResolvedValue([
      { chave: 'frota', rotulo: 'Frota', tipo: 'numero', opcoes: [], permissao: null, usos: { lista: false, filtro: false } },
      { chave: 'limite', rotulo: 'Limite de crédito', tipo: 'numero', opcoes: [], permissao: 'clients.credit.view', usos: { lista: false, filtro: false } },
    ])
    mocks.client.find.mockReturnValue([client('c0000000000000000000000a', '11222333000181', 'Alfa Transportes', { email: 'compras@alfa.test', campos: { frota: 12, limite: 5000 } })])
    const res = await exportReq({ formato: 'completa', selecao: filtro })
    expect(res.status).toBe(200)
    const [row] = sheetToRows(await readSheet(res))
    expect(row).toMatchObject({ cnpj_cpf: '11.222.333/0001-81', razao_social: 'Alfa Transportes', e_mail: 'compras@alfa.test', vendedor: 'Bolsão', frota: '12' })
    expect(Object.keys(row!)).not.toContain('limite_de_credito')
  })

  it('selecionados: só os ids marcados que ainda estão no escopo de quem exporta', async () => {
    // Vendedor com a chave dada pela empresa: os marcados passam pelo escopo da carteira.
    const ctx = companyCtx(['vendedor'])
    mocks.requireCompany.mockResolvedValue({ ...ctx, can: (key: string) => key === 'clients.export' || ctx.can(key) })
    mocks.client.countDocuments.mockResolvedValue(1)
    const res = await exportReq({ formato: 'campanha', selecao: { tipo: 'ids', ids: ['c0000000000000000000000a'] } })
    expect(res.status).toBe(200)
    const filter = JSON.stringify(mocks.client.countDocuments.mock.calls[0]![0])
    expect(filter).toContain('"_id":{"$in":["c0000000000000000000000a"]}')
    expect(filter).toContain(`"vendedorId":{"$in":["${IDS.user}"]}`)
  })

  it('lista para campanha acima de 5.000 clientes → 409 com o limite; nenhum cliente → 409', async () => {
    mocks.client.countDocuments.mockResolvedValue(5001)
    const tooBig = await exportReq({ formato: 'campanha', selecao: filtro })
    expect(tooBig.status).toBe(409)
    expect(await tooBig.json()).toMatchObject({ success: false, error: expect.stringContaining('5.000') })
    mocks.client.countDocuments.mockResolvedValue(0)
    expect((await exportReq({ formato: 'completa', selecao: filtro })).status).toBe(409)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })
})
