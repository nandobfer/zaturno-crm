import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'
import { matchesFilter, sortDocs } from '../../helpers/mongo-filter'

type Doc = Record<string, unknown> & { _id: Types.ObjectId }

const mocks = vi.hoisted(() => ({
  visits: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  clients: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  proposals: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  settings: { ativo: true } as Record<string, unknown>,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  touch: vi.fn(),
  requireCompany: vi.fn(),
}))

function chain<T>(get: () => T) {
  const self = { sort: () => self, select: () => self, limit: () => self, lean: async () => get() }
  return self
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/lib/storage/s3', () => ({ getUploadUrl: async () => 'https://upload', getFileUrl: async (key: string) => `https://files/${key}` }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: mocks.touch }))
vi.mock('@/features/clients/services/client-access', () => ({
  findScopedClient: async (_ctx: unknown, id: string) => {
    const found = mocks.clients.find((item) => String(item._id) === id)
    if (!found) {
      const { DomainError } = await import('@/lib/auth/company-route')
      throw new DomainError(404, 'Cliente não encontrado')
    }
    return found
  },
}))
vi.mock('@/features/visits/services/visit-settings-service', async () => {
  const { DomainError } = await import('@/lib/auth/company-route')
  const { defaultSettings } = await import('../../helpers/visit-settings')
  const get = async () => ({ ...defaultSettings(), ...mocks.settings })
  return {
    getVisitSettings: get,
    assertVisitsEnabled: async () => {
      const settings = await get()
      if (!settings.ativo) throw new DomainError(422, 'Visitas está desligado nesta empresa.', 'VISITS_DISABLED')
      return settings
    },
  }
})
vi.mock('@/lib/db/models/Visit', async () => {
  const { memoryModel } = await import('../../helpers/agenda-models')
  const Base = memoryModel(() => mocks.visits)
  return {
    Visit: Object.assign(Base, {
      findOne: (filter: Record<string, unknown>) => chain(() => mocks.visits.find((row) => matchesFilter(row, filter)) ?? null),
      find: (filter: Record<string, unknown>) => {
        let sort: Record<string, 1 | -1> = {}
        const self = { sort: (value: Record<string, 1 | -1>) => ((sort = value), self), skip: () => self, limit: () => self, lean: async () => sortDocs(mocks.visits.filter((row) => matchesFilter(row, filter)), sort) }
        return self
      },
      countDocuments: async (filter: Record<string, unknown>) => mocks.visits.filter((row) => matchesFilter(row, filter)).length,
    }),
  }
})
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: Record<string, unknown>) => chain(() => mocks.clients.filter((row) => matchesFilter(row, filter))),
    findOne: (filter: Record<string, unknown>) => chain(() => mocks.clients.find((row) => matchesFilter(row, filter)) ?? null),
    updateOne: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $max?: Record<string, Date> }) => {
      const row = mocks.clients.find((item) => matchesFilter(item, filter))
      if (!row) return { modifiedCount: 0 }
      Object.assign(row, update.$set ?? {})
      for (const [key, value] of Object.entries(update.$max ?? {})) if (!row[key] || (row[key] as Date) < value) row[key] = value
      return { modifiedCount: 1 }
    },
  },
}))
vi.mock('@/lib/db/models/Proposal', () => ({
  Proposal: {
    find: (filter: Record<string, unknown>) => chain(() => mocks.proposals.filter((row) => matchesFilter(row, filter))),
    findOne: (filter: Record<string, unknown>) => chain(() => mocks.proposals.find((row) => matchesFilter(row, filter)) ?? null),
  },
}))

import { checkIn, checkOut, correctClientLocation } from '@/features/visits/services/visit-checkin-service'
import { getCurrentVisit, listVisits } from '@/features/visits/services/visit-service'
import { checkinSchema, checkoutSchema, visitQuerySchema } from '@/features/visits/schemas'
import { visitPhotoPrefix } from '@/lib/storage/keys'
import { GET as visitsGet } from '@/app/api/[slug]/visits/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeUser, vinculo } from '../../helpers/auth'

