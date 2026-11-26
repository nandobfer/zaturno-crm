import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  branches: [] as Array<{ _id: string; cidade: string; uf: string; ativa: boolean }>,
  createClient: vi.fn(),
  createLead: vi.fn(),
  addMemory: vi.fn(),
  member: vi.fn(),
  duplicate: vi.fn(),
  reserve: vi.fn(),
  release: vi.fn(),
  clientDelete: vi.fn(),
  contactDelete: vi.fn(),
  audit: vi.fn(),
  prospect: vi.fn(),
  runUpdate: vi.fn(),
}))

vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: async () => mocks.branches }) }) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { deleteOne: mocks.clientDelete } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { deleteMany: mocks.contactDelete } }))
vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { updateOne: mocks.prospect } }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({ GarimpeiroRun: { updateOne: mocks.runUpdate } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/features/clients/services/client-service', () => ({ createClient: mocks.createClient }))
vi.mock('@/features/clients/services/memory-service', () => ({ addMemory: mocks.addMemory }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({ createLead: mocks.createLead }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: mocks.member }))
vi.mock('@/features/garimpeiro/services/duplicates', () => ({ findDuplicate: mocks.duplicate }))
vi.mock('@/features/garimpeiro/services/plan', () => ({ reserveCompanyQuota: mocks.reserve, releaseQuota: mocks.release }))
vi.mock('@/features/company-plan/services/plan-limits', () => ({ PlanLimitError: class PlanLimitError extends Error {} }))

import { Types } from 'mongoose'
import { PlanLimitError } from '@/features/company-plan/services/plan-limits'
import { DEFAULT_GARIMPEIRO_FEATURE } from '@/features/ai/schemas'
import { deliverCompany, deliverInputSchema, freeDataNotes, type DeliverInput } from '@/features/garimpeiro/engine/deliver'
import type { GarimpeiroTurnState } from '@/features/garimpeiro/engine/types'
import type { CustomFieldDto } from '@/features/custom-fields/types'
import { prospectKey } from '@/features/garimpeiro/utils/scoring'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const WHATSAPP = '5531998765432'

function state(over: Partial<GarimpeiroTurnState> = {}): GarimpeiroTurnState {
  return {
    runId: new Types.ObjectId(),
    companyId: COMPANY,
    ctx: { companyId: COMPANY } as never,
    feature: DEFAULT_GARIMPEIRO_FEATURE,
    settings: { colunaDestino: 'col-ia-garimpou', responsavelId: new Types.ObjectId(), pontuacaoMinima: 50 } as never,
    camposFicha: [],
    engine: {} as never,
    signal: new AbortController().signal,
    approved: new Map([[prospectKey('Padaria Sol', 'padariasol.com.br'), { nome: 'Padaria Sol', site: 'padariasol.com.br', total: 80, pontuacao: [] }]]),
    validWhatsapp: new Set([WHATSAPP]),
    delivered: null,
    sideEffects: false,
    buscas: { ok: 1, falhas: 0 },
    resumo: null,
    ...over,
  }
}

const empty = { nomeFantasia: null, whatsapp: null, cnpj: null, razaoSocial: null, email: null, cep: null, logradouro: null, complemento: null, bairro: null, cidade: null, uf: null }
const input = (over: Partial<DeliverInput> = {}): DeliverInput => ({
  nome: 'Padaria Sol',
  site: 'padariasol.com.br',
  dados: { ...empty, nomeFantasia: 'Padaria Sol', whatsapp: '(31) 99876-5432', cidade: 'Belo Horizonte', uf: 'MG' },
  dadosLivres: [],
  campos: [],
  memoriasFicha: ['Site padariasol.com.br, 3 lojas em BH'],
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.branches = [
    { _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', cidade: 'Belo Horizonte', uf: 'MG', ativa: true },
    { _id: 'b2b2b2b2b2b2b2b2b2b2b2b2', cidade: 'São Paulo', uf: 'SP', ativa: true },
  ]
  mocks.duplicate.mockResolvedValue(null)
  mocks.reserve.mockResolvedValue({ id: 'reserva' })
  mocks.createClient.mockResolvedValue({ id: 'c0c0c0c0c0c0c0c0c0c0c0c0' })
  mocks.createLead.mockResolvedValue({ lead: { _id: 'l0l0l0l0l0l0l0l0l0l0l0l0' }, created: true })
  mocks.member.mockResolvedValue(true)
  mocks.addMemory.mockResolvedValue([])
  mocks.runUpdate.mockResolvedValue({})
  mocks.prospect.mockResolvedValue({})
})

describe('cadastrar_empresa do Agente Garimpeiro', () => {
  it('entrega 1 cliente PJ + lead de origem garimpeiro na coluna de destino, com a filial da cidade', async () => {
    const turn = state()
    const result = await deliverCompany(turn, input())
    expect(result).toMatchObject({ ok: true, clientId: 'c0c0c0c0c0c0c0c0c0c0c0c0' })
    const [, data, options] = mocks.createClient.mock.calls[0]!
    expect(data).toMatchObject({ tipoPessoa: 'pj', nomeFantasia: 'Padaria Sol', filialId: 'b1b1b1b1b1b1b1b1b1b1b1b1', vendedorId: null })
    expect(data.contatos[0]).toMatchObject({ nome: 'Padaria Sol', principal: true })
    expect(options).toMatchObject({ allowNoBranch: true, garimpagem: { runId: String(turn.runId) } })
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ origem: 'garimpeiro', etapa: 'col-ia-garimpou', filialId: 'b1b1b1b1b1b1b1b1b1b1b1b1', userId: null }))
    expect(mocks.addMemory).toHaveBeenCalledWith(turn.ctx, 'c0c0c0c0c0c0c0c0c0c0c0c0', 'Site padariasol.com.br, 3 lojas em BH')
    expect(turn.delivered).not.toBeNull()
  })

  it('trava a segunda entrega no mesmo turno', async () => {
    const turn = state()
    await deliverCompany(turn, input())
    const second = await deliverCompany(turn, input())
    expect(second).toMatchObject({ ok: false, encerrar: true })
    expect(mocks.createClient).toHaveBeenCalledTimes(1)
  })

  it('só cadastra candidata pontuada e aprovada no turno', async () => {
    const result = await deliverCompany(state({ approved: new Map() }), input())
    expect(result).toMatchObject({ ok: false })
    expect(mocks.reserve).not.toHaveBeenCalled()
  })

  it('obrigatório faltando ou WhatsApp não confirmado é recusado sem reservar o plano', async () => {
    const missing = await deliverCompany(state(), input({ dados: { ...empty, nomeFantasia: 'Padaria Sol' } }))
    expect(missing).toMatchObject({ ok: false, faltando: ['WhatsApp'] })
    const unconfirmed = await deliverCompany(state({ validWhatsapp: new Set() }), input())
    expect(unconfirmed).toMatchObject({ ok: false })
    expect(mocks.reserve).not.toHaveBeenCalled()
  })

  it('duplicada (CNPJ, WhatsApp ou lead aberto) não é cadastrada', async () => {
    mocks.duplicate.mockResolvedValue('Este WhatsApp já é de um contato da empresa')
    expect(await deliverCompany(state(), input())).toEqual({ ok: false, erro: 'Este WhatsApp já é de um contato da empresa' })
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('limite de empresas do plano atingido encerra o turno sem cadastrar', async () => {
    mocks.reserve.mockRejectedValue(new PlanLimitError('Limite de empresas garimpadas por dia atingido'))
    expect(await deliverCompany(state(), input())).toMatchObject({ ok: false, encerrar: true })
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('cadastro recusado devolve a reserva; lead que falha desfaz o cliente e devolve a reserva', async () => {
    mocks.createClient.mockRejectedValueOnce(new Error('Limite de clientes do plano'))
    expect(await deliverCompany(state(), input())).toMatchObject({ ok: false })
    expect(mocks.release).toHaveBeenCalledTimes(1)

    mocks.createLead.mockRejectedValueOnce(new Error('falhou'))
    const result = await deliverCompany(state(), input())
    expect(result).toMatchObject({ ok: false })
    expect(mocks.clientDelete).toHaveBeenCalledWith({ _id: 'c0c0c0c0c0c0c0c0c0c0c0c0', companyId: COMPANY })
    expect(mocks.release).toHaveBeenCalledTimes(2)
  })

  it('responsável padrão sem acesso → lead sem responsável (sem rodízio)', async () => {
    mocks.member.mockResolvedValue(false)
    await deliverCompany(state(), input())
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: null }))
  })

  it('duas filiais na UF e nenhuma na cidade → cliente sem filial', async () => {
    mocks.branches = [
      { _id: 'b1b1b1b1b1b1b1b1b1b1b1b1', cidade: 'Contagem', uf: 'MG', ativa: true },
      { _id: 'b3b3b3b3b3b3b3b3b3b3b3b3', cidade: 'Betim', uf: 'MG', ativa: true },
    ]
    await deliverCompany(state(), input())
    expect(mocks.createClient.mock.calls[0]![1].filialId).toBeNull()
  })
})

describe('dados livres na ficha', () => {
  const feature = { ...DEFAULT_GARIMPEIRO_FEATURE, dadosObrigatorios: [...DEFAULT_GARIMPEIRO_FEATURE.dadosObrigatorios, { id: 'produtos', rotulo: 'Principais produtos', campo: null }] }

  it('valor que não cabe com o rótulo é recusado com a medida, sem cadastrar nem reservar', async () => {
    const longo = 'x'.repeat(150)
    expect(freeDataNotes({ feature }, input({ dadosLivres: [{ id: 'produtos', valor: longo }] }))).toEqual({ ok: false, erro: expect.stringContaining('até 139 caracteres') })
    const result = await deliverCompany(state({ feature }), input({ dadosLivres: [{ id: 'produtos', valor: longo }] }))
    expect(result).toMatchObject({ ok: false })
    expect(mocks.reserve).not.toHaveBeenCalled()
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('valor que cabe vira a memória "rótulo: valor" inteira', async () => {
    const turn = state({ feature })
    await deliverCompany(turn, input({ dadosLivres: [{ id: 'produtos', valor: 'Pães e bolos' }] }))
    expect(mocks.addMemory).toHaveBeenCalledWith(turn.ctx, 'c0c0c0c0c0c0c0c0c0c0c0c0', 'Principais produtos: Pães e bolos')
  })
})

describe('campos da ficha do cliente (ZC-54)', () => {
  const field = (over: Partial<CustomFieldDto> = {}): CustomFieldDto => ({
    id: 'f1',
    entidade: 'clientes',
    chave: 'categoria',
    rotulo: 'Categoria',
    descricao: '',
    tipo: 'lista_multipla',
    opcoes: ['Agências e potenciais revendedores', 'Empresas com grandes equipes comerciais', 'Pequenas e médias empresas', 'Empresa com potencial de recompra'],
    casasDecimais: null,
    preenchidoPor: 'usuarios',
    colunaFonte: null,
    permissao: null,
    apresentacao: { destaque: false, tom: 'neutro', tempoDecorrido: false },
    obrigatorio: false,
    interno: false,
    grupo: 'Prospecção',
    ordem: 0,
    usos: { lista: true, filtro: true, funil: true },
    arquivado: false,
    ...over,
  })
  const nothingWritten = () => {
    expect(mocks.reserve).not.toHaveBeenCalled()
    expect(mocks.createClient).not.toHaveBeenCalled()
    expect(mocks.createLead).not.toHaveBeenCalled()
    expect(mocks.addMemory).not.toHaveBeenCalled()
  }

  it('grava a Categoria em campos com a opção como está na definição', async () => {
    const result = await deliverCompany(state({ camposFicha: [field()] }), input({ campos: [{ chave: 'categoria', valores: ['agencias e potenciais revendedores'] }] }))
    expect(result).toMatchObject({ ok: true })
    expect(mocks.createClient.mock.calls[0]![1].campos).toEqual({ categoria: ['Agências e potenciais revendedores'] })
  })

  it('opção fora da lista é recusada com as opções válidas, sem cadastrar nem reservar', async () => {
    const result = await deliverCompany(state({ camposFicha: [field()] }), input({ campos: [{ chave: 'categoria', valores: ['Indústria'] }] }))
    expect(result).toMatchObject({ ok: false, erro: expect.stringContaining('Pequenas e médias empresas') })
    nothingWritten()
  })

  it('chave inexistente (ou campo que o agente não preenche) é recusada sem cadastrar', async () => {
    const result = await deliverCompany(state({ camposFicha: [field()] }), input({ campos: [{ chave: 'segmento', valores: ['Varejo'] }] }))
    expect(result).toMatchObject({ ok: false, erro: expect.stringContaining('segmento') })
    nothingWritten()
  })

  it('dois valores num campo de lista simples são recusados', async () => {
    const lista = field({ chave: 'porte', rotulo: 'Porte', tipo: 'lista', opcoes: ['Pequeno', 'Grande'] })
    const result = await deliverCompany(state({ camposFicha: [lista] }), input({ campos: [{ chave: 'porte', valores: ['Pequeno', 'Grande'] }] }))
    expect(result).toEqual({ ok: false, erro: 'Porte aceita um só valor' })
    nothingWritten()
  })

  it('campo obrigatório da ficha ausente entra em faltando, sem reservar', async () => {
    const result = await deliverCompany(state({ camposFicha: [field({ obrigatorio: true })] }), input())
    expect(result).toMatchObject({ ok: false, faltando: ['Categoria'] })
    nothingWritten()
  })

  it('Categoria em dado livre é recusada: nunca vira memória da ficha', async () => {
    const result = await deliverCompany(state({ camposFicha: [field()] }), input({ dadosLivres: [{ id: 'categoria', valor: 'Agências e potenciais revendedores' }] }))
    expect(result).toMatchObject({ ok: false, erro: expect.stringContaining('campo da ficha') })
    nothingWritten()
  })

  it('dado livre obrigatório "Categoria" na aba global vale como o próprio campo da ficha', async () => {
    const feature = { ...DEFAULT_GARIMPEIRO_FEATURE, dadosObrigatorios: [...DEFAULT_GARIMPEIRO_FEATURE.dadosObrigatorios, { id: 'dado-cat', rotulo: 'Categoria', campo: null }] }
    const missing = await deliverCompany(state({ feature, camposFicha: [field()] }), input())
    expect(missing).toMatchObject({ ok: false, faltando: ['Categoria'] })
    nothingWritten()
    const result = await deliverCompany(state({ feature, camposFicha: [field()] }), input({ campos: [{ chave: 'categoria', valores: ['Pequenas e médias empresas'] }] }))
    expect(result).toMatchObject({ ok: true })
    expect(mocks.createClient.mock.calls[0]![1].campos).toEqual({ categoria: ['Pequenas e médias empresas'] })
  })

  it('sem a chave campos na chamada, o schema aceita como lista vazia', () => {
    const raw: Record<string, unknown> = { ...input() }
    delete raw.campos
    const parsed = deliverInputSchema.safeParse(raw)
    expect(parsed.success && parsed.data.campos).toEqual([])
  })

  it('empresa sem campos personalizados cadastra como antes, sem a chave campos', async () => {
    await deliverCompany(state(), input())
    expect(mocks.createClient.mock.calls[0]![1]).not.toHaveProperty('campos')
  })
})
