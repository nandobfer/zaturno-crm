import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  productFind: vi.fn(),
  productFindOne: vi.fn(),
  productUpdate: vi.fn(),
  productUpdateOne: vi.fn(),
  productDelete: vi.fn(),
  productSave: vi.fn(),
  saved: [] as Array<Record<string, unknown>>,
  offerFind: vi.fn(),
  offerCount: vi.fn(),
  upload: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  fields: vi.fn(),
  campaignStock: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }), logger: { warn: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.upload, getFileUrl: async (key: string) => `https://s3/${key}` }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))
vi.mock('@/features/stock/services/stock-service', () => ({ branchStock: async () => ({ ativo: false, saldos: {}, filiais: [] }), campaignBranchStock: mocks.campaignStock }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getVisibleCustomFields: async () => mocks.fields(), getActiveCustomFields: async () => mocks.fields() }))
vi.mock('@/lib/db/models/Offer', () => ({ Offer: { find: (...a: unknown[]) => chain(mocks.offerFind(...a)), countDocuments: mocks.offerCount } }))
vi.mock('@/lib/db/models/Product', () => {
  function Product(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: PRODUCT })
    mocks.saved.push(this)
  }
  Product.prototype.set = vi.fn()
  Product.prototype.save = function () {
    return mocks.productSave(this)
  }
  Object.assign(Product, {
    find: (...a: unknown[]) => chain(mocks.productFind(...a)),
    findOne: (...a: unknown[]) => chain(mocks.productFindOne(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.productUpdate(...a)),
    updateOne: mocks.productUpdateOne,
    deleteOne: mocks.productDelete,
    distinct: vi.fn(async (field: string) => (field === 'precos.uf' ? ['SC', '*', 'PR'] : ['Pneus', '', 'Óleos'])),
  })
  return { Product }
})

const PRODUCT = 'd0000000000000000000000d'

import { GET as listRoute, POST as createRoute } from '@/app/api/[slug]/products/route'
import { DELETE as deleteRoute, GET as getRoute, PUT as updateRoute } from '@/app/api/[slug]/products/[id]/route'
import { POST as imageRoute } from '@/app/api/[slug]/products/[id]/image/route'
import { GET as optionsRoute } from '@/app/api/[slug]/products/options/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'
import { basePrices } from '../../helpers/product-prices'

const product = (over: Record<string, unknown> = {}) => ({
  _id: PRODUCT,
  companyId: IDS.companyA,
  sku: 'SKU-1',
  nome: 'Pneu radial',
  descricao: 'Para carga',
  categoria: 'Pneus',
  unidade: 'un',
  precos: basePrices(100),
  imagem: null,
  ativo: true,
  ...over,
})
const input = (over: Record<string, unknown> = {}) => ({ sku: 'sku-1', nome: 'Pneu radial', descricao: '', categoria: 'Pneus', unidade: 'un', preco: 100, ativo: true, ...over })
const params = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: 'acme', ...extra }) })
const json = (method: string, data: unknown) => new NextRequest('http://x', { method, body: JSON.stringify(data) })
const now = Date.now()
const vigencia = { inicio: new Date(now - 86_400_000), fim: new Date(now + 86_400_000) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.saved = []
  mocks.productFind.mockReturnValue([product()])
  mocks.productFindOne.mockReturnValue(product())
  mocks.productUpdate.mockImplementation((_f: unknown, update: { $set: Record<string, unknown> }) => ({ ...product(), ...update.$set }))
  mocks.offerFind.mockReturnValue([])
  mocks.offerCount.mockResolvedValue(0)
  mocks.productSave.mockResolvedValue(undefined)
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.fields.mockReturnValue([])
})