const SELLER = '444444444444444444444444'
const CLIENT = '666666666666666666666666'
const CLIENT_2 = '777777777777777777777777'
const NOW = new Date('2026-10-28T15:00:00Z')
const SEDE = { latitude: -23.55052, longitude: -46.633308 }

function sellerCtx(id = SELLER) {
  const auth = buildAuthContext(makeUser(['vendedor'], [vinculo(IDS.companyA, [IDS.branch1])], { _id: { toString: () => id }, nome: 'Ana' }))
  return buildCompanyContext(auth, makeCompany())!
}

const newId = () => String(new Types.ObjectId())
const checkinInput = (overrides: Record<string, unknown> = {}) => checkinSchema.parse({ id: newId(), clientId: CLIENT, em: '2026-10-28T14:30:00.000Z', localizacao: SEDE, fotos: [], ...overrides })
const checkoutInput = (overrides: Record<string, unknown> = {}) => checkoutSchema.parse({ em: '2026-10-28T14:55:00.000Z', resultado: 'venda', ...overrides })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.visits = []
  mocks.proposals = []
  mocks.settings = { ativo: true }
  mocks.clients = [
    { _id: new Types.ObjectId(CLIENT), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), razaoSocial: 'Fazenda Boa Vista', localizacao: null, ultimaVisitaEm: null, importancia: { nivel: 'media' } },
    { _id: new Types.ObjectId(CLIENT_2), companyId: IDS.companyA, filialId: new Types.ObjectId(IDS.branch1), razaoSocial: 'Sítio Verde', localizacao: { ...SEDE, origem: 'manual', atualizadoEm: NOW }, ultimaVisitaEm: null },
  ]
})

