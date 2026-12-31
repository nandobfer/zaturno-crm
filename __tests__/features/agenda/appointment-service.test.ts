import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { findChain, matchesFilter } from '../../helpers/mongo-filter'

const SELLER = '444444444444444444444444'
const OTHER_SELLER = '555555555555555555555555'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  appointments: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  types: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  clients: [] as Array<Record<string, unknown>>,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  visitsOn: false,
  leadExists: null as unknown,
  visits: [] as Array<Record<string, unknown>>,
  syncPlannedVisit: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/lib/db/models/Appointment', async () => {
  const { memoryModel } = await import('../../helpers/agenda-models')
  return { Appointment: memoryModel(() => mocks.appointments) }
})
vi.mock('@/lib/db/models/AppointmentType', async () => {
  const { memoryModel } = await import('../../helpers/agenda-models')
  const Model = memoryModel(() => mocks.types)
  return {
    AppointmentType: Object.assign(Model, {
      exists: async (filter: Record<string, unknown>) => (mocks.types.some((row) => matchesFilter(row, filter)) ? { _id: 'x' } : null),
      findOne: (filter: Record<string, unknown>) => {
        const found = () => mocks.types.find((row) => matchesFilter(row, filter)) ?? null
        const chain = { sort: () => chain, select: () => chain, lean: async () => found() }
        return chain
      },
    }),
  }
})
vi.mock('@/lib/db/models/Visit', () => ({ Visit: { find: (filter: Record<string, unknown>) => findChain(() => mocks.visits as never, filter) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: Record<string, unknown>) => findChain(() => mocks.clients, filter) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { exists: async () => mocks.leadExists } }))
vi.mock('@/features/visits/services/visit-settings-service', () => ({ getVisitSettings: async () => ({ ativo: mocks.visitsOn }) }))
vi.mock('@/features/visits/services/visit-agenda-sync', () => ({ syncPlannedVisit: mocks.syncPlannedVisit }))
vi.mock('@/features/clients/services/client-access', () => ({
  findScopedClient: async (_ctx: unknown, id: string) => mocks.clients.find((item) => String(item._id) === id),
}))
vi.mock('@/features/users/services/company-members', () => ({
  listCompanyMembers: async () => [
    { id: '999999999999999999999999', nome: 'Usuário Teste', email: 'u@x', filiais: ['111111111111111111111111'] },
    { id: SELLER, nome: 'Ana', email: 'a@x', filiais: ['111111111111111111111111'] },
    { id: OTHER_SELLER, nome: 'Bruno', email: 'b@x', filiais: ['222222222222222222222222'] },
  ],
}))

import { cancelAppointment, createAppointment, listAppointments, reassignAppointment, rescheduleAppointment, updateAppointment } from '@/features/agenda/services/appointment-service'
import { createAppointmentType, listAppointmentTypes, updateAppointmentType } from '@/features/agenda/services/appointment-type-service'
import { appointmentInputSchema, appointmentQuerySchema } from '@/features/agenda/schemas'
import { POST as appointmentsPost } from '@/app/api/[slug]/appointments/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'

const NOW = new Date('2026-10-21T15:00:00Z')
const CLIENT = '666666666666666666666666'
const input = (overrides: Record<string, unknown> = {}) => appointmentInputSchema.parse({ tipo: 'reuniao', clientId: CLIENT, data: '2026-10-23', inicio: '14:00', fim: '15:00', ...overrides })

function sellerCtx(id = SELLER) {
  const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])], { _id: { toString: () => id }, nome: 'Ana' }))
  return buildCompanyContext(auth, makeCompany())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.appointments = []
  mocks.types = []
  mocks.visitsOn = false
  mocks.leadExists = null
  mocks.visits = []
  mocks.clients = [{ _id: new Types.ObjectId(CLIENT), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), razaoSocial: 'Fazenda Boa Vista' }]
})