describe('GET /api/{slug}/products', () => {
  it('lista da empresa com categorias e a oferta vigente de menor preço', async () => {
    mocks.offerFind.mockReturnValue([
      { _id: 'o1', nome: 'Promo A', ativa: true, vigencia, itens: [{ productId: PRODUCT, desconto: { tipo: 'percentual', valor: 10 } }] },
      { _id: 'o2', nome: 'Promo B', ativa: true, vigencia, itens: [{ productId: PRODUCT, desconto: { tipo: 'preco_fixo', valor: 80 } }] },
      { _id: 'o3', nome: 'Inativa', ativa: false, vigencia, itens: [{ productId: PRODUCT, desconto: { tipo: 'preco_fixo', valor: 1 } }] },
    ])
    const res = await listRoute(new NextRequest('http://x/api/acme/products?categoria=Pneus&situacao=ativo'), params())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(mocks.productFind.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA, categoria: { $in: ['Pneus'] }, ativo: true })
    expect(data.categorias).toEqual(['Óleos', 'Pneus'])
    expect(data.items[0]).toMatchObject({ sku: 'SKU-1', ofertas: 3, ofertaVigente: { nome: 'Promo B', preco: 80, situacao: 'vigente' } })
  })

  it('"com oferta vigente" e busca sem acento por nome ou SKU', async () => {
    mocks.productFind.mockReturnValue([product(), product({ _id: 'd2', sku: 'OLEO-1', nome: 'Óleo' })])
    const { data } = await (await listRoute(new NextRequest('http://x/api/acme/products?busca=oleo'), params())).json()
    expect(data.items.map((item: { sku: string }) => item.sku)).toEqual(['OLEO-1'])
    const vigentes = await (await listRoute(new NextRequest('http://x/api/acme/products?oferta=vigente'), params())).json()
    expect(vigentes.data.items).toEqual([])
  })

  it('slug inexistente → 404; sem products.view → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await listRoute(new NextRequest('http://x/api/nada/products'), params())).status).toBe(404)
    const semProdutos = companyCtx(['vendedor'])
    semProdutos.can = () => false
    mocks.requireCompany.mockResolvedValueOnce(semProdutos)
    expect((await listRoute(new NextRequest('http://x/api/acme/products'), params())).status).toBe(403)
  })
})

