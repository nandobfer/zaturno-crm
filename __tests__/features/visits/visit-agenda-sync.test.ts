import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'
import { matchesFilter } from '../../helpers/mongo-filter'

const mocks = vi.hoisted(() => ({
  visits: [] as Array<Record<string, unknown> & { _id: import('mongoose').Types.ObjectId }>,
  publish: vi.fn(),
}))

vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ error: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/lib/db/models/Visit', () => ({
  Visit: {
    findOne: (filter: Record<string, unknown>) => ({ lean: async () => mocks.visits.find((row) => matchesFilter(row, filter)) ?? null }),
    create: async (data: Record<string, unknown>) => {
      const row = { _id: new Types.ObjectId(), ...data }
      mocks.visits.push(row)
      return row
    },
    updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
      const row = mocks.visits.find((item) => matchesFilter(item, filter))
      if (row) Object.assign(row, update.$set)
      return { modifiedCount: row ? 1 : 0 }
    },
  },
}))

import { syncPlannedVisit } from '@/features/visits/services/visit-agenda-sync'
import type { IAppointment } from '@/lib/db/models/Appointment'

const COMPANY = '64b000000000000000000001'
const NOW = new Date('2026-10-28T15:00:00Z')
const appointment = (overrides: Partial<IAppointment> = {}) =>
  ({ _id: new Types.ObjectId('64b0000000000000000000aa'), tipo: 'visita', status: 'agendado', clientId: new Types.ObjectId(), filialId: null, leadId: null, responsavelId: new Types.ObjectId(), criadoPorId: new Types.ObjectId(), data: '2026-10-29', inicio: '09:00', fim: '10:00', ...overrides }) as unknown as IAppointment

beforeEach(() => {
  vi.clearAllMocks()
  mocks.visits = []
})

describe('Visita planejada pela Agenda (issue #51)', () => {
  it('compromisso Visita cria a visita planejada; reagendar acompanha; cancelar cancela', async () => {
    await syncPlannedVisit(COMPANY, appointment(), NOW)
    expect(mocks.visits[0]).toMatchObject({ status: 'planejada', origem: 'agenda', data: '2026-10-29', planejadaInicio: '09:00' })
    await syncPlannedVisit(COMPANY, appointment({ data: '2026-10-30', inicio: '14:00', fim: '15:00' }), NOW)
    expect(mocks.visits).toHaveLength(1)
    expect(mocks.visits[0]).toMatchObject({ data: '2026-10-30', planejadaInicio: '14:00' })
    await syncPlannedVisit(COMPANY, appointment({ status: 'cancelado' } as Partial<IAppointment>), NOW)
    expect(mocks.visits[0]).toMatchObject({ status: 'cancelada' })
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'visits-changed' }))
  })

  it('visita com check-in não muda com a Agenda; compromisso de outro tipo não cria visita', async () => {
    await syncPlannedVisit(COMPANY, appointment({ tipo: 'reuniao' }), NOW)
    expect(mocks.visits).toHaveLength(0)
    await syncPlannedVisit(COMPANY, appointment(), NOW)
    mocks.visits[0]!.status = 'em_andamento'
    await syncPlannedVisit(COMPANY, appointment({ data: '2026-11-05' }), NOW)
    expect(mocks.visits[0]).toMatchObject({ status: 'em_andamento', data: '2026-10-29' })
  })

  it('visita "Não realizada" volta a planejada quando o compromisso é reagendado para hoje ou depois', async () => {
    await syncPlannedVisit(COMPANY, appointment(), NOW)
    mocks.visits[0]!.status = 'nao_realizada'
    await syncPlannedVisit(COMPANY, appointment({ data: '2026-10-30' }), NOW)
    expect(mocks.visits[0]).toMatchObject({ status: 'planejada', data: '2026-10-30' })
  })
})
