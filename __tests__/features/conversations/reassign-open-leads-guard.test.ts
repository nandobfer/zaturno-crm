import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** ZC-90 F8: lead da campanha "Agente Atendente" — a guarda de "sem responsável e em andamento" vale também na gravação. */

const mocks = vi.hoisted(() => ({ leads: [] as Array<Record<string, unknown>>, updateOne: vi.fn(), find: vi.fn(), recordLeadEvent: vi.fn(), publishLeadAssigned: vi.fn(), recordAudit: vi.fn() }))

vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (filter: unknown) => (mocks.find(filter), { lean: async () => mocks.leads }), updateOne: mocks.updateOne } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: mocks.recordLeadEvent, publishLeadAssigned: mocks.publishLeadAssigned }))

import { reassignOpenLeads, SYSTEM_ACTOR } from '@/features/conversations/services/portfolio-effects'

const COMPANY = String(new Types.ObjectId())
const LEAD = new Types.ObjectId()
const SELLER = String(new Types.ObjectId())
const CLIENT = new Types.ObjectId()

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leads = [{ _id: LEAD, companyId: COMPANY, clientId: CLIENT, responsavelId: null, emAndamento: true }]
})

describe('reassignOpenLeads com onlyUnassignedIds', () => {
  it('lê e grava só os leads indicados, sem responsável e em andamento; registra e publica a troca', async () => {
    mocks.updateOne.mockResolvedValue({ modifiedCount: 1 })
    expect(await reassignOpenLeads(COMPANY, { clientId: CLIENT, contactId: null }, SELLER, SYSTEM_ACTOR, { onlyUnassignedIds: [String(LEAD)] })).toBe(1)
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: null, emAndamento: true, _id: { $in: [LEAD] } }))
    expect(mocks.updateOne.mock.calls[0]![0]).toEqual({ _id: LEAD, companyId: COMPANY, responsavelId: null, emAndamento: true })
    expect(mocks.recordAudit).toHaveBeenCalled()
    expect(mocks.publishLeadAssigned).toHaveBeenCalledWith(expect.objectContaining({ _id: LEAD }), SELLER)
  })

  it('respons\u00e1vel definido em paralelo (a grava\u00e7\u00e3o condicional n\u00e3o muda nada): nada \u00e9 registrado nem publicado', async () => {
    mocks.updateOne.mockResolvedValue({ modifiedCount: 0 })
    expect(await reassignOpenLeads(COMPANY, { clientId: CLIENT, contactId: null }, SELLER, SYSTEM_ACTOR, { onlyUnassignedIds: [String(LEAD)] })).toBe(0)
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.recordLeadEvent).not.toHaveBeenCalled()
    expect(mocks.publishLeadAssigned).not.toHaveBeenCalled()
  })

  it('lista vazia n\u00e3o consulta nem grava', async () => {
    expect(await reassignOpenLeads(COMPANY, { clientId: CLIENT, contactId: null }, SELLER, SYSTEM_ACTOR, { onlyUnassignedIds: [] })).toBe(0)
    expect(mocks.find).not.toHaveBeenCalled()
  })
})
