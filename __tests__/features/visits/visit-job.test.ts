import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  visits: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  settings: [] as Array<Record<string, unknown>>,
  windowOpen: false,
  send: vi.fn(),
  personal: vi.fn(),
  publish: vi.fn(),
  recordAudit: vi.fn(),
  number: { id: '64b0000000000000000000aa', ativo: true } as Record<string, unknown> | 'inactive' | null,
}))

const chain = <T,>(get: () => T) => {
  const self = { select: () => self, limit: () => self, lean: async () => get() }
  return self
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: mocks.personal, publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/features/my-day/services/morning-summary-job', () => ({ hasOpenWindow: async () => mocks.windowOpen }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.send }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
vi.mock('@/lib/db/models/PortfolioSettings', () => ({ PortfolioSettings: { find: () => chain(() => mocks.settings) } }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: () => chain(() => [{ _id: COMPANY, slug: 'acme', nome: 'Acme' }]) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { findById: () => chain(() => ({ nome: 'Ana Souza', telefone: '+5511999998888' })) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => ({ razaoSocial: 'Fazenda Boa Vista' })) } }))
vi.mock('@/lib/db/models/Visit', () => ({
  Visit: {
    find: (filter: Record<string, unknown>) => chain(() => mocks.visits.filter((row) => matchesFilter(row, filter))),
    updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      const row = mocks.visits.find((item) => matchesFilter(item, filter))
      if (!row) return { modifiedCount: 0 }
      Object.assign(row, update.$set)
      return { modifiedCount: 1 }
    },
  },
}))

const COMPANY = new Types.ObjectId('64b000000000000000000001')
const SELLER = new Types.ObjectId('444444444444444444444444')
const NOW = new Date('2026-10-28T19:00:00Z')

import { runVisitRoutine } from '@/features/visits/services/visit-job'

const visit = (overrides: Record<string, unknown>) => ({ _id: new Types.ObjectId(), companyId: COMPANY, clientId: new Types.ObjectId(), vendedorId: SELLER, lembreteEm: null, checkout: null, ...overrides })
const template = { templateId: 't1', name: 'lembrete_visita', language: 'pt_BR', header: null, body: { text: 'Oi {{1}}, feche a visita em {{2}}.' }, buttons: [], variaveis: { 'body.1': { tipo: 'vendedor', campo: 'primeiroNome' }, 'body.2': { tipo: 'visita', campo: 'cliente' } } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.windowOpen = false
  mocks.send.mockResolvedValue({ status: 'sent' })
  mocks.number = { id: '64b0000000000000000000aa', ativo: true }
  mocks.settings = [{ companyId: COMPANY, visitas: { ativo: true, lembreteTemplate: template, whatsappNumberId: '64b0000000000000000000aa' } }]
  mocks.visits = []
})

describe('Rotina visitas (issue #51)', () => {
  it('lembra a visita aberta há 4 horas uma vez só: texto com a janela aberta e aviso no CRM', async () => {
    mocks.windowOpen = true
    mocks.visits = [visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T14:30:00Z') } }), visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T17:30:00Z') } })]
    const summary = await runVisitRoutine(NOW)
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ whatsappNumberId: '64b0000000000000000000aa', origem: 'automatico', payload: { type: 'text', text: 'Sua visita em Fazenda Boa Vista ainda está aberta. Faça o check-out.' }, idempotencyKey: `visita-lembrete:${String(mocks.visits[0]!._id)}` }))
    expect(mocks.personal).toHaveBeenCalledWith(['private-user-444444444444444444444444'], 'visit-reminder', expect.objectContaining({ clientNome: 'Fazenda Boa Vista' }), String(COMPANY))
    expect(summary).toContain('Lembretes no WhatsApp: 1')
    await runVisitRoutine(NOW)
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })

  it('fora da janela usa o template configurado; sem template fica só o aviso no CRM', async () => {
    mocks.visits = [visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T14:00:00Z') } })]
    await runVisitRoutine(NOW)
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ type: 'template', templateName: 'lembrete_visita', parameters: { '1': 'Ana', '2': 'Fazenda Boa Vista' } }) }))
    mocks.send.mockClear()
    mocks.settings = [{ companyId: COMPANY, visitas: { ativo: true, lembreteTemplate: null, whatsappNumberId: '64b0000000000000000000aa' } }]
    mocks.visits = [visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T14:00:00Z') } })]
    expect(await runVisitRoutine(NOW)).toContain('só no CRM: 1')
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('à meia-noite: em andamento de ontem vira "Sem check-out" e planejada de ontem vira "Não realizada"', async () => {
    mocks.visits = [
      visit({ status: 'em_andamento', data: '2026-10-27', lembreteEm: new Date(), checkin: { em: new Date('2026-10-27T20:00:00Z') } }),
      visit({ status: 'planejada', data: '2026-10-27', checkin: null }),
      visit({ status: 'planejada', data: '2026-10-28', checkin: null }),
    ]
    const summary = await runVisitRoutine(NOW)
    expect(mocks.visits.map((item) => item.status)).toEqual(['sem_checkout', 'nao_realizada', 'planejada'])
    expect(mocks.visits[0]!.fechadaAutomaticamenteEm).toEqual(NOW)
    expect(summary).toContain('sem check-out: 1; não realizadas: 1')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Visita', acao: 'ENCERRAR', depois: { status: 'sem_checkout' } }))
  })

  it('ZC-37: número de envio desativado: só o aviso no CRM e o motivo no relatório da rotina', async () => {
    mocks.number = 'inactive'
    mocks.visits = [visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T14:00:00Z') } })]
    const summary = await runVisitRoutine(NOW)
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.personal).toHaveBeenCalled()
    expect(summary).toContain('só no CRM: 1')
    expect(summary).toContain('Sem número de envio: Acme: O número de envio configurado está desativado.')
  })

  it('empresa com Visitas desligado não recebe lembrete', async () => {
    mocks.settings = []
    mocks.visits = [visit({ status: 'em_andamento', data: '2026-10-28', checkin: { em: new Date('2026-10-28T14:00:00Z') } })]
    await runVisitRoutine(NOW)
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.personal).not.toHaveBeenCalled()
  })
})
