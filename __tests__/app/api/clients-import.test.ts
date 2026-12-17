import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  existing: [] as Array<Record<string, unknown>>,
  clientBulk: vi.fn(),
  contactBulk: vi.fn(),
  contactFind: vi.fn((): unknown[] => []),
  recordAudit: vi.fn(),
  branches: [] as Array<Record<string, unknown>>,
  source: vi.fn(),
  fields: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/company-members', () => ({
  listCompanyMembers: vi.fn(async () => [{ id: '999999999999999999999999', nome: 'Vend', email: 'vend@acme.com', filiais: [] }]),
}))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: mocks.source }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: mocks.fields }))
vi.mock('@/lib/pusher/channels', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, publishCompanyEvent: mocks.publish }
})
vi.mock('@/lib/db/models/Branch', () => ({
  Branch: { find: () => chain(mocks.branches) },
}))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: { documento?: { $in: string[] } | null; razaoSocial?: { $in: string[] } }) =>
      chain(
        mocks.existing.filter((c) =>
          // Cliente sem documento, buscado pelo nome (ZC-43).
          filter.documento === null
            ? !c.documento && Boolean(filter.razaoSocial?.$in.includes(c.razaoSocial as string))
            : !filter.documento || filter.documento.$in.includes(c.documento as string),
        ),
      ),
    bulkWrite: mocks.clientBulk,
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: { bulkWrite: mocks.contactBulk, updateMany: vi.fn(), updateOne: vi.fn(), distinct: vi.fn(async () => []), findOne: () => chain(null), find: (...args: unknown[]) => chain(mocks.contactFind(...args)) },
}))

import { POST as validateRoute } from '@/app/api/[slug]/clients/import/validate/route'
import { POST as importRoute } from '@/app/api/[slug]/clients/import/route'
import { companyCtx, IDS } from '../../helpers/auth'
import { assertCanAdd, PlanLimitError } from '@/features/company-plan/services/plan-limits'

/** CPF fictício gerado em tempo de execução (nenhum documento válido fica no repositório). */
function fakeCpf(base: string): string {
  const digit = (digits: string, weight: number) => {
    const sum = [...digits].reduce((acc, d, i) => acc + Number(d) * (weight - i), 0)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  const d1 = digit(base, 10)
  return `${base}${d1}${digit(`${base}${d1}`, 11)}`
}
const CPF = fakeCpf('987654321')
const CPF_MASKED = CPF.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

const params = { params: Promise.resolve({ slug: 'acme' }) }
const request = (url: string, rows: unknown[]) => new NextRequest(url, { method: 'POST', body: JSON.stringify({ arquivoNome: 'clientes.xlsx', rows }) })
const row = (over: Record<string, unknown> = {}) => ({
  documento: '11.222.333/0001-81',
  razao_social: 'Transportes Exemplo',
  filial_codigo: 'CWB',
  contato_nome: 'Maria',
  contato_celular: '(41) 99999-0000',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.fields.mockResolvedValue([])
  mocks.existing = []
  mocks.branches = [{ _id: '111111111111111111111111', codigo: 'CWB' }, { _id: '222222222222222222222222', codigo: 'SP' }]
  // Simula o upsert: clientes novos passam a existir para a etapa dos contatos.
  mocks.clientBulk.mockImplementation(async (ops: Array<{ updateOne: { filter: { documento?: string; _id?: unknown }; update: { $set: { filialId: unknown } } } }>) => {
    for (const op of ops) {
      const { _id } = op.updateOne.filter
      if (_id) {
        if (!mocks.existing.some((c) => String(c._id) === String(_id))) mocks.existing.push({ _id, documento: null, filialId: op.updateOne.update.$set.filialId })
        continue
      }
      if (!mocks.existing.some((c) => c.documento === op.updateOne.filter.documento)) {
        mocks.existing.push({ _id: `new-${op.updateOne.filter.documento}`, documento: op.updateOne.filter.documento, filialId: op.updateOne.update.$set.filialId })
      }
    }
  })
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1, IDS.branch2]))
  mocks.source.mockResolvedValue(null)
})