describe('Check-in (issue #51)', () => {
  it('cliente sem localização: o primeiro check-in com localização vira a localização do cliente, sem comparar o raio', async () => {
    const visit = await checkIn(sellerCtx(), checkinInput(), NOW)
    expect(visit).toMatchObject({ status: 'em_andamento', clientNome: 'Fazenda Boa Vista', checkin: { distanciaMetros: null, definiuLocalizacaoCliente: true } })
    expect(mocks.clients[0]!.localizacao).toMatchObject({ latitude: SEDE.latitude, origem: 'checkin' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Visita', acao: 'CHECKIN' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', antes: { localizacao: null } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'visits-changed' }))
  })

  it('fora do raio exige a justificativa com a distância; com ela, grava "fora do raio"', async () => {
    const longe = { latitude: SEDE.latitude - 0.01, longitude: SEDE.longitude }
    await expect(checkIn(sellerCtx(), checkinInput({ clientId: CLIENT_2, localizacao: longe }), NOW)).rejects.toMatchObject({
      status: 422,
      code: 'VISIT_JUSTIFICATION_REQUIRED',
      message: expect.stringMatching(/^Você está a 1,1 km do cliente\. Informe o motivo\.$/),
    })
    const visit = await checkIn(sellerCtx(), checkinInput({ clientId: CLIENT_2, localizacao: longe, justificativa: 'Atendimento na lavoura' }), NOW)
    expect(visit.checkin).toMatchObject({ foraDoRaio: true, raioMetros: 300, justificativa: 'Atendimento na lavoura' })
    expect(visit.checkin!.distanciaMetros).toBeGreaterThan(1000)
  })

  it('feito sem internet fora do raio e sem justificativa: grava com a justificativa pendente em vez de recusar', async () => {
    const longe = { latitude: SEDE.latitude - 0.01, longitude: SEDE.longitude }
    const visit = await checkIn(sellerCtx(), checkinInput({ clientId: CLIENT_2, localizacao: longe, offline: true }), NOW)
    expect(visit).toMatchObject({ status: 'em_andamento', checkin: { foraDoRaio: true, justificativa: null, justificativaPendente: true } })
  })

  it('horário antigo: aceito até 30 dias se feito sem internet; com internet, só desde o dia anterior', async () => {
    await expect(checkIn(sellerCtx(), checkinInput({ em: '2026-10-24T14:00:00.000Z' }), NOW)).rejects.toMatchObject({ status: 422, code: 'VISIT_TOO_OLD' })
    const visit = await checkIn(sellerCtx(), checkinInput({ em: '2026-10-24T14:00:00.000Z', offline: true }), NOW)
    expect(visit).toMatchObject({ data: '2026-10-24', checkin: { offline: true } })
    const done = await checkOut(sellerCtx(), visit.id, checkoutInput({ em: '2026-10-24T15:00:00.000Z', offline: true }), NOW)
    expect(done.visit).toMatchObject({ status: 'realizada', checkout: { duracaoMin: 60 } })
  })

  it('só com foto não compara o raio; sem localização nem foto não passa no schema', async () => {
    const id = newId()
    const visit = await checkIn(sellerCtx(), checkinInput({ id, clientId: CLIENT_2, localizacao: null, fotos: [`${visitPhotoPrefix(IDS.companyA, id)}a.jpg`] }), NOW)
    expect(visit.checkin).toMatchObject({ localizacao: null, distanciaMetros: null, foraDoRaio: false })
    expect(checkinSchema.safeParse({ id: newId(), clientId: CLIENT, em: NOW.toISOString(), localizacao: null, fotos: [] }).success).toBe(false)
  })

  it('foto de outra visita ou empresa é recusada', async () => {
    await expect(checkIn(sellerCtx(), checkinInput({ localizacao: null, fotos: ['companies/outra/visits/x/a.jpg'] }), NOW)).rejects.toMatchObject({ status: 422, code: 'VISIT_PHOTO_INVALID' })
  })

  it('uma visita aberta por vez, com o nome do cliente', async () => {
    await checkIn(sellerCtx(), checkinInput(), NOW)
    await expect(checkIn(sellerCtx(), checkinInput({ clientId: CLIENT_2 }), NOW)).rejects.toMatchObject({ status: 409, code: 'VISIT_IN_PROGRESS', message: 'Você tem uma visita em andamento em Fazenda Boa Vista. Faça o check-out antes.' })
  })

  it('reenvio da fila (mesmo id) não duplica a visita', async () => {
    const input = checkinInput()
    const first = await checkIn(sellerCtx(), input, NOW)
    const again = await checkIn(sellerCtx(), input, NOW)
    expect(again.id).toBe(first.id)
    expect(mocks.visits).toHaveLength(1)
  })

  it('realiza a visita planejada de hoje (compromisso Visita) em vez de criar outra', async () => {
    const plannedId = new Types.ObjectId()
    mocks.visits.push({ _id: plannedId, companyId: new Types.ObjectId(IDS.companyA), clientId: new Types.ObjectId(CLIENT), vendedorId: new Types.ObjectId(SELLER), appointmentId: new Types.ObjectId(), status: 'planejada', data: '2026-10-28', origem: 'agenda', checkin: null, checkout: null })
    const input = checkinInput()
    const visit = await checkIn(sellerCtx(), input, NOW)
    expect(visit.id).toBe(String(plannedId))
    expect(mocks.visits).toHaveLength(1)
    expect(mocks.visits[0]).toMatchObject({ status: 'em_andamento', aliasId: input.id })
  })

  it('regressão: compromisso com a visita já realizada recusa novo check-in (409) e não cria outra visita', async () => {
    const appointmentId = String(new Types.ObjectId())
    const plannedId = new Types.ObjectId()
    mocks.visits.push({ _id: plannedId, companyId: new Types.ObjectId(IDS.companyA), clientId: new Types.ObjectId(CLIENT), vendedorId: new Types.ObjectId(SELLER), appointmentId: new Types.ObjectId(appointmentId), status: 'planejada', data: '2026-10-28', origem: 'agenda', checkin: null, checkout: null })
    const opened = await checkIn(sellerCtx(), checkinInput({ appointmentId }), NOW)
    await checkOut(sellerCtx(), opened.id, checkoutInput(), NOW)
    await expect(checkIn(sellerCtx(), checkinInput({ appointmentId }), NOW)).rejects.toMatchObject({ status: 409, code: 'VISIT_ALREADY_CLOSED', message: 'Esta visita já foi registrada.' })
    // Sem o compromisso, a visita encerrada de hoje também não é reaproveitada: nasce uma visita na hora.
    const fresh = await checkIn(sellerCtx(), checkinInput(), NOW)
    expect(fresh.id).not.toBe(String(plannedId))
    expect(mocks.visits.filter((row) => String(row.appointmentId) === appointmentId)).toHaveLength(1)
  })

  it('visita "Não realizada": recusada sem o check-in atrasado (reagendar) e realizada com a opção ligada', async () => {
    const appointmentId = String(new Types.ObjectId())
    const missedId = new Types.ObjectId()
    mocks.visits.push({ _id: missedId, companyId: new Types.ObjectId(IDS.companyA), clientId: new Types.ObjectId(CLIENT), vendedorId: new Types.ObjectId(SELLER), appointmentId: new Types.ObjectId(appointmentId), status: 'nao_realizada', data: '2026-10-27', origem: 'agenda', checkin: null, checkout: null })
    await expect(checkIn(sellerCtx(), checkinInput({ appointmentId }), NOW)).rejects.toMatchObject({ status: 409, code: 'VISIT_MISSED' })
    expect(mocks.visits).toHaveLength(1)
    mocks.settings = { ativo: true, checkinAtrasado: true }
    const visit = await checkIn(sellerCtx(), checkinInput({ appointmentId }), NOW)
    expect(visit.id).toBe(String(missedId))
    expect(mocks.visits[0]).toMatchObject({ status: 'em_andamento' })
  })

  it('regressão: check-in sem internet no dia planejado, enviado depois da meia-noite, realiza a visita "Não realizada"', async () => {
    const appointmentId = String(new Types.ObjectId())
    const plannedId = new Types.ObjectId()
    // A rotina da meia-noite já marcou a visita de ontem como "Não realizada"; o check-in foi feito ontem às 16h.
    mocks.visits.push({ _id: plannedId, companyId: new Types.ObjectId(IDS.companyA), clientId: new Types.ObjectId(CLIENT), vendedorId: new Types.ObjectId(SELLER), appointmentId: new Types.ObjectId(appointmentId), status: 'nao_realizada', data: '2026-10-27', origem: 'agenda', checkin: null, checkout: null })
    const visit = await checkIn(sellerCtx(), checkinInput({ appointmentId, em: '2026-10-27T19:00:00.000Z', offline: true }), NOW)
    expect(visit.id).toBe(String(plannedId))
    expect(mocks.visits).toHaveLength(1)
    expect(mocks.visits[0]).toMatchObject({ status: 'em_andamento' })
  })

  it('Visitas desligado: 422; horário adiantado do aparelho: 422', async () => {
    mocks.settings = { ativo: false }
    await expect(checkIn(sellerCtx(), checkinInput(), NOW)).rejects.toMatchObject({ status: 422, code: 'VISITS_DISABLED' })
    mocks.settings = { ativo: true }
    await expect(checkIn(sellerCtx(), checkinInput({ em: '2026-10-28T16:00:00.000Z' }), NOW)).rejects.toMatchObject({ status: 422, code: 'VISIT_CLOCK_AHEAD' })
  })
})