describe('estoque no seletor de produtos da campanha (issue #153)', () => {
  const id = (n: number) => n.toString(16).padStart(24, '0')
  const catalog = Array.from({ length: 250 }, (_, n) => product({ _id: id(n + 1), sku: `SKU-${n + 1}`, nome: `Produto ${String(n + 1).padStart(3, '0')}` }))
  const aviso = { selo: 'sem_estoque', mensagem: 'Produto 230 está sem estoque em 1 das filiais escolhidas.' }

  beforeEach(() => {
    mocks.productFind.mockReturnValue(catalog)
    mocks.campaignStock.mockImplementation(async (_ctx: unknown, _filiais: unknown, products: Array<{ _id: string }>) => ({
      ativo: true,
      saldos: new Map(products.map((item) => [String(item._id), item._id === id(230) ? { disponivel: 4, temEstoque: true, aviso } : { disponivel: 0, temEstoque: false, aviso: null }])),
    }))
  })

  it('regressão: "Com estoque" é aplicado no servidor sobre o catálogo inteiro e acha o produto depois do 200º', async () => {
    const { data } = await (await listRoute(new NextRequest('http://x/api/acme/products?situacao=ativo&estoqueFiliais=todas&comEstoque=sim'), params())).json()
    // O estoque é lido para os 250 produtos (sem o limite de 200 ids do /stock/lookup), em todas as filiais.
    expect(mocks.campaignStock.mock.calls[0]![1]).toBeNull()
    expect(mocks.campaignStock.mock.calls[0]![2]).toHaveLength(250)
    expect(data.items.map((item: { sku: string }) => item.sku)).toEqual(['SKU-230'])
    expect(data.items[0].estoqueCampanha).toEqual({ disponivel: 4, aviso })
    expect(data.estoqueCampanha).toEqual({ erro: false })
  })

  it('escolhidos pelos ids (fora dos 200 primeiros) vêm com o aviso nas filiais do segmento', async () => {
    const filiais = [id(900), id(901)]
    const { data } = await (await listRoute(new NextRequest(`http://x/api/acme/products?ids=${id(230)},${id(240)}&estoqueFiliais=${filiais.join(',')}`), params())).json()
    expect(mocks.productFind.mock.calls[0]![0]._id.$in.map(String)).toEqual([id(230), id(240)])
    expect(mocks.campaignStock.mock.calls[0]![1]).toEqual(filiais)
    expect(data.items.find((item: { sku: string }) => item.sku === 'SKU-230').estoqueCampanha.aviso).toEqual(aviso)
  })

  it('falha no estoque não derruba a lista: volta erro e "Com estoque" não filtra; sem stock.view nada de estoque', async () => {
    mocks.campaignStock.mockRejectedValueOnce(new Error('mongo fora'))
    const res = await listRoute(new NextRequest('http://x/api/acme/products?estoqueFiliais=todas&comEstoque=sim'), params())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.estoqueCampanha).toEqual({ erro: true })
    expect(data.items).toHaveLength(250)
    expect(data.items[0]).not.toHaveProperty('estoqueCampanha')

    const semEstoque = companyCtx(['admin'])
    semEstoque.can = (permission: string) => permission !== 'stock.view'
    mocks.requireCompany.mockResolvedValueOnce(semEstoque)
    mocks.campaignStock.mockClear()
    const sem = await (await listRoute(new NextRequest('http://x/api/acme/products?estoqueFiliais=todas&comEstoque=sim'), params())).json()
    expect(mocks.campaignStock).not.toHaveBeenCalled()
    expect(sem.data.estoqueCampanha).toBeNull()
  })

  it('filial com id inválido → 400; slug inexistente → 404', async () => {
    expect((await listRoute(new NextRequest('http://x/api/acme/products?estoqueFiliais=abc'), params())).status).toBe(400)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await listRoute(new NextRequest('http://x/api/nada/products?estoqueFiliais=todas'), params())).status).toBe(404)
  })
})