describe('POST /api/{slug}/clients/import/validate', () => {
  it('classifica cada linha como nova, atualização ou erro com motivo', async () => {
    mocks.existing = [{ _id: 'c1', documento: '11444777000161', filialId: IDS.branch1, vendedorId: null }]
    const res = await validateRoute(
      request('http://x/api/acme/clients/import/validate', [
        row(),
        row({ documento: '11.444.777/0001-61', razao_social: 'Já Cadastrado', contato_celular: '41988887777' }),
        row({ documento: '123' }),
        row({ documento: CPF, razao_social: 'Pessoa', filial_codigo: 'XYZ' }),
        row({ documento: '11.222.333/0001-81', contato_celular: '(41) 99999-0000' }),
        row({ documento: '08.070.508/0001-78', razao_social: 'Outro', contato_celular: '12345' }),
      ]),
      params,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string }) => r.status)).toEqual(['nova', 'atualizacao', 'erro', 'erro', 'erro', 'erro'])
    expect(data.rows[2].motivo).toContain('Documento')
    expect(data.rows[3].motivo).toContain('Filial "XYZ" inexistente')
    expect(data.rows[4].motivo).toContain('repetido na planilha')
    expect(data.rows[5].motivo).toContain('Celular inválido')
    expect(data.totais).toEqual({ nova: 1, atualizacao: 1, erro: 4 })
  })

  it('fixo na coluna de celular vai para o fixo; coluna de fixo, e-mail e endereço são lidos; contato só com fixo vale', async () => {
    const res = await validateRoute(
      request('http://x', [
        row({ contato_celular: '(41) 3333-4444' }),
        row({ documento: '11.444.777/0001-61', contato_celular: '', contato_telefone_fixo: '(41) 3222-1111', e_mail: 'Compras@Exemplo.com.br', logradouro_e_numero: 'Rua A, 10', cep: '80010-000' }),
        row({ documento: '08.070.508/0001-78', e_mail: 'sem-arroba' }),
        row({ documento: CPF, razao_social: 'Pessoa', contato_celular: '', contato_telefone_fixo: '' }),
      ]),
      params,
    )
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string }) => r.status)).toEqual(['nova', 'nova', 'erro', 'erro'])
    expect(data.rows[0].dados).toMatchObject({ celular: null, telefone: '554133334444' })
    expect(data.rows[1].dados).toMatchObject({ telefone: '554132221111', email: 'compras@exemplo.com.br', endereco: { logradouro: 'Rua A, 10', cep: '80010000' } })
    expect(data.rows[2].motivo).toBe('E-mail inválido')
    expect(data.rows[3].motivo).toBe('Informe o celular ou o telefone fixo do contato')
  })

  it('importar contato só com fixo grava o fixo, sem celular nem WhatsApp; e-mail e endereço vão para o cliente', async () => {
    await importRoute(request('http://x', [row({ contato_celular: '', contato_telefone_fixo: '(41) 3222-1111', e_mail: 'compras@exemplo.com.br', logradouro_e_numero: 'Rua A, 10' })]), params)
    const clientSet = mocks.clientBulk.mock.calls[0]![0][0].updateOne.update.$set
    expect(clientSet).toMatchObject({ email: 'compras@exemplo.com.br', endereco: { logradouro: 'Rua A, 10' } })
    const contact = mocks.contactBulk.mock.calls[0]![0][0].updateOne
    expect(contact.filter).toMatchObject({ celular: null, telefone: '554132221111' })
    expect(contact.update.$set).toMatchObject({ whatsappValido: false, telefone: '554132221111' })
  })

  it('cliente que já tem filial não muda de filial pela planilha (troca só na ficha, com motivo), com o aviso na prévia', async () => {
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1, vendedorId: null }]
    const preview = await (await validateRoute(request('http://x', [row({ filial_codigo: 'SP' })]), params)).json()
    expect(preview.data.rows[0]).toMatchObject({ status: 'atualizacao', aviso: 'Filial não alterada: para trocar, use "Trocar filial" na ficha do cliente' })

    await importRoute(request('http://x', [row({ filial_codigo: 'SP' })]), params)
    expect(String(mocks.clientBulk.mock.calls[0]![0][0].updateOne.update.$set.filialId)).toBe(IDS.branch1)
  })

  it('cliente da fonte dona (ex.: ERP): a planilha só atualiza vendedor e contato, com o aviso na prévia', async () => {
    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'api', nome: 'ERP' })
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1, vendedorId: null, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '10' } }]
    const preview = await (await validateRoute(request('http://x', [row({ razao_social: 'Nome da planilha', vendedor_e_mail: 'vend@acme.com' })]), params)).json()
    expect(preview.data.rows[0]).toMatchObject({ status: 'atualizacao', aviso: 'Cliente do ERP: só vendedor, contato e campos da empresa são atualizados' })

    await importRoute(request('http://x', [row({ razao_social: 'Nome da planilha', cidade: 'Outra', vendedor_e_mail: 'vend@acme.com' })]), params)
    const $set = mocks.clientBulk.mock.calls[0]![0][0].updateOne.update.$set
    for (const field of ['razaoSocial', 'cidade', 'uf', 'filialId', 'nomeFantasia', 'busca']) expect($set).not.toHaveProperty(field)
    expect(String($set.vendedorId)).toBe('999999999999999999999999')
    expect(mocks.contactBulk).toHaveBeenCalled()
  })

  it('campos personalizados das pessoas: valida com as regras da tela, grava em campos.{chave} (também no cliente da fonte) e célula vazia não apaga', async () => {
    mocks.fields.mockResolvedValue([
      { chave: 'potencial', rotulo: 'Potencial', tipo: 'lista', opcoes: ['Alto', 'Baixo'], obrigatorio: true, preenchidoPor: 'usuarios' },
      { chave: 'cidade_extra', rotulo: 'Cidade', tipo: 'texto', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios' },
      { chave: 'categoria', rotulo: 'Categoria do cliente', tipo: 'lista', opcoes: [], obrigatorio: false, preenchidoPor: 'fonte' },
    ])
    const preview = await (await validateRoute(request('http://x', [row({ potencial: 'alto' }), row({ documento: '11.444.777/0001-61', potencial: 'Médio' }), row({ documento: CPF_MASKED, razao_social: 'Pessoa Física', contato_celular: '41955554444' })]), params)).json()
    expect(preview.data.rows.map((item: { status: string }) => item.status)).toEqual(['nova', 'erro', 'nova'])
    expect(preview.data.rows[1].motivo).toMatch(/^Escolha uma das opções de Potencial: Alto, Baixo/)
    // Obrigatório só na tela: a linha sem Potencial é válida.
    expect(preview.data.rows[0].dados.campos).toEqual({ potencial: 'Alto' })

    mocks.source.mockResolvedValue({ id: 'ffffffffffffffffffffff01', conector: 'api', nome: 'ERP' })
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1, vendedorId: null, externo: { fonteId: 'ffffffffffffffffffffff01', codigo: '10' } }]
    await importRoute(request('http://x', [row({ potencial: 'Baixo' }), row({ documento: CPF_MASKED, razao_social: 'Pessoa Física', contato_celular: '41955554444' })]), params)
    const ops = mocks.clientBulk.mock.calls[0]![0] as Array<{ updateOne: { update: { $set: Record<string, unknown> } } }>
    expect(ops[0]!.updateOne.update.$set['campos.potencial']).toBe('Baixo')
    expect(Object.keys(ops[1]!.updateOne.update.$set).some((key) => key.startsWith('campos.'))).toBe(false)
  })

  it('moeda negativa ou acima do teto vira erro na prévia com o motivo; só as linhas válidas são gravadas', async () => {
    mocks.fields.mockResolvedValue([{ chave: 'limite', rotulo: 'Limite de crédito', tipo: 'moeda', opcoes: [], obrigatorio: false, preenchidoPor: 'usuarios' }])
    const rows = [
      row({ limite_de_credito: '-1.500,00' }),
      row({ documento: '11.444.777/0001-61', contato_celular: '41988887777', limite_de_credito: '1.000.000.000,00' }),
      row({ documento: CPF_MASKED, razao_social: 'Pessoa', contato_celular: '41955554444', limite_de_credito: '1.500,00' }),
    ]
    const preview = await (await validateRoute(request('http://x', rows), params)).json()
    expect(preview.data.rows.map((item: { status: string }) => item.status)).toEqual(['erro', 'erro', 'nova'])
    expect(preview.data.rows[0].motivo).toContain('Limite de crédito: informe um valor a partir de 0')
    expect(preview.data.rows[1].motivo).toContain('Limite de crédito: o valor máximo é R$ 999.999.999,99')

    await importRoute(request('http://x', rows), params)
    const ops = mocks.clientBulk.mock.calls[0]![0] as Array<{ updateOne: { filter: { documento: string }; update: { $set: Record<string, unknown> } } }>
    expect(ops).toHaveLength(1)
    expect(ops[0]!.updateOne.filter.documento).toBe(CPF)
    expect(ops[0]!.updateOne.update.$set['campos.limite']).toBe(1500)
  })

  it('mesmo cliente em várias linhas (um contato por linha): o campo preenchido numa linha só vale para o cliente; valores diferentes na mesma chave → erro', async () => {
    mocks.fields.mockResolvedValue([{ chave: 'potencial', rotulo: 'Potencial', tipo: 'lista', opcoes: ['Alto', 'Baixo'], obrigatorio: false, preenchidoPor: 'usuarios' }])
    const rows = [row(), row({ contato_nome: 'João', contato_celular: '41977776666', potencial: 'Alto' }), row({ contato_nome: 'Ana', contato_celular: '41966665555', potencial: 'Baixo' })]
    const preview = await (await validateRoute(request('http://x', rows), params)).json()
    expect(preview.data.rows.map((item: { status: string }) => item.status)).toEqual(['nova', 'nova', 'erro'])
    expect(preview.data.rows[2].motivo).toBe('Documento repetido na planilha com valores diferentes em "potencial"')

    await importRoute(request('http://x', rows.slice(0, 2)), params)
    const ops = mocks.clientBulk.mock.calls[0]![0] as Array<{ updateOne: { update: { $set: Record<string, unknown> } } }>
    expect(ops).toHaveLength(1)
    expect(ops[0]!.updateOne.update.$set['campos.potencial']).toBe('Alto')
  })

  it('mesmo documento com contatos diferentes é o mesmo cliente (uma linha por contato)', async () => {
    const res = await validateRoute(request('http://x', [row(), row({ contato_nome: 'João', contato_celular: '41977776666' })]), params)
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string }) => r.status)).toEqual(['nova', 'nova'])
  })

  it('issue #138: razão social ou nome fantasia com emoji vira erro com o motivo; acento e & continuam válidos', async () => {
    const res = await validateRoute(
      request('http://x', [
        row({ razao_social: 'QA TESTE LTDA Ação & Cia 😀' }),
        row({ documento: '11.444.777/0001-61', razao_social: 'Outra Ltda', nome_fantasia: 'Loja 🚚', contato_celular: '41988887777' }),
        row({ documento: '08.070.508/0001-78', razao_social: 'QA TESTE LTDA Ação & Cia', contato_celular: '41977776666' }),
      ]),
      params,
    )
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string; motivo?: string }) => [r.status, r.motivo ?? null])).toEqual([
      ['erro', 'Razão social com emoji: remova os emojis'],
      ['erro', 'Nome fantasia com emoji: remova os emojis'],
      ['nova', null],
    ])
  })

  it('sem clients.import → 403 mesmo com clients.edit (Vendedor)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await validateRoute(request('http://x', [row()]), params)
    expect(res.status).toBe(403)
  })

  it('documento opcional (ZC-43): linha sem documento passa com a regra de nome do cadastro; tipo de pessoa opcional', async () => {
    const res = await validateRoute(
      request('http://x', [
        row({ documento: '', razao_social: 'Sem CNPJ Ltda' }),
        row({ documento: '', razao_social: '', nome_fantasia: 'Padaria do Bairro', contato_celular: '41988887777' }),
        row({ documento: '', tipo_de_pessoa: 'Pessoa física', razao_social: 'Maria da Silva', nome_fantasia: 'Ignorado', contato_celular: '41977776666' }),
        row({ documento: '', razao_social: '', nome_fantasia: '', contato_celular: '41966665555' }),
        row({ documento: '', tipo_de_pessoa: 'PF', razao_social: '', contato_celular: '41955554444' }),
        row({ documento: '11.444.777/0001-61', tipo_de_pessoa: 'PF', razao_social: 'Conflito', contato_celular: '41944443333' }),
        row({ documento: '', tipo_de_pessoa: 'Talvez', razao_social: 'Tipo Ruim', contato_celular: '41933332222' }),
        row({ documento: '123', razao_social: 'Documento Ruim', contato_celular: '41922221111' }),
      ]),
      params,
    )
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string; motivo?: string }) => [r.status, r.motivo ?? null])).toEqual([
      ['nova', null],
      ['nova', null],
      ['nova', null],
      ['erro', 'Razão social ou nome fantasia obrigatório'],
      ['erro', 'Nome completo obrigatório (coluna Razão social)'],
      ['erro', 'Pessoa física com CNPJ: informe um CPF'],
      ['erro', 'Tipo de pessoa inválido: use PF ou PJ'],
      ['erro', 'Documento (CNPJ/CPF) inválido'],
    ])
    expect(data.rows[1].dados).toMatchObject({ documento: '', tipoPessoa: 'pj', razaoSocial: 'Padaria do Bairro', nomeFantasia: 'Padaria do Bairro' })
    expect(data.rows[2].dados).toMatchObject({ tipoPessoa: 'pf', razaoSocial: 'Maria da Silva', nomeFantasia: null })
  })

  it('cliente sem documento é reconhecido pelo nome entre os sem documento: um → atualização; dois → erro', async () => {
    mocks.existing = [
      { _id: 'c1', documento: null, razaoSocial: 'Único Sem CNPJ', filialId: IDS.branch1, vendedorId: null },
      { _id: 'c2', documento: null, razaoSocial: 'Homônimo', filialId: IDS.branch1, vendedorId: null },
      { _id: 'c3', documento: null, razaoSocial: 'Homônimo', filialId: IDS.branch1, vendedorId: null },
    ]
    const res = await validateRoute(
      request('http://x', [row({ documento: '', razao_social: 'Único Sem CNPJ' }), row({ documento: '', razao_social: 'Homônimo', contato_celular: '41988887777' })]),
      params,
    )
    const { data } = await res.json()
    expect(data.rows.map((r: { status: string; motivo?: string }) => [r.status, r.motivo ?? null])).toEqual([
      ['atualizacao', null],
      ['erro', 'Mais de um cliente sem documento com este nome na empresa: informe o documento'],
    ])
  })
})