describe('Check-out (issue #51)', () => {
  it('grava resultado e duração, conta como contato da carteira e sugere a nova visita no ciclo em "Sem venda"', async () => {
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    const result = await checkOut(sellerCtx(), opened.id, checkoutInput({ resultado: 'sem_venda', motivo: { id: 'preco' } }), NOW)
    expect(result.visit).toMatchObject({ status: 'realizada', checkout: { resultado: 'sem_venda', duracaoMin: 25, motivo: { id: 'preco', nome: 'Preço' } } })
    expect(result.proximoPasso).toMatchObject({ tipo: 'visita', data: '2026-11-27' })
    expect(mocks.clients[0]!.ultimaVisitaEm).toEqual(new Date('2026-10-28T14:55:00.000Z'))
    expect(mocks.touch).toHaveBeenCalledWith(IDS.companyA, expect.anything(), new Date('2026-10-28T14:55:00.000Z'))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Visita', acao: 'CHECKOUT' }))
  })

  it('formulário da empresa: campo obrigatório vazio é recusado no campo', async () => {
    mocks.settings = { ativo: true, formulario: [{ id: 'area', nome: 'Área', tipo: 'numero', obrigatorio: true, opcoes: [] }] }
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    await expect(checkOut(sellerCtx(), opened.id, checkoutInput(), NOW)).rejects.toMatchObject({ status: 422, code: 'VISIT_FORM_INVALID', details: { fieldErrors: [expect.objectContaining({ field: 'respostas.area' })] } })
    const done = await checkOut(sellerCtx(), opened.id, checkoutInput({ respostas: { area: 120 } }), NOW)
    expect(done.visit.checkout!.respostas).toEqual([{ campoId: 'area', nome: 'Área', tipo: 'numero', valor: 120 }])
  })

  it('Proposta liga a proposta criada na visita e sugere o retorno no prazo dela', async () => {
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    mocks.proposals.push({ _id: new Types.ObjectId(), companyId: new Types.ObjectId(IDS.companyA), clientId: new Types.ObjectId(CLIENT), numero: 'PR-0007', versao: 1, validaAte: new Date('2026-11-10T12:00:00Z'), createdAt: new Date('2026-10-28T14:40:00Z') })
    const result = await checkOut(sellerCtx(), opened.id, checkoutInput({ resultado: 'proposta' }), NOW)
    expect(result.visit.checkout!.proposal).toMatchObject({ numero: 'PR-0007' })
    expect(result.proximoPasso).toMatchObject({ tipo: 'tarefa', prazo: '2026-11-10', titulo: 'Retorno da proposta PR-0007' })
  })

  it('check-out feito sem internet antes da meia-noite fecha a visita "Sem check-out"; reenvio volta igual', async () => {
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    mocks.visits[0]!.status = 'sem_checkout'
    const later = new Date('2026-10-29T09:00:00Z')
    const input = checkoutInput({ offline: true })
    const result = await checkOut(sellerCtx(), opened.id, input, later)
    expect(result.visit).toMatchObject({ status: 'realizada', checkout: { aposFechamento: true, offline: true } })
    const replay = await checkOut(sellerCtx(), opened.id, input, later)
    expect(replay.visit.id).toBe(opened.id)
  })

  it('visita de outra pessoa não é encontrada', async () => {
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    await expect(checkOut(sellerCtx('555555555555555555555555'), opened.id, checkoutInput(), NOW)).rejects.toMatchObject({ status: 404 })
  })
})

