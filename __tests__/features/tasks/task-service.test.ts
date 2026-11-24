import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { findChain } from '../../helpers/mongo-filter'

const SELLER = '444444444444444444444444'
const OTHER_SELLER = '555555555555555555555555'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  tasks: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  clients: [] as Array<Record<string, unknown>>,
  leads: [] as Array<Record<string, unknown>>,
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/lib/db/models/Task', async () => {
  const { memoryModel } = await import('../../helpers/agenda-models')
  return { Task: memoryModel(() => mocks.tasks) }
})
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, filter) } }))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: { exists: async (filter: { _id: string; clientId: Types.ObjectId }) => (mocks.leads.some((lead) => String(lead._id) === filter._id && String(lead.clientId) === String(filter.clientId)) ? { _id: filter._id } : null) },
}))
vi.mock('@/features/clients/services/client-access', () => ({
  findScopedClient: async (_ctx: unknown, id: string) => {
    const client = mocks.clients.find((item) => String(item._id) === id)
    if (!client) {
      const { DomainError } = await import('@/lib/auth/company-route')
      throw new DomainError(404, 'Cliente não encontrado')
    }
    return client
  },
}))
vi.mock('@/features/users/services/company-members', () => ({
  listCompanyMembers: async () => [
    { id: '999999999999999999999999', nome: 'Usuário Teste', email: 'u@x', filiais: ['111111111111111111111111'] },
    { id: SELLER, nome: 'Ana', email: 'a@x', filiais: ['111111111111111111111111'] },
    { id: OTHER_SELLER, nome: 'Bruno', email: 'b@x', filiais: ['222222222222222222222222'] },
  ],
}))

import { cancelTask, completeTask, createTask, listTasks, postponeTask, reassignTask, reopenTask } from '@/features/tasks/services/task-service'
import { taskInputSchema, taskQuerySchema } from '@/features/tasks/schemas'
import { GET as tasksRoute } from '@/app/api/[slug]/tasks/route'
import { POST as reopenRoute } from '@/app/api/[slug]/tasks/[id]/reopen/route'
import { agendaTools } from '@/features/mcp/tools/agenda'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'

const NOW = new Date('2026-10-21T15:00:00Z')
const CLIENT = '666666666666666666666666'
const CLIENT_B2 = '777777777777777777777777'
const input = (overrides: Record<string, unknown> = {}) => taskInputSchema.parse({ titulo: 'Enviar cotação', clientId: CLIENT, prazo: '2026-10-22', ...overrides })
const query = (overrides: Record<string, unknown> = {}) => taskQuerySchema.parse(overrides)

/** Vendedor "Ana" (carteira restrita) da filial 1. */
function sellerCtx(id = SELLER, filial: string = IDS.branch1) {
  const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [filial])], { _id: { toString: () => id }, nome: id === SELLER ? 'Ana' : 'Bruno' }))
  return buildCompanyContext(auth, makeCompany())!
}

function seedTask(overrides: Record<string, unknown> = {}) {
  const row = {
    _id: new Types.ObjectId(),
    companyId: new Types.ObjectId(IDS.companyA),
    filialId: new Types.ObjectId(IDS.branch1),
    clientId: new Types.ObjectId(CLIENT),
    leadId: null,
    titulo: 'Ligar para o cliente',
    prazo: '2026-10-22',
    responsavelId: new Types.ObjectId(SELLER),
    status: 'aberta',
    motivoCancelamento: null,
    concluidaEm: null,
    historico: [{ tipo: 'criada', em: NOW, porId: new Types.ObjectId(SELLER), porNome: 'Ana' }],
    createdAt: NOW,
    ...overrides,
  }
  mocks.tasks.push(row)
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tasks = []
  mocks.leads = []
  mocks.clients = [
    { _id: new Types.ObjectId(CLIENT), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), razaoSocial: 'Fazenda Boa Vista' },
    { _id: new Types.ObjectId(CLIENT_B2), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch2), razaoSocial: 'Sítio Toledo' },
  ]
})