describe('cadastro de produto', () => {
  it('cria com SKU em maiúsculas, audita e avisa em tempo real', async () => {
    const res = await createRoute(json('POST', input()), params())
    expect(res.status).toBe(201)
    expect(mocks.saved[0]).toMatchObject({ sku: 'SKU-1', companyId: IDS.companyA, precos: [expect.objectContaining({ uf: '*', valores: { a_vista: 100 } })], origem: { tipo: 'manual' } })
    expect(mocks.saved[0]).not.toHaveProperty('preco')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Produto', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, 'products-updated', { productId: PRODUCT })
  })

  it('SKU repetido → 409; payload inválido → 400 com mensagem pt-BR', async () => {
    mocks.productSave.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }))
    const dup = await createRoute(json('POST', input()), params())
    expect(dup.status).toBe(409)
    const body = await dup.json()
    expect(body.code).toBe('SKU_TAKEN')
    // O erro aponta o campo: a tela mostra a mensagem abaixo do SKU, sem toast (#76).
    expect(body.details).toEqual({ fieldErrors: [{ field: 'sku', reason: body.error }] })
    expect(body.error).toMatch(/^Já existe um produto com o SKU /)
    const invalid = await createRoute(json('POST', input({ sku: 'A B', preco: -1 })), params())
    expect(invalid.status).toBe(400)
  })

  it('editar audita só o que mudou; sem products.edit → 403', async () => {
    const res = await updateRoute(json('PUT', input({ preco: 120, descricao: 'Para carga' })), params({ id: PRODUCT }))
    expect(res.status).toBe(200)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { preco: 100 }, depois: { preco: 120 } }))
    const { $set } = mocks.productUpdate.mock.calls[0]![1] as { $set: Record<string, unknown> }
    // Histórico: o preço antigo continua na lista; a origem não muda pela tela.
    expect($set.precos).toEqual([expect.objectContaining({ valores: { a_vista: 100 } }), expect.objectContaining({ valores: { a_vista: 120 } })])
    expect($set).not.toHaveProperty('origem')
    expect($set).not.toHaveProperty('preco')
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await updateRoute(json('PUT', input()), params({ id: PRODUCT }))).status).toBe(403)
  })

  it('preço vazio (null) só no inativo: não grava preço (continua sem preço, não vira grátis); no ativo → 400 (ZC-35)', async () => {
    mocks.productFindOne.mockReturnValue(product({ ativo: false, precos: [] }))
    const res = await updateRoute(json('PUT', input({ preco: null, ativo: false, nome: 'Pneu revisado' })), params({ id: PRODUCT }))
    expect(res.status).toBe(200)
    const { $set } = mocks.productUpdate.mock.calls[0]![1] as { $set: Record<string, unknown> }
    expect($set.precos).toEqual([])
    expect((await res.json()).data.precoUf.valor).toBeNull()

    await createRoute(json('POST', input({ preco: null, ativo: false })), params())
    expect(mocks.saved[0]).toMatchObject({ precos: [] })

    const ativo = await updateRoute(json('PUT', input({ preco: null, ativo: true })), params({ id: PRODUCT }))
    expect(ativo.status).toBe(400)
    expect(JSON.stringify(await ativo.json())).toContain('Informe o preço do produto ativo (R$ 0,00 = grátis)')
  })

  it('produto de outra empresa ou inexistente → 404 (filtro pela empresa da URL)', async () => {
    mocks.productFindOne.mockReturnValue(null)
    expect((await getRoute(new NextRequest('http://x'), params({ id: PRODUCT }))).status).toBe(404)
  })

  it('produto em oferta não é excluído (409); sem oferta, exclui e audita', async () => {
    mocks.offerCount.mockResolvedValueOnce(2)
    const blocked = await deleteRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: PRODUCT }))
    expect(blocked.status).toBe(409)
    expect((await blocked.json()).code).toBe('PRODUCT_IN_USE')
    expect(mocks.productDelete).not.toHaveBeenCalled()
    expect((await deleteRoute(new NextRequest('http://x', { method: 'DELETE' }), params({ id: PRODUCT }))).status).toBe(200)
    expect(mocks.productDelete).toHaveBeenCalledWith({ _id: PRODUCT, companyId: IDS.companyA })
  })
})

describe('imagem e busca leve', () => {
  const upload = (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return new NextRequest('http://x', { method: 'POST', body: form })
  }

  it('envia a imagem para o S3 com a chave da empresa; formato inválido → 400', async () => {
    const res = await imageRoute(upload(new File(['x'], 'foto.png', { type: 'image/png' })), params({ id: PRODUCT }))
    expect(res.status).toBe(200)
    expect(mocks.upload.mock.calls[0]![0]).toMatch(new RegExp(`^companies/${IDS.companyA}/products/${PRODUCT}/imagem-\\d+\\.png$`))
    const bad = await imageRoute(upload(new File(['x'], 'doc.pdf', { type: 'application/pdf' })), params({ id: PRODUCT }))
    expect(bad.status).toBe(400)
  })

  it('opções: busca por nome ou SKU, disponível para quem vê ofertas', async () => {
    mocks.productFind.mockReturnValue([product(), product({ _id: 'd2', sku: 'OLEO-1', nome: 'Óleo' })])
    const ctx = companyCtx(['vendedor'])
    ctx.can = (key: string) => key === 'offers.view'
    mocks.requireCompany.mockResolvedValue(ctx)
    const { data } = await (await optionsRoute(new NextRequest('http://x/api/acme/products/options?busca=sku-1'), params())).json()
    expect(data).toEqual([expect.objectContaining({ sku: 'SKU-1', preco: 100, ativo: true })])
  })

  it('opções também para quem vê as carteiras (filtro "Comprou o produto"); sem nenhuma das permissões → 403', async () => {
    mocks.productFind.mockReturnValue([product()])
    const ctx = companyCtx(['vendedor'])
    ctx.can = (key: string) => key === 'portfolios.view'
    mocks.requireCompany.mockResolvedValue(ctx)
    expect((await optionsRoute(new NextRequest('http://x/api/acme/products/options?busca=sku-1'), params())).status).toBe(200)
    const none = companyCtx(['vendedor'])
    none.can = () => false
    mocks.requireCompany.mockResolvedValue(none)
    expect((await optionsRoute(new NextRequest('http://x/api/acme/products/options?busca=sku-1'), params())).status).toBe(403)
  })

  it('opções seguem a regra única de busca: sem acento, e com 1 caractere só no nome (#74)', async () => {
    mocks.productFind.mockReturnValue([product(), product({ _id: 'd2', sku: 'OLEO-1', nome: 'Óleo' })])
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const options = async (busca: string) => (await (await optionsRoute(new NextRequest(`http://x/api/acme/products/options?busca=${busca}`), params())).json()).data
    expect(await options('oleo')).toEqual([expect.objectContaining({ sku: 'OLEO-1' })])
    // "1" está nos dois SKUs, mas com 1 caractere a busca é só no nome.
    expect(await options('1')).toEqual([])
  })
})

