import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  taskFind: vi.fn(),
  proposals: [] as unknown[],
  inbound: [] as unknown[],
  leads: [] as unknown[],
  clients: [] as unknown[],
  clientFind: vi.fn(),
  leadFind: vi.fn(),
}))

const chain = (rows: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(rows()) }
  return query
}

vi.mock('@/lib/db/models/Task', () => ({ Task: { find: (filter: unknown) => (mocks.taskFind(filter), chain(() => [])), aggregate: async () => [] } }))
vi.mock('@/lib/db/models/Appointment', () => ({ Appointment: { aggregate: async () => [] } }))
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { find: () => chain(() => mocks.proposals) } }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { aggregate: async () => mocks.inbound } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (filter: unknown) => (mocks.leadFind(filter), chain(() => mocks.leads)) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(() => []) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: unknown) => (mocks.clientFind(filter), chain(() => mocks.clients)) } }))

import { overdueTasks, unansweredProposals } from '@/features/alerts/rules/task-proposal-rules'
import { leadsWithoutNextAction, unassignedLeads } from '@/features/alerts/rules/lead-rules'
import { businessDeadline } from '@/features/alerts/utils/alert-time'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const CICLO = { alta: 15, media: 30, baixa: 60, sem_compra: 90 }
const id = () => new Types.ObjectId()
// Quarta-feira, 11/11/2026, 12:00 em Brasília.
const NOW = new Date('2026-11-11T15:00:00Z')
const ctx = (prazo: number) => ({ companyId: COMPANY, prazo, now: NOW, ciclo: CICLO })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.proposals = []
  mocks.inbound = []
  mocks.leads = []
  mocks.clients = [{ _id: id(), razaoSocial: 'Transportes Sul', nomeFantasia: null }]
})

describe('regras da central de alertas (#166)', () => {
  it('dias úteis pulam o fim de semana e mantêm o horário: sexta 16:12 + 2 = terça 16:12', () => {
    const friday = new Date('2026-11-06T19:12:00Z')
    expect(businessDeadline(friday, 2).toISOString()).toBe('2026-11-10T19:12:00.000Z')
  })

  it('Atividade vencida: tolerância 0 pega o prazo até ontem; tolerância 2 só a partir de 3 dias antes', async () => {
    await overdueTasks(ctx(0))
    expect(mocks.taskFind).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'aberta', prazo: { $lte: '2026-11-10' } }))
    await overdueTasks(ctx(2))
    expect(mocks.taskFind).toHaveBeenLastCalledWith(expect.objectContaining({ prazo: { $lte: '2026-11-08' } }))
  })

  it('Proposta sem resposta: só depois de N dias úteis e sem mensagem do cliente depois do último envio', async () => {
    const conversa = id()
    const outra = id()
    const base = { numero: '000124', categoria: { titulo: 'Proposta comercial' }, resposta: { situacao: 'sem_resposta' }, responsavelId: id(), filialId: id(), clientId: id(), leadId: id() }
    mocks.proposals = [
      // Enviada sexta 16:12: vence terça 16:12 (antes de agora) → alerta.
      { _id: id(), ...base, envios: [{ conversationId: conversa, status: 'entregue', em: new Date('2026-11-06T19:12:00Z') }] },
      // Enviada ontem: ainda dentro do prazo.
      { _id: id(), ...base, envios: [{ conversationId: outra, status: 'lida', em: new Date('2026-11-10T12:00:00Z') }] },
      // Resultado antigo "aceita" conta como respondida.
      { _id: id(), ...base, resposta: { situacao: 'aceita' }, envios: [{ conversationId: conversa, status: 'lida', em: new Date('2026-11-02T12:00:00Z') }] },
    ]
    const found = await unansweredProposals(ctx(2))
    expect(found).toHaveLength(1)
    expect(found[0]!.porque).toBe('A proposta foi enviada pelo WhatsApp em 06/11 às 16:12 e o cliente não respondeu em 2 dias úteis.')
    expect(found[0]!.chave.endsWith(':2026-11-06T19:12:00.000Z')).toBe(true)

    mocks.inbound = [{ _id: conversa, ultima: new Date('2026-11-09T13:00:00Z') }]
    expect(await unansweredProposals(ctx(2))).toHaveLength(0)
  })

  it('Lead sem responsável: conta desde a entrada, ou desde que perdeu o responsável', async () => {
    mocks.leads = [
      { _id: id(), clientId: mocks.clients.length ? (mocks.clients[0] as { _id: Types.ObjectId })._id : null, filialId: null, createdAt: new Date('2026-11-11T10:00:00Z'), ultimaAtribuicaoEm: null },
      { _id: id(), clientId: null, filialId: null, createdAt: new Date('2026-11-01T10:00:00Z'), ultimaAtribuicaoEm: new Date('2026-11-11T14:30:00Z') },
    ]
    const found = await unassignedLeads(ctx(2))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ responsavelId: null, titulo: 'Transportes Sul' })
    expect(found[0]!.porque).toContain('entrou no funil em 11/11 às 07:00')
  })

  it('Sem próxima ação: lead com cliente sem atividade desde a entrada há mais de N dias (lead sem cliente fica de fora)', async () => {
    const client = (mocks.clients[0] as { _id: Types.ObjectId })._id
    mocks.leads = [{ _id: id(), clientId: client, contactId: null, responsavelId: id(), filialId: null, createdAt: new Date('2026-11-05T12:00:00Z') }]
    const found = await leadsWithoutNextAction(ctx(1))
    expect(mocks.leadFind).toHaveBeenCalledWith(expect.objectContaining({ clientId: { $ne: null } }))
    expect(found).toHaveLength(1)
    expect(found[0]!.porque).toBe('O lead entrou no funil em 05/11 e não tem tarefa nem compromisso agendado há mais de 1 dia.')
  })
})