describe('Leitura e localização (issue #51)', () => {
  it('lista as próprias visitas, filtra por resultado e devolve a visita em andamento', async () => {
    const opened = await checkIn(sellerCtx(), checkinInput(), NOW)
    expect((await getCurrentVisit(sellerCtx())).visit).toMatchObject({ id: opened.id })
    await checkOut(sellerCtx(), opened.id, checkoutInput(), NOW)
    expect((await getCurrentVisit(sellerCtx())).visit).toBeNull()
    expect((await listVisits(sellerCtx(), visitQuerySchema.parse({}))).items).toHaveLength(1)
    expect((await listVisits(sellerCtx(), visitQuerySchema.parse({ resultado: ['sem_venda'] }))).items).toHaveLength(0)
  })

  it('vendedor não vê as visitas da equipe (403)', async () => {
    await expect(listVisits(sellerCtx(), visitQuerySchema.parse({ visao: 'equipe' }))).rejects.toMatchObject({ status: 403, code: 'VISITS_TEAM_FORBIDDEN' })
  })

  it('correção da localização do cliente é auditada com antes e depois', async () => {
    await correctClientLocation(sellerCtx(), CLIENT_2, { latitude: -10, longitude: -50 }, NOW)
    expect(mocks.clients[1]!.localizacao).toMatchObject({ latitude: -10, origem: 'manual' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', antes: { localizacao: expect.objectContaining({ origem: 'manual' }) }, depois: { localizacao: { latitude: -10, longitude: -50, origem: 'manual' } } }))
  })

  it('slug inexistente ou sem acesso responde 404 (mesma página genérica)', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    const res = await visitsGet(new NextRequest('http://x/api/nao-existe/visits'), { params: Promise.resolve({ slug: 'nao-existe' }) })
    expect(res.status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['financeiro']))
    const forbidden = await visitsGet(new NextRequest('http://x/api/acme/visits'), { params: Promise.resolve({ slug: 'acme' }) })
    expect(forbidden.status).toBe(403)
  })
})

export type { Doc }