describe('listagem por UF, ordenação e campos (fase 6)', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
  const ARO = { chave: 'aro', rotulo: 'Aro', tipo: 'numero', opcoes: [], usos: { lista: true, filtro: true } }
  const list = async (query: string) => (await listRoute(new NextRequest(`http://x/api/acme/products?${query}`), params())).json()

  beforeEach(() => {
    mocks.productFind.mockReturnValue([
      product({ _id: 'p1', sku: 'A1', nome: 'Bravo', updatedAt: new Date('2026-10-01'), precos: [...basePrices(100), { uf: 'PR', vigenteDesde: day('2026-01-01'), valores: { a_vista: 150 }, importacaoId: null }] }),
      product({ _id: 'p2', sku: 'A10', nome: 'Alfa', updatedAt: new Date('2026-10-10'), precos: [...basePrices(120), { uf: 'PR', vigenteDesde: day('2099-11-01'), valores: { a_vista: 160 }, importacaoId: null }] }),
      product({ _id: 'p3', sku: 'A2', nome: 'Charlie', ativo: false, precos: basePrices(90) }),
    ])
  })

  it('preço da UF escolhida (com a de Todas as UFs quando a UF não tem preço) e o próximo preço agendado', async () => {
    const { data } = await list('uf=pr')
    const byId = Object.fromEntries(data.items.map((item: { id: string; precoUf: unknown }) => [item.id, item.precoUf]))
    expect(byId.p1).toEqual({ uf: 'PR', valor: 150, propria: true, proximo: null })
    expect(byId.p2).toEqual({ uf: 'PR', valor: 120, propria: false, proximo: { vigenteDesde: '2099-11-01', valor: 160 } })
    expect(data.ufs).toEqual(['PR', 'SC'])
  })

  it('ordenações (nome com ativos antes, preço da UF com sem preço por último, atualizados)', async () => {
    const ids = async (query: string) => (await list(query)).data.items.map((item: { id: string }) => item.id)
    expect(await ids('')).toEqual(['p2', 'p1', 'p3'])
    expect(await ids('uf=PR&ordem=preco_desc')).toEqual(['p1', 'p2', 'p3'])
    expect(await ids('ordem=preco_asc')).toEqual(['p3', 'p1', 'p2'])
    expect(await ids('ordem=atualizado')).toEqual(['p2', 'p1', 'p3'])
  })

  it('filtro por campo personalizado vai para o Mongo; campo sem "filtro" ou UF inválida → 400', async () => {
    mocks.fields.mockReturnValue([ARO])
    await list('campos=aro~fx~15~17')
    expect(mocks.productFind.mock.calls.at(-1)![0]).toMatchObject({ $and: [{ 'campos.aro': { $gte: 15, $lte: 17 } }] })
    mocks.fields.mockReturnValue([{ ...ARO, usos: { lista: true, filtro: false } }])
    const bad = await listRoute(new NextRequest('http://x/api/acme/products?campos=aro~fx~15~17'), params())
    expect(bad.status).toBe(400)
    expect((await bad.json()).code).toBe('INVALID_FIELD_FILTER')
    expect((await listRoute(new NextRequest('http://x/api/acme/products?uf=XX'), params())).status).toBe(400)
  })
})

