import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ correct: vi.fn(), register: vi.fn(), finish: vi.fn(), wake: vi.fn(), known: null as unknown, lead: null as unknown, versions: [] as unknown[] }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: (run: (session: unknown) => unknown) => run(undefined) }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { findOne: () => ({ lean: async () => mocks.lead }) } }))
vi.mock('@/lib/db/models/MarketingSubmission', () => ({ MarketingSubmission: {} }))
vi.mock('@/features/marketing/conversions/services/occurrence-service', () => ({ registerOccurrence: mocks.register, correctOccurrenceTime: mocks.correct, findOccurrence: async () => mocks.known }))
vi.mock('@/features/marketing/conversions/services/queue', () => ({ finish: mocks.finish, readHeld: async (_: unknown, item: unknown) => item }))
vi.mock('@/features/marketing/conversions/services/lead-facts', () => ({ loadVersions: async () => mocks.versions }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ recognizes: () => true }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/enqueue', () => ({ wakeMetaDeliveries: mocks.wake }))

import { processSubmissionFact } from '@/features/marketing/conversions/services/submission-facts'
import { formReference, siteReference } from '@/features/marketing/conversions/utils/form-reference'
import { occurrenceIdentity } from '@/features/marketing/conversions/utils/occurrence-identity'

/** Envio de formulário como fato próprio (ZC-99, D1). */

const [companyId, formId, siteId, leadId] = Array.from({ length: 4 }, () => new Types.ObjectId())
const submission = (over = {}) => ({ _id: new Types.ObjectId(), companyId, formId, siteId, leadId, recebidaEm: new Date('2026-12-31T12:00:00Z'), ocorridaEm: null, ...over }) as never
const rule = (referencia: string) => ({ definitionId: new Types.ObjectId(), versao: 1, nome: 'x', acontecimento: 'submissao_site', referencia, ativo: true, inicio: new Date(0), fim: null })
const context = { availability: {}, policy: {}, now: new Date('2026-12-31T12:01:00Z') } as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.known = null
  mocks.lead = { _id: leadId }
  mocks.versions = [rule(siteReference(siteId))]
  mocks.register.mockResolvedValue('registrada')
})

describe('identidade', () => {
  it('é do envio: dois envios no mesmo lead são dois fatos, e a mescla não muda nada', () => {
    const [a, b] = [new Types.ObjectId(), new Types.ObjectId()]
    const identity = (submissaoId: Types.ObjectId, lead: Types.ObjectId) => occurrenceIdentity({ acontecimento: 'submissao_site', leadId: lead, submissaoId })
    expect(identity(a, leadId)).not.toBe(identity(b, leadId))
    expect(identity(a, leadId)).toBe(identity(a, new Types.ObjectId()))
  })
})

const known = { _id: 'conhecida', revisao: 1, vigente: true, ocorridaEm: new Date('2026-12-31T12:00:00Z') }

describe('processSubmissionFact', () => {
  it('registra com o horário em que o site aceitou o formulário', async () => {
    const ocorridaEm = new Date('2026-12-31T11:59:00Z')
    const input = submission({ ocorridaEm })
    const result = await processSubmissionFact(input, 't', context)
    expect(mocks.register.mock.calls[0]![0]).toMatchObject({ acontecimento: 'submissao_site', referencia: formReference(formId), ocorridaEm, submissaoId: (input as { _id: unknown })._id })
    expect(result.outcomes).toEqual([{ resultado: 'registrada', em: ocorridaEm }])
    expect(mocks.finish).toHaveBeenCalledOnce()
  })

  it('origem que chegou depois reavalia os destinos sem contar fato repetido', async () => {
    mocks.known = known
    const result = await processSubmissionFact(submission(), 't', context)
    expect(mocks.wake.mock.calls[0]!.slice(0, 2)).toEqual([companyId, ['conhecida']])
    expect(result).toEqual({ lead: null, outcomes: [] })
    expect(mocks.correct).not.toHaveBeenCalled()
  })

  it('o horário do aceite que chega com a origem corrige o fato já registrado', async () => {
    mocks.known = known
    const ocorridaEm = new Date('2026-12-31T11:58:00Z')
    const result = await processSubmissionFact(submission({ ocorridaEm }), 't', context)
    expect(mocks.correct.mock.calls[0]!.slice(0, 3)).toEqual([known, ocorridaEm, mocks.versions])
    expect(mocks.register).not.toHaveBeenCalled()
    expect(result).toEqual({ lead: mocks.lead, outcomes: [] })
  })

  it('o Marketing foi ligado entre o aceite e o recebimento: no horário real nada valia', async () => {
    mocks.known = known
    const ocorridaEm = new Date('2026-12-31T11:58:00Z')
    await processSubmissionFact(submission({ ocorridaEm }), 't', { ...(context as object), availability: { ativadoEm: new Date('2026-12-31T11:59:00Z') } } as never)
    expect(mocks.correct.mock.calls[0]![2]).toEqual([])
  })

  it('sem regra para o site, ou sem lead, encerra a fila sem registrar', async () => {
    mocks.versions = [rule(siteReference(new Types.ObjectId()))]
    await processSubmissionFact(submission(), 't', context)
    mocks.lead = null
    await processSubmissionFact(submission(), 't', context)
    expect(mocks.register).not.toHaveBeenCalled()
    expect(mocks.finish).toHaveBeenCalledTimes(2)
  })
})