describe('POST /api/{slug}/clients/import', () => {
  it('cliente sem documento (ZC-43): várias linhas com o mesmo nome são um cliente, gravado por id com documento null; o existente é atualizado pelo id', async () => {
    mocks.existing = [{ _id: '64b0000000000000000000aa', documento: null, razaoSocial: 'Já Sem CNPJ', filialId: '111111111111111111111111', vendedorId: null }]
    await importRoute(
      request('http://x', [
        row({ documento: '', razao_social: '', nome_fantasia: 'Padaria do Bairro' }),
        row({ documento: '', razao_social: '', nome_fantasia: 'Padaria do Bairro', contato_nome: 'João', contato_celular: '41977776666' }),
        row({ documento: '', razao_social: 'Já Sem CNPJ', contato_celular: '41966665555' }),
      ]),
      params,
    )
    const ops = mocks.clientBulk.mock.calls[0]![0] as Array<{ updateOne: { filter: Record<string, unknown>; update: { $set: Record<string, unknown>; $setOnInsert: Record<string, unknown> } } }>
    expect(ops).toHaveLength(2)
    const [nova, existente] = ops.map((op) => op.updateOne)
    expect(nova!.filter).toEqual({ companyId: expect.anything(), _id: expect.anything() })
    expect(nova!.filter).not.toHaveProperty('documento')
    expect(nova!.update.$set).toMatchObject({ razaoSocial: 'Padaria do Bairro', nomeFantasia: 'Padaria do Bairro', tipoPessoa: 'pj', razaoSocialDaFantasia: true })
    expect(existente!.update.$set).toMatchObject({ razaoSocialDaFantasia: false })
    expect(nova!.update.$setOnInsert).toMatchObject({ documento: null })
    expect(String(existente!.filter._id)).toBe('64b0000000000000000000aa')
    // Os dois contatos da padaria vão para o mesmo cliente novo.
    const contacts = mocks.contactBulk.mock.calls[0]![0] as Array<{ updateOne: { filter: { clientId: unknown } } }>
    expect(contacts).toHaveLength(3)
    expect(String(contacts[0]!.updateOne.filter.clientId)).toBe(String(nova!.filter._id))
    expect(String(contacts[1]!.updateOne.filter.clientId)).toBe(String(nova!.filter._id))
    expect(String(contacts[2]!.updateOne.filter.clientId)).toBe('64b0000000000000000000aa')
  })

  it('limite de clientes do plano (ZC-12): planilha com clientes novos acima do saldo é bloqueada inteira (prévia e gravação), sem gravar nada', async () => {
    const limit = () => new PlanLimitError({ feature: 'clientes', plano: 'Lua', limite: 10, necessario: 1, saldo: 0 }, true)
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    const preview = await validateRoute(request('http://x', [row()]), params)
    expect(preview.status).toBe(409)
    vi.mocked(assertCanAdd).mockRejectedValueOnce(limit())
    const res = await importRoute(request('http://x', [row()]), params)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'PLAN_LIMIT_REACHED', error: expect.stringContaining('Esta operação precisa de 1, e restam 0.') })
    expect(assertCanAdd).toHaveBeenCalledWith(IDS.companyA, 'clientes', 1, { batch: true })
    expect(mocks.clientBulk).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('grava só as válidas por upsert (documento na empresa / celular no cliente) e audita os totais', async () => {
    const res = await importRoute(request('http://x', [row(), row({ documento: '000' })]), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data).toMatchObject({ criadas: 1, atualizadas: 0, recusadas: 1 })

    const ops = mocks.clientBulk.mock.calls[0]![0]
    expect(ops).toHaveLength(1)
    expect(ops[0].updateOne.upsert).toBe(true)
    expect(String(ops[0].updateOne.filter.companyId)).toBe(IDS.companyA)
    expect(ops[0].updateOne.filter.documento).toBe('11222333000181')
    expect(mocks.contactBulk.mock.calls[0]![0][0].updateOne.filter.celular).toBe('5541999990000')
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({ acao: 'IMPORTAR', companyId: IDS.companyA, depois: expect.objectContaining({ criadas: 1, recusadas: 1 }) }),
    )
  })

  it('reimportar não desfaz opt-out nem apaga o vendedor quando a coluna vem vazia', async () => {
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1, vendedorId: IDS.user, optOut: { motivo: 'descadastro' } }]
    await importRoute(request('http://x', [row()]), params)
    const update = mocks.clientBulk.mock.calls[0]![0][0].updateOne.update
    expect(update.$set).not.toHaveProperty('optOut')
    expect(update.$set).not.toHaveProperty('vendedorId')
    expect(update.$setOnInsert.optOut).toBeNull()
  })

  it('card do funil (ZC-46): atualizar clientes existentes publica um client-updated, também na filial deles; só clientes novos, não', async () => {
    const clientEvents = () => mocks.publish.mock.calls.map((call) => call[0] as Record<string, unknown>).filter((event) => event.event === 'client-updated')
    await importRoute(request('http://x', [row()]), params)
    expect(clientEvents()).toHaveLength(0)

    mocks.publish.mockClear()
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1 }]
    await importRoute(request('http://x', [row()]), params)
    expect(clientEvents()).toHaveLength(1)
    expect(clientEvents()[0]).toMatchObject({ companyId: IDS.companyA, payload: {}, extraChannels: [expect.stringContaining(IDS.branch1)] })
  })

  it('campos do cliente (ZC-87): só clientes novos com campo personalizado também publicam client-updated (público de campanha recalcula)', async () => {
    const clientEvents = () => mocks.publish.mock.calls.map((call) => call[0] as Record<string, unknown>).filter((event) => event.event === 'client-updated')
    mocks.fields.mockResolvedValue([{ chave: 'potencial', rotulo: 'Potencial', tipo: 'lista', opcoes: ['Alto', 'Baixo'], obrigatorio: false, preenchidoPor: 'usuarios' }])
    await importRoute(request('http://x', [row()]), params)
    expect(clientEvents()).toHaveLength(0)
    mocks.publish.mockClear()
    await importRoute(request('http://x', [row({ potencial: 'Alto' })]), params)
    expect(clientEvents()).toHaveLength(1)
    expect(clientEvents()[0]).toMatchObject({ companyId: IDS.companyA })
  })

  it('importar nunca cria lead', async () => {
    await importRoute(request('http://x', [row()]), params)
    expect(mocks.recordAudit.mock.calls.every(([arg]) => arg.entidade !== 'Lead')).toBe(true)
  })
})