describe('campos personalizados, origem e preços no DTO (fase 3)', () => {
  const ARO = { chave: 'aro', rotulo: 'Aro', tipo: 'numero', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios', permissao: null }

  it('cadastro grava os campos validados (número pt-BR) e o DTO só mostra os campos ativos', async () => {
    mocks.fields.mockReturnValue([ARO])
    mocks.productFindOne.mockReturnValue(product({ campos: { aro: 16, removido: 'x' } }))
    const res = await createRoute(json('POST', input({ campos: { aro: '16' } })), params())
    expect(res.status).toBe(201)
    expect(mocks.saved[0]).toMatchObject({ campos: { aro: 16 } })
    expect((await res.json()).data.campos).toEqual({ aro: 16 })
  })

  it('campo desconhecido → 422 com o motivo; editar grava só o que mudou e audita os campos', async () => {
    mocks.fields.mockReturnValue([ARO])
    const bad = await createRoute(json('POST', input({ campos: { cor: 'azul' } })), params())
    expect(bad.status).toBe(422)
    expect((await bad.json()).code).toBe('CUSTOM_FIELDS_INVALID')
    mocks.productFindOne.mockReturnValue(product({ campos: { aro: 16 } }))
    await updateRoute(json('PUT', input({ campos: { aro: 17 } })), params({ id: PRODUCT }))
    const { $set } = mocks.productUpdate.mock.calls[0]![1] as { $set: Record<string, unknown> }
    expect($set['campos.aro']).toBe(17)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: expect.objectContaining({ campos: { aro: 16 } }), depois: expect.objectContaining({ campos: { aro: 17 } }) }))
  })

  it('DTO traz a origem e os preços com a situação (vigente, agendado, anterior), Todas as UFs primeiro', async () => {
    const day = (value: string) => new Date(`${value}T00:00:00.000-03:00`)
    mocks.productFindOne.mockReturnValue(
      product({
        origem: { tipo: 'planilha', em: new Date('2026-10-01T12:00:00Z') },
        precos: [
          { uf: 'PR', vigenteDesde: day('2026-01-01'), valores: { a_vista: 1595 }, importacaoId: 'imp1' },
          { uf: '*', vigenteDesde: day('2026-01-01'), valores: { a_vista: 100 }, importacaoId: null },
          { uf: '*', vigenteDesde: day('2099-01-01'), valores: { a_vista: 130 }, importacaoId: null },
          { uf: '*', vigenteDesde: day('2025-01-01'), valores: { a_vista: 90 }, importacaoId: null },
        ],
      }),
    )
    const { data } = await (await getRoute(new NextRequest('http://x'), params({ id: PRODUCT }))).json()
    expect(data.origem).toEqual({ tipo: 'planilha', em: '2026-10-01T12:00:00.000Z' })
    expect(data.preco).toBe(100)
    expect(data.precos.map((item: { uf: string; vigenteDesde: string; situacao: string }) => `${item.uf} ${item.vigenteDesde} ${item.situacao}`)).toEqual([
      '* 2099-01-01 agendado',
      '* 2026-01-01 vigente',
      '* 2025-01-01 anterior',
      'PR 2026-01-01 vigente',
    ])
    expect(data.precos[3].importada).toBe(true)
  })
})