describe('Tarefas (critérios de aceite da issue #89)', () => {
  it('tarefa com prazo ontem aparece como Atrasada (critério 1)', async () => {
    seedTask({ prazo: '2026-10-20' })
    seedTask({ prazo: '2026-10-21' })
    const result = await listTasks(sellerCtx(), query(), NOW)
    expect(result.items.map((task) => task.status)).toEqual(['atrasada', 'aberta'])
    const late = await listTasks(sellerCtx(), query({ situacao: 'atrasadas' }), NOW)
    expect(late.items).toHaveLength(1)
  })

  it('"ate_hoje" (Meu dia, issue #90): vencendo hoje e atrasadas, sem as futuras nem as fechadas', async () => {
    seedTask({ titulo: 'Atrasada', prazo: '2026-10-19' })
    seedTask({ titulo: 'Hoje', prazo: '2026-10-21' })
    seedTask({ titulo: 'Amanhã', prazo: '2026-10-22' })
    seedTask({ titulo: 'Concluída', prazo: '2026-10-20', status: 'concluida' })
    const result = await listTasks(sellerCtx(), query({ situacao: 'ate_hoje' }), NOW)
    expect(result.items.map((task) => task.titulo)).toEqual(['Atrasada', 'Hoje'])
    expect(result.total).toBe(2)
  })

  it('gerente cria para um vendedor da filial dele e o repasse fica no histórico (critério 3)', async () => {
    const task = await createTask(companyCtx(['gerente']), input({ responsavelId: SELLER }), NOW)
    expect(task.responsavelId).toBe(SELLER)
    expect(task.historico.map((entry) => entry.tipo)).toEqual(['criada', 'repassada'])
    expect(task.historico[1]).toMatchObject({ deNome: 'Usuário Teste', paraNome: 'Ana' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Tarefa', acao: 'CRIAR' }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'tasks-changed', extraChannels: [`private-user-${SELLER}`] }))
  })

  it('vendedor não vê as tarefas de outro vendedor nem a visão da equipe (critério 4)', async () => {
    seedTask({ responsavelId: new Types.ObjectId(OTHER_SELLER), titulo: 'Do Bruno' })
    seedTask({ titulo: 'Da Ana' })
    const result = await listTasks(sellerCtx(), query(), NOW)
    expect(result.items.map((task) => task.titulo)).toEqual(['Da Ana'])
    expect(result.podeVerEquipe).toBe(false)
    await expect(listTasks(sellerCtx(), query({ visao: 'equipe' }), NOW)).rejects.toMatchObject({ status: 403 })
    await expect(completeTask(sellerCtx(), String(mocks.tasks[0]!._id), NOW)).rejects.toMatchObject({ status: 404 })
  })

  it('gerente vê as tarefas da equipe só nas filiais dele', async () => {
    seedTask({ titulo: 'Filial 1' })
    seedTask({ titulo: 'Filial 2', filialId: new Types.ObjectId(IDS.branch2), responsavelId: new Types.ObjectId(OTHER_SELLER) })
    const result = await listTasks(companyCtx(['gerente']), query({ visao: 'equipe' }), NOW)
    expect(result.items.map((task) => task.titulo)).toEqual(['Filial 1'])
    expect(result.items[0]!.responsavelNome).toBe('Ana')
  })

  it('vendedor cria só para si; repasse para fora da filial do cliente é recusado', async () => {
    await expect(createTask(sellerCtx(), input({ responsavelId: OTHER_SELLER }), NOW)).rejects.toMatchObject({ status: 403, code: 'AGENDA_SELF_ONLY' })
    const own = await createTask(sellerCtx(), input(), NOW)
    expect(own.historico.map((entry) => entry.tipo)).toEqual(['criada'])
    await expect(createTask(companyCtx(['gerente']), input({ responsavelId: OTHER_SELLER }), NOW)).rejects.toMatchObject({ status: 400, code: 'RESPONSIBLE_OUT_OF_BRANCH' })
  })

  it('prazo antes de hoje e lead de outro cliente são recusados no campo', async () => {
    await expect(createTask(sellerCtx(), input({ prazo: '2026-10-20' }), NOW)).rejects.toMatchObject({ status: 422, details: { fieldErrors: [expect.objectContaining({ field: 'prazo' })] } })
    mocks.leads = [{ _id: '888888888888888888888888', clientId: new Types.ObjectId(CLIENT_B2) }]
    await expect(createTask(sellerCtx(), input({ leadId: '888888888888888888888888' }), NOW)).rejects.toMatchObject({ details: { fieldErrors: [expect.objectContaining({ field: 'leadId' })] } })
  })

  it('Concluir, Adiar e Cancelar (com motivo) registram o histórico; tarefa fechada não muda mais', async () => {
    const a = seedTask()
    const b = seedTask()
    const done = await completeTask(sellerCtx(), String(a._id), NOW)
    expect(done.status).toBe('concluida')
    await expect(postponeTask(sellerCtx(), String(a._id), { prazo: '2026-10-30' }, NOW)).rejects.toMatchObject({ status: 409 })
    const postponed = await postponeTask(sellerCtx(), String(b._id), { prazo: '2026-10-30' }, NOW)
    expect(postponed.historico.at(-1)).toMatchObject({ tipo: 'adiada', prazoAnterior: '2026-10-22', prazoNovo: '2026-10-30' })
    const cancelled = await cancelTask(sellerCtx(), String(b._id), { motivo: 'Cliente desistiu' }, NOW)
    expect(cancelled).toMatchObject({ status: 'cancelada', motivoCancelamento: 'Cliente desistiu' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'CANCELAR', depois: { status: 'cancelada', motivo: 'Cliente desistiu' } }))
  })

  it('gerente repassa: o histórico diz de quem para quem; o vendedor não pode repassar', async () => {
    const row = seedTask({ responsavelId: new Types.ObjectId(IDS.user) })
    const moved = await reassignTask(companyCtx(['gerente']), String(row._id), { responsavelId: SELLER }, NOW)
    expect(moved.historico.at(-1)).toMatchObject({ tipo: 'repassada', deNome: 'Usuário Teste', paraNome: 'Ana' })
    const own = seedTask()
    await expect(reassignTask(sellerCtx(), String(own._id), { responsavelId: OTHER_SELLER }, NOW)).rejects.toMatchObject({ status: 403 })
  })
})

describe('Reabrir tarefa (ZC-40)', () => {
  it('desfaz a conclusão: volta aberta com prazo, título e lead, sem concluidaEm, e o histórico registra', async () => {
    const row = seedTask({ leadId: new Types.ObjectId('888888888888888888888888') })
    await completeTask(sellerCtx(), String(row._id), NOW)
    vi.clearAllMocks()
    const reopened = await reopenTask(sellerCtx(), String(row._id), NOW)
    expect(reopened).toMatchObject({ status: 'aberta', prazo: '2026-10-22', titulo: 'Ligar para o cliente', leadId: '888888888888888888888888', concluidaEm: null })
    expect(reopened.historico.map((entry) => entry.tipo)).toEqual(['criada', 'concluida', 'reaberta'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Tarefa', acao: 'ATUALIZAR', antes: { status: 'concluida' }, depois: { status: 'aberta' } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'tasks-changed' }))
  })

  it('com o prazo já vencido volta como Atrasada', async () => {
    const row = seedTask({ prazo: '2026-10-19', status: 'concluida', concluidaEm: NOW })
    expect((await reopenTask(sellerCtx(), String(row._id), NOW)).status).toBe('atrasada')
  })

  it('tarefa aberta ou cancelada não reabre (409) e a de outro vendedor não aparece (404)', async () => {
    const open = seedTask()
    const cancelled = seedTask({ status: 'cancelada', motivoCancelamento: 'Desistiu' })
    const other = seedTask({ status: 'concluida', responsavelId: new Types.ObjectId(OTHER_SELLER) })
    await expect(reopenTask(sellerCtx(), String(open._id), NOW)).rejects.toMatchObject({ status: 409, code: 'TASK_NOT_DONE' })
    await expect(reopenTask(sellerCtx(), String(cancelled._id), NOW)).rejects.toMatchObject({ status: 409, code: 'TASK_NOT_DONE' })
    await expect(reopenTask(sellerCtx(), String(other._id), NOW)).rejects.toMatchObject({ status: 404 })
  })
})

describe('Lista agrupada por situação (ZC-40)', () => {
  function seedMixed() {
    seedTask({ titulo: 'Cancelada', status: 'cancelada' })
    seedTask({ titulo: 'Concluída antiga', status: 'concluida', concluidaEm: new Date('2026-10-01T12:00:00Z') })
    seedTask({ titulo: 'Pendente depois', prazo: '2026-10-25' })
    seedTask({ titulo: 'Atrasada recente', prazo: '2026-10-20' })
    seedTask({ titulo: 'Concluída nova', status: 'concluida', concluidaEm: new Date('2026-10-20T12:00:00Z') })
    seedTask({ titulo: 'Pendente hoje', prazo: '2026-10-21' })
    seedTask({ titulo: 'Atrasada antiga', prazo: '2026-10-10' })
  }

  it('"todas" vem em Atrasadas › Pendentes › Concluídas › Canceladas, com o total de cada grupo', async () => {
    seedMixed()
    const result = await listTasks(sellerCtx(), query({ situacao: 'todas' }), NOW)
    expect(result.items.map((task) => task.titulo)).toEqual(['Atrasada antiga', 'Atrasada recente', 'Pendente hoje', 'Pendente depois', 'Concluída nova', 'Concluída antiga', 'Cancelada'])
    expect(result.grupos).toEqual({ atrasada: 2, aberta: 2, concluida: 2, cancelada: 1 })
    expect(result.total).toBe(7)
  })

  it('paginação atravessa os grupos e os totais são do filtro inteiro, não da página', async () => {
    seedMixed()
    const first = await listTasks(sellerCtx(), query({ situacao: 'todas', limit: 3 }), NOW)
    expect(first.items.map((task) => task.titulo)).toEqual(['Atrasada antiga', 'Atrasada recente', 'Pendente hoje'])
    expect(first).toMatchObject({ total: 7, nextOffset: 3, grupos: { atrasada: 2, aberta: 2, concluida: 2, cancelada: 1 } })
    const second = await listTasks(sellerCtx(), query({ situacao: 'todas', offset: 3, limit: 3 }), NOW)
    expect(second.items.map((task) => task.titulo)).toEqual(['Pendente depois', 'Concluída nova', 'Concluída antiga'])
    expect(second.nextOffset).toBe(6)
    const last = await listTasks(sellerCtx(), query({ situacao: 'todas', offset: 6, limit: 3 }), NOW)
    expect(last.items.map((task) => task.titulo)).toEqual(['Cancelada'])
    expect(last.nextOffset).toBeNull()
  })

  it('"pendentes" segue com atrasadas e em dia pelo prazo; "concluidas" só conta o próprio grupo', async () => {
    seedMixed()
    const pending = await listTasks(sellerCtx(), query({ situacao: 'pendentes' }), NOW)
    expect(pending.items.map((task) => task.titulo)).toEqual(['Atrasada antiga', 'Atrasada recente', 'Pendente hoje', 'Pendente depois'])
    expect(pending.grupos).toEqual({ atrasada: 2, aberta: 2, concluida: 0, cancelada: 0 })
    const done = await listTasks(sellerCtx(), query({ situacao: 'concluidas' }), NOW)
    expect(done.items.map((task) => task.titulo)).toEqual(['Concluída nova', 'Concluída antiga'])
    expect(done.grupos).toEqual({ atrasada: 0, aberta: 0, concluida: 2, cancelada: 0 })
  })
})

describe('GET /api/{slug}/tasks', () => {
  it('404 para slug inexistente/sem acesso, 403 sem "Tarefas e Agenda" e 200', async () => {
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    const req = () => new NextRequest('http://x/api/acme/tasks')
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404, 'Não encontrado'))
    expect((await tasksRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['financeiro']))
    expect((await tasksRoute(req(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(sellerCtx())
    expect((await tasksRoute(req(), params)).status).toBe(200)
  })
})

describe('POST /api/{slug}/tasks/{id}/reopen (ZC-40)', () => {
  it('404 para slug inexistente/sem acesso, 403 sem "Tarefas e Agenda" e 200 reabrindo a concluída', async () => {
    const row = seedTask({ status: 'concluida', concluidaEm: NOW, prazo: '2099-01-10' })
    const params = { params: Promise.resolve({ slug: 'acme', id: String(row._id) }) }
    const req = () => new NextRequest(`http://x/api/acme/tasks/${String(row._id)}/reopen`, { method: 'POST', body: '{}' })
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404, 'Não encontrado'))
    expect((await reopenRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['financeiro']))
    expect((await reopenRoute(req(), params)).status).toBe(403)
    expect(mocks.tasks[0]!.status).toBe('concluida')
    mocks.requireCompany.mockResolvedValueOnce(sellerCtx())
    const ok = await reopenRoute(req(), params)
    expect(ok.status).toBe(200)
    expect((await ok.json()).data).toMatchObject({ id: String(row._id), status: 'aberta' })
  })

  it('a ferramenta tarefas_reabrir espelha a rota com a mesma permissão', () => {
    const tool = agendaTools.find((item) => item.name === 'tarefas_reabrir')
    expect(tool).toMatchObject({ kind: 'route', risco: 'write', permissoes: ['agenda.own'], method: 'POST', path: '/[slug]/tasks/[id]/reopen' })
  })
})