describe('importação em empresa sem filiais', () => {
  it('filial vazia é aceita (cliente sem filial) e código preenchido vira erro', async () => {
    mocks.branches = []
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    const res = await validateRoute(
      request('http://x/api/acme/clients/import/validate', [row({ filial_codigo: '' }), row({ documento: CPF, razao_social: 'Pessoa' })]),
      params,
    )
    const body = await res.json()
    expect(body.data.rows.map((r: { status: string; motivo?: string }) => [r.status, r.motivo ?? null])).toEqual([
      ['nova', null],
      ['erro', 'Esta empresa não possui filiais: deixe o código da filial vazio'],
    ])
  })

  it('grava o cliente com filialId null e pessoa física sem nome fantasia', async () => {
    mocks.branches = []
    mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
    await importRoute(request('http://x/api/acme/clients/import', [row({ documento: CPF_MASKED, razao_social: 'João', nome_fantasia: 'Apelido', filial_codigo: '' })]), params)
    const $set = mocks.clientBulk.mock.calls[0]![0][0].updateOne.update.$set
    expect($set).toMatchObject({ filialId: null, nomeFantasia: null })
  })
})

describe('celular único na empresa', () => {
  it('celular já de um contato de outro cliente, ou repetido em clientes diferentes da planilha, vira erro na prévia', async () => {
    mocks.contactFind.mockReturnValueOnce([{ celular: '5541999990000', clientId: 'outro-cliente' }])
    const rows = [row(), row({ documento: '11.444.777/0001-61', contato_celular: '41977776666' }), row({ documento: CPF_MASKED, razao_social: 'Pessoa Física', contato_celular: '41977776666' })]
    const preview = await (await validateRoute(request('http://x', rows), params)).json()
    expect(preview.data.rows.map((item: { status: string }) => item.status)).toEqual(['erro', 'nova', 'erro'])
    expect(preview.data.rows[0].motivo).toBe('Celular já cadastrado em um contato de outro cliente da empresa')
    expect(preview.data.rows[2].motivo).toBe('Celular repetido na planilha em clientes diferentes')
  })

  it('o celular do próprio cliente (reimportação) continua válido', async () => {
    mocks.existing = [{ _id: 'c1', documento: '11222333000181', filialId: IDS.branch1, vendedorId: null }]
    mocks.contactFind.mockReturnValueOnce([{ celular: '5541999990000', clientId: 'c1' }])
    const preview = await (await validateRoute(request('http://x', [row()]), params)).json()
    expect(preview.data.rows[0].status).toBe('atualizacao')
  })
})