describe('Compromissos (issue #89)', () => {
  it('agenda para si, grava o instante UTC e mostra o tipo fixo com cor', async () => {
    const item = await createAppointment(sellerCtx(), input(), NOW)
    expect(item).toMatchObject({ tipoNome: 'Reunião', cor: 'azul', inicioEm: '2026-10-23T17:00:00.000Z', fimEm: '2026-10-23T18:00:00.000Z', responsavelId: SELLER })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'appointments-changed' }))
  })

  it('compromisso com lead leva o fato para as conversões do Marketing; sem lead, não (ZC-95)', async () => {
    await createAppointment(sellerCtx(), input(), NOW)
    expect(mocks.appointments[0]!.marketing).toBeUndefined()
    mocks.leadExists = { _id: 'l' }
    const leadId = String(new Types.ObjectId())
    await createAppointment(sellerCtx(), input({ leadId }), NOW)
    expect(mocks.appointments[1]!.marketing).toMatchObject({ estado: 'pendente', proximaEm: NOW, validoEm: NOW, fatos: [{ acao: 'agendado', em: NOW, tipo: 'reuniao', inicioEm: new Date('2026-10-23T17:00:00Z') }] })
  })

  it('cancelar com a leitura anterior a um vínculo devolve conflito, e repetir leva o cancelamento ao Marketing (ZC-95)', async () => {
    const { id } = await createAppointment(sellerCtx(), input(), NOW)
    const leadId = new Types.ObjectId()
    // O motivo é lido depois do compromisso e antes da gravação: é quando a outra requisição vincula o lead.
    const racing = { get motivo() { mocks.appointments[0] = { ...mocks.appointments[0]!, leadId }; return null } }
    await expect(cancelAppointment(sellerCtx(), id, racing, NOW)).rejects.toMatchObject({ status: 409, code: 'STALE_APPOINTMENT' })
    const row = mocks.appointments[0]!
    expect(row.status).toBe('agendado')
    await cancelAppointment(sellerCtx(), id, { motivo: null }, NOW)
    expect(row['marketing.fatos']).toMatchObject([{ acao: 'cancelado', leadId }])
    await expect(cancelAppointment(sellerCtx(), id, { motivo: null }, NOW)).rejects.toMatchObject({ code: 'APPOINTMENT_CANCELLED' })
  })

  it('fim antes do início não grava e aponta o campo Fim (critério 5)', async () => {
    await expect(rescheduleAppointment(sellerCtx(), String((await createAppointment(sellerCtx(), input(), NOW)).id), { data: '2026-10-23', inicio: '16:00', fim: '15:00' }, NOW)).rejects.toMatchObject({
      status: 422,
      details: { fieldErrors: [expect.objectContaining({ field: 'fim' })] },
    })
    const update = await updateAppointment(sellerCtx(), String(mocks.appointments[0]!._id), { inicio: '15:30' }, NOW).catch((error: unknown) => error)
    expect(update).toMatchObject({ status: 422 })
  })

  it('reagendar mantém o resto e registra de/para no histórico', async () => {
    const created = await createAppointment(sellerCtx(), input(), NOW)
    const moved = await rescheduleAppointment(sellerCtx(), created.id, { data: '2026-10-24', inicio: '09:00', fim: '10:00' }, NOW)
    expect(moved).toMatchObject({ data: '2026-10-24', inicio: '09:00', fim: '10:00', inicioEm: '2026-10-24T12:00:00.000Z' })
    expect(moved.historico.at(-1)).toMatchObject({ tipo: 'reagendado', antes: '23/10 14:00', depois: '24/10 09:00' })
  })

  it('Visita só com Visitas ligado (cria a visita planejada) e tipo desativado não entra em compromisso novo, mas os antigos continuam', async () => {
    await expect(createAppointment(sellerCtx(), input({ tipo: 'visita' }), NOW)).rejects.toMatchObject({ status: 422, code: 'VISITS_DISABLED' })
    expect((await listAppointmentTypes(sellerCtx())).find((type) => type.id === 'visita')).toMatchObject({ ativo: false })
    mocks.visitsOn = true
    const visit = await createAppointment(sellerCtx(), input({ tipo: 'visita' }), NOW)
    expect(visit).toMatchObject({ tipo: 'visita', tipoNome: 'Visita' })
    expect(mocks.syncPlannedVisit).toHaveBeenCalledWith(IDS.companyA, expect.objectContaining({ tipo: 'visita' }))
    expect((await listAppointmentTypes(sellerCtx())).find((type) => type.id === 'visita')).toMatchObject({ ativo: true })
    // A visita ligada vem no compromisso (o detalhe e o Meu dia decidem o botão pelo status); outros tipos: null.
    mocks.visits = [{ _id: new Types.ObjectId(), companyId: new Types.ObjectId(IDS.companyA), appointmentId: new Types.ObjectId(visit.id), status: 'realizada', createdAt: new Date() }]
    const listed = await listAppointments(sellerCtx(), appointmentQuerySchema.parse({}), NOW)
    expect(listed.items.find((row) => row.id === visit.id)!.visita).toMatchObject({ status: 'realizada' })
    expect(listed.items.find((row) => row.tipo !== 'visita')?.visita ?? null).toBeNull()
    const typeId = new Types.ObjectId()
    mocks.types = [{ _id: typeId, companyId: IDS.companyA, nome: 'Demonstração', chave: 'demonstracao', cor: 'roxo', ativo: true, ordem: 1 }]
    const old = await createAppointment(sellerCtx(), input({ tipo: String(typeId) }), NOW)
    mocks.types[0]!.ativo = false
    await expect(createAppointment(sellerCtx(), input({ tipo: String(typeId) }), NOW)).rejects.toMatchObject({ code: 'APPOINTMENT_TYPE_INACTIVE' })
    const list = await listAppointments(sellerCtx(), appointmentQuerySchema.parse({}), NOW)
    expect(list.items.find((item) => item.id === old.id)).toMatchObject({ tipoNome: 'Demonstração', cor: 'roxo' })
    // Editar sem trocar o tipo continua valendo.
    expect((await updateAppointment(sellerCtx(), old.id, { observacoes: 'Levar catálogo' }, NOW)).observacoes).toBe('Levar catálogo')
  })

  it('vendedor só vê os próprios; gerente vê a equipe e repassa (histórico)', async () => {
    const own = await createAppointment(sellerCtx(), input(), NOW)
    const other = await createAppointment(sellerCtx(OTHER_SELLER), input({ inicio: '16:00', fim: '17:00' }), NOW)
    const mine = await listAppointments(sellerCtx(), appointmentQuerySchema.parse({}), NOW)
    expect(mine.items.map((item) => item.id)).toEqual([own.id])
    await expect(listAppointments(sellerCtx(), appointmentQuerySchema.parse({ visao: 'equipe' }), NOW)).rejects.toMatchObject({ status: 403 })
    const team = await listAppointments(companyCtx(['gerente']), appointmentQuerySchema.parse({ visao: 'equipe' }), NOW)
    expect(team.items.map((item) => item.id)).toEqual([own.id, other.id])
    const moved = await reassignAppointment(companyCtx(['gerente']), other.id, SELLER, NOW)
    expect(moved.historico.at(-1)).toMatchObject({ tipo: 'repassado', paraNome: 'Ana' })
  })
})

describe('Tipos de compromisso (Configurações › Carteira)', () => {
  it('lista os fixos primeiro; nome repetido ou de tipo fixo é recusado; fixo não se edita', async () => {
    const ctx = companyCtx(['diretoria'])
    const created = await createAppointmentType(ctx, { nome: 'Demonstração', cor: 'roxo', ativo: true })
    expect((await listAppointmentTypes(ctx)).map((type) => type.nome)).toEqual(['Reunião', 'Ligação', 'Visita', 'Demonstração'])
    await expect(createAppointmentType(ctx, { nome: 'demonstraçao', cor: 'azul', ativo: true })).rejects.toMatchObject({ status: 409, code: 'APPOINTMENT_TYPE_DUPLICATE' })
    await expect(createAppointmentType(ctx, { nome: 'Reuniao', cor: 'azul', ativo: true })).rejects.toMatchObject({ code: 'APPOINTMENT_TYPE_RESERVED' })
    await expect(updateAppointmentType(ctx, 'reuniao', { nome: 'Outro' })).rejects.toMatchObject({ status: 422, code: 'APPOINTMENT_TYPE_FIXED' })
    expect((await updateAppointmentType(ctx, created.id, { ativo: false })).ativo).toBe(false)
  })
})

describe('POST /api/{slug}/appointments', () => {
  it('404 para slug inexistente/sem acesso, 400 com fim antes do início (no campo fim) e 201', async () => {
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    const post = (body: unknown) => new NextRequest('http://x/api/acme/appointments', { method: 'POST', body: JSON.stringify(body) })
    const body = { tipo: 'reuniao', clientId: CLIENT, data: '2026-10-23', inicio: '14:00', fim: '15:00' }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404, 'Não encontrado'))
    expect((await appointmentsPost(post(body), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(sellerCtx())
    const invalid = await appointmentsPost(post({ ...body, fim: '13:00' }), params)
    expect(invalid.status).toBe(400)
    expect(JSON.stringify(await invalid.json())).toContain('fim')
    mocks.requireCompany.mockResolvedValueOnce(sellerCtx())
    expect((await appointmentsPost(post(body), params)).status).toBe(201)
  })
})
