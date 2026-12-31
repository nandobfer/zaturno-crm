import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({
  load: vi.fn(), begin: vi.fn(), settle: vi.fn(), send: vi.fn(), finish: vi.fn(), updateHeld: vi.fn(), readHeld: vi.fn(), registerFailure: vi.fn(), attempt: vi.fn(),
  delivery: vi.fn(), connection: vi.fn(), consent: vi.fn(), settings: vi.fn(), counted: vi.fn(), fact: vi.fn(), accepted: vi.fn(), attempts: vi.fn(), get: vi.fn(), availability: vi.fn(), policy: vi.fn(), stale: [] as unknown[], calls: [] as string[], exit: { emCurso: false, registro: null as object | null, onCommit: null as (() => Promise<void>) | null },
}))
vi.mock('@/lib/crypto/secretBox', () => ({ decryptSecret: () => 'token' }))
vi.mock('@/lib/db/transaction', () => ({ inTransaction: async (run: (session: unknown) => unknown) => { mocks.calls.push('abre'); const result = await run(undefined); mocks.calls.push('fecha'); if (mocks.exit.emCurso) { const hook = mocks.exit.onCommit; mocks.exit.onCommit = null; await hook?.() } return result } }))
vi.mock('@/lib/db/models/MarketingConsent', () => ({ MarketingConsent: { updateOne: mocks.consent } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: vi.fn() }) }))
vi.mock('@/lib/analytics/metrics', () => ({ observeMetaAcceptance: mocks.accepted, observeMetaAttempt: mocks.attempts, observeMetaBlocks: vi.fn(), observeMetaFact: mocks.fact, observeMetaHttp: vi.fn() }))
vi.mock('@/lib/db/models/MarketingSettings', () => ({ MarketingSettings: { updateOne: mocks.settings } }))
vi.mock('@/lib/db/models/MarketingConversion', () => ({ MarketingConversion: { updateOne: mocks.counted, findOne: () => ({ lean: async () => ({ ocorridaEm: OCCURRED }) }) } }))
vi.mock('@/features/marketing/services/policy-service', () => ({ getRetentionPolicy: mocks.policy }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: mocks.availability }))
vi.mock('@/lib/db/models/MarketingConversionDelivery', () => ({ MarketingConversionDelivery: { updateOne: mocks.delivery, findOne: () => ({ lean: async () => delivery }) } }))
vi.mock('@/lib/db/models/MarketingMetaDispatch', () => ({
  MarketingMetaDispatch: {
    find: () => ({ limit: () => ({ lean: async () => mocks.stale }) }),
    updateOne: async () => ({ matchedCount: 1 }),
  },
}))
vi.mock('@/lib/db/models/MarketingMetaDeparture', () => ({
  MarketingMetaDeparture: {
    create: async ([doc]: object[]) => { mocks.exit.registro = doc!; mocks.exit.emCurso = true },
    updateOne: async () => ({ matchedCount: 1 }),
    deleteOne: async () => { mocks.exit.emCurso = false },
    find: () => ({ lean: async () => (mocks.exit.emCurso ? [{ token: 't' }] : []) }),
  },
}))
vi.mock('@/lib/db/models/MarketingMetaWhatsAppConnection', () => ({ MarketingMetaWhatsAppConnection: { updateOne: mocks.connection } }))
vi.mock('@/features/marketing/conversions/services/meta-dispatch', () => ({ beginDispatch: mocks.begin, settleDispatch: mocks.settle }))
vi.mock('@/features/marketing/conversions/services/conversion-simulator', () => ({ recordAttempt: mocks.attempt }))
vi.mock('@/features/marketing/conversions/services/delivery-request', () => ({ executionOf: async () => ({}) }))
vi.mock('@/features/marketing/conversions/services/queue', () => ({ finish: mocks.finish, updateHeld: mocks.updateHeld, readHeld: mocks.readHeld, registerFailure: mocks.registerFailure, LostReservation: class extends Error {} }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/graph-client', () => ({ sendMetaEvent: mocks.send, metaGet: mocks.get }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/delivery-case', async () => ({
  META_CAPABILITIES: { prazoDias: 7, sinaisMinimos: [], ajustes: ['nenhum'] },
  metaDestination: (connection: { _id: unknown; datasetId: string }, eventoMeta: string) => ({ canal: 'meta_whatsapp', conexaoId: String(connection._id), contaId: connection.datasetId, acaoId: eventoMeta }),
  loadDeliveryCase: mocks.load,
}))

import { destinationKey } from '@/features/marketing/conversions/destination-contract'
import { awaitDepartures } from '@/features/marketing/conversions/services/meta-departure'
import { markInterruptedDispatches, processMetaDelivery } from '@/features/marketing/conversions/destinations/meta-whatsapp/delivery-service'

/** Processamento de um envio (ZC-100): intenção gravada antes da chamada, revalidação e resultado nunca repetido às cegas. */

const OCCURRED = new Date('2026-12-30T00:00:00Z')
const companyId = new Types.ObjectId()
const connection = { _id: new Types.ObjectId(), datasetId: '777777', wabaId: 'w1', contaAnuncios: '55555', revisao: 3, credencial: {} }
const LIMIT = new Date('2027-01-06T00:00:00Z')
const delivery = {
  _id: new Types.ObjectId(), companyId, conversionId: new Types.ObjectId(), revisao: 1, conexaoId: connection._id, eventoMeta: 'Purchase', modo: 'transmissao', situacao: 'pendente', marketing: { tentativas: 0 },
  destino: destinationKey({ canal: 'meta_whatsapp', conexaoId: String(connection._id), contaId: '777777', acaoId: 'Purchase' }),
}
const caseOf = (impedimentos: string[] = [], extra: object = {}) => ({
  conversion: { ocorridaEm: new Date('2026-12-30T00:00:00Z') }, lead: { _id: 'l1' }, connection, evidence: {}, resolved: { ctwaClid: 'Clique==', anuncioId: '900' },
  evaluation: { signals: { origemPendente: false }, autorizacoes: [{ _id: 'c1' }, { _id: 'c2' }] },
  snapshot: { envelope: { evento: { acontecimento: 'venda' }, momento: { ocorridaEm: new Date('2026-12-30T00:00:00Z') }, valor: { total: 10, moeda: 'BRL' } }, avaliacao: { impedimentos, elegivel: impedimentos.length === 0, prazo: { limiteEm: LIMIT, expirado: false } } },
  ...extra,
})
const run = (item: object = delivery) => processMetaDelivery(item as never, 'fila-1', { availability: {}, policy: {}, now: new Date('2026-12-31T00:00:00Z') } as never)
const saved = () => mocks.delivery.mock.calls.findLast(([, update]) => update.$set?.situacao !== undefined)?.[1].$set

beforeEach(() => {
  vi.resetAllMocks()
  mocks.calls = []
  mocks.stale = []
  mocks.exit = { emCurso: false, registro: null, onCommit: null }
  mocks.load.mockResolvedValue(caseOf())
  mocks.readHeld.mockImplementation(async (_model: unknown, item: unknown) => item)
  mocks.begin.mockResolvedValue({ ok: true })
  mocks.settle.mockResolvedValue(true)
  mocks.consent.mockResolvedValue({ matchedCount: 1 })
  mocks.connection.mockResolvedValue({ matchedCount: 1 })
  mocks.settings.mockResolvedValue({ matchedCount: 1 })
  mocks.counted.mockResolvedValue({ matchedCount: 1 })
  mocks.get.mockResolvedValue({ ok: true, data: { id: '900', account_id: '55555' } })
  mocks.registerFailure.mockResolvedValue({ definitiva: false })
  mocks.send.mockImplementation(async () => { mocks.calls.push('meta'); return { ok: true, data: { events_received: 1 } } })
})

describe('envio', () => {
  it('grava a intenção, chama a Meta fora da transação e só então grava o aceite', async () => {
    await run()
    expect(mocks.calls).toEqual(['abre', 'fecha', 'abre', 'fecha', 'meta', 'abre', 'fecha'])
    // As duas autorizações são conferidas ao reservar e na saída.
    expect(mocks.consent).toHaveBeenCalledTimes(4)
    expect(mocks.connection.mock.calls[0]![0]).toMatchObject({ revisao: 3, modo: 'transmissao', atencao: null })
    expect(mocks.settle.mock.calls[0]![2]).toBe('aceita')
    expect(saved()).toMatchObject({ situacao: 'aceito', 'marketing.estado': 'feito' })
  })

  it('revogação ou pausa durante a avaliação desfaz a intenção, sem chamada', async () => {
    mocks.consent.mockResolvedValueOnce({ matchedCount: 0 })
    await expect(run()).rejects.toThrow(/Autorização/)
    mocks.connection.mockResolvedValueOnce({ matchedCount: 0 })
    await expect(run()).rejects.toThrow(/Vínculo/)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('o que mudou depois da intenção é visto antes da chamada, e a reserva é liberada', async () => {
    mocks.load.mockResolvedValueOnce(caseOf()).mockResolvedValueOnce(caseOf(['autorizacao_encerrada']))
    await run()
    mocks.load.mockResolvedValueOnce(caseOf()).mockResolvedValueOnce(caseOf([], { connection: { ...connection, revisao: 4 } }))
    await run()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.settle.mock.calls.map((call) => call[2])).toEqual(['livre', 'livre'])
    expect(saved()).toMatchObject({ situacao: 'bloqueado', impedimentos: ['vinculo_atencao'] })
  })

  it('compartilhamento desligado: antes da intenção ela não é gravada; depois dela, a checagem final relê e não chama', async () => {
    mocks.settings.mockResolvedValueOnce({ matchedCount: 0 })
    await expect(run()).rejects.toThrow(/Compartilhamento/)
    expect(mocks.settings.mock.calls[0]![0]).toEqual({ companyId, ativo: true, finalidades: 'compartilhamento' })
    const [availability, policy] = [{ finalidades: ['atribuicao'] }, { versao: 9 }]
    mocks.availability.mockResolvedValue(availability)
    mocks.policy.mockResolvedValue(policy)
    mocks.load.mockImplementation(async (_target: unknown, context: { availability: unknown; policy: unknown }) => caseOf(context.availability === availability && context.policy === policy ? ['compartilhamento_desabilitado'] : []))
    await run()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(saved()).toMatchObject({ situacao: 'bloqueado', impedimentos: ['compartilhamento_desabilitado'] })
  })

  it('anúncio de outra conta não é enviado, mesmo com número e conta do WhatsApp iguais', async () => {
    mocks.get.mockResolvedValue({ ok: true, data: { id: '900', account_id: '66666' } })
    await run()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.settle.mock.calls[0]![2]).toBe('livre')
    expect(saved()).toMatchObject({ situacao: 'bloqueado', impedimentos: ['anunciante_divergente'] })
  })

  it('o horário de envio só existe a partir do POST: recusa no anúncio não o grava', async () => {
    const sentAt = () => mocks.updateHeld.mock.calls.filter((call) => 'transmitidaEm' in call[3])
    mocks.get.mockResolvedValueOnce({ ok: true, data: { id: '900', account_id: '66666' } })
    await run()
    expect(sentAt()).toHaveLength(0)
    mocks.updateHeld.mockImplementation(async (_model: unknown, _item: unknown, _token: unknown, $set: object) => { if ('transmitidaEm' in $set) mocks.calls.push('horário') })
    mocks.calls = []
    await run()
    expect(sentAt()).toHaveLength(1)
    expect(mocks.calls).toEqual(['abre', 'fecha', 'abre', 'horário', 'fecha', 'meta', 'abre', 'fecha'])
  })

  it.each([['pausa', 'connection', /Vínculo/], ['desligamento do compartilhamento', 'settings', /Compartilhamento/], ['revogação', 'consent', /Autorização/]] as const)('%s concluída depois da última leitura: a saída é recusada, sem chamada nem horário', async (_name, guard, message) => {
    let reads = 0
    // A revalidação ainda vê tudo ativo; a mudança conclui antes da gravação da saída.
    mocks.load.mockImplementation(async () => { reads += 1; if (reads === 2) mocks[guard].mockResolvedValue({ matchedCount: 0 }); return caseOf() })
    await expect(run()).rejects.toThrow(message)
    expect(reads).toBe(2)
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.updateHeld).not.toHaveBeenCalled()
    expect(mocks.settle.mock.calls.map((call) => call[2])).toEqual(['livre'])
  })

  it('pausa gravada entre o commit da saída e a chamada: só conclui depois que a chamada termina', async () => {
    let paused: Promise<void> = Promise.resolve()
    mocks.exit.onCommit = async () => {
      paused = awaitDepartures(companyId).then(() => { mocks.calls.push('pausa concluída') })
      // A confirmação do commit demora a voltar para quem envia.
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    await run()
    await paused
    expect(mocks.calls.filter((call) => ['meta', 'pausa concluída'].includes(call))).toEqual(['meta', 'pausa concluída'])
  })

  it('mescla apaga o envio lógico entre o commit da saída e a chamada: a pausa ainda espera por ela', async () => {
    let paused: Promise<void> = Promise.resolve()
    mocks.exit.onCommit = async () => {
      // A mescla manteve outro envio: o deste token não existe mais para ser concluído.
      mocks.settle.mockResolvedValue(false)
      paused = awaitDepartures(companyId, { conexaoId: connection._id }).then(() => { mocks.calls.push('pausa concluída') })
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    await expect(run()).rejects.toThrow()
    await paused
    expect(mocks.calls.filter((call) => ['meta', 'pausa concluída'].includes(call))).toEqual(['meta', 'pausa concluída'])
    expect(mocks.exit.registro).toMatchObject({ companyId, conexaoId: connection._id, consentIds: ['c1', 'c2'] })
  })

  it('confirmação do commit tarde demais: a chamada não sai, o horário volta e a pausa conclui', async () => {
    const before = performance.now()
    const clock = vi.spyOn(performance, 'now').mockReturnValue(before)
    mocks.exit.onCommit = async () => { clock.mockReturnValue(before + 3_000) }
    await expect(run()).rejects.toThrow(/vencida/)
    clock.mockRestore()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.updateHeld.mock.calls.at(-1)![3]).toEqual({ transmitidaEm: null, revisaoMetaEnviada: null })
    expect(mocks.settle.mock.calls.map((call) => call[2])).toEqual(['livre'])
    await awaitDepartures(companyId)
  })

  it('reserva perdida durante a consulta do anúncio: não envia e libera o envio lógico', async () => {
    mocks.updateHeld.mockRejectedValueOnce(new Error('perdida'))
    await expect(run()).rejects.toThrow('perdida')
    expect(mocks.send).not.toHaveBeenCalled()
    expect(mocks.settle.mock.calls[0]![2]).toBe('livre')
  })

  it('erro antes da chamada libera a reserva e volta para a fila', async () => {
    mocks.load.mockResolvedValueOnce(caseOf()).mockRejectedValueOnce(new Error('banco'))
    await expect(run()).rejects.toThrow('banco')
    expect(mocks.settle.mock.calls[0]![2]).toBe('livre')
  })
})

describe('sem envio', () => {
  it('sem comprovação, espera até o fim do prazo', async () => {
    mocks.load.mockResolvedValue(caseOf(['sem_comprovacao']))
    await run()
    expect(mocks.updateHeld.mock.calls[0]![3]).toMatchObject({ situacao: 'aguardando', 'marketing.proximaEm': LIMIT })
    expect(mocks.begin).not.toHaveBeenCalled()
  })

  it('já enviado por outra rota Meta: bloqueia; envio em andamento: espera', async () => {
    mocks.begin.mockResolvedValueOnce({ ok: false, impedimento: 'ja_transmitido' })
    await run()
    expect(mocks.finish.mock.calls[0]![3].$set).toMatchObject({ situacao: 'bloqueado', impedimentos: ['ja_transmitido'] })
    mocks.begin.mockResolvedValueOnce({ ok: false, aguardar: true })
    expect(await run()).toMatchObject({ passo: 'adiado' })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('a simulação não reserva nem chama a Meta', async () => {
    await run({ ...delivery, modo: 'simulacao' })
    expect(mocks.finish.mock.calls[0]![3].$set).toMatchObject({ situacao: 'simulado' })
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('revisão substituída e origem ainda em associação', async () => {
    mocks.load.mockResolvedValueOnce(null)
    await run()
    expect(mocks.finish.mock.calls[0]![3].$set).toMatchObject({ situacao: 'substituido' })
    mocks.load.mockResolvedValueOnce(caseOf([], { evaluation: { signals: { origemPendente: true }, autorizacoes: [] } }))
    expect(await run()).toMatchObject({ passo: 'adiado' })
  })
})

describe('telemetria', () => {
  it('bloqueio reprocessado e outro vínculo contam um fato só, com todas as tentativas', async () => {
    const marks = new Set<string>()
    mocks.counted.mockImplementation(async (where: object) => { const mark = Object.keys(where).at(-1)!; const matchedCount = marks.has(mark) ? 0 : 1; marks.add(mark); return { matchedCount } })
    mocks.load.mockResolvedValueOnce(caseOf(['outro_canal'])).mockResolvedValueOnce(caseOf(['outro_canal']))
    await run()
    await run()
    await run()
    await run({ ...delivery, _id: new Types.ObjectId() })
    expect(mocks.fact).toHaveBeenCalledTimes(1)
    expect(mocks.fact.mock.calls[0]![0]).toBe('bloqueado')
    // O aceite posterior ao bloqueio conta, e uma vez só.
    expect(mocks.accepted).toHaveBeenCalledTimes(1)
    expect(mocks.attempts.mock.calls.map((call) => call[1])).toEqual(['bloqueado', 'bloqueado', 'aceito', 'aceito'])
    expect(mocks.counted.mock.calls[0]![0]).toEqual({ _id: delivery.conversionId, companyId, consolidadaEm: null, metaContadaEm: null })
  })

  it('espera, simulação e falha da contagem não contam nem interrompem', async () => {
    mocks.load.mockResolvedValueOnce(caseOf(['sem_comprovacao']))
    await run()
    await run({ ...delivery, modo: 'simulacao' })
    expect(mocks.counted).not.toHaveBeenCalled()
    mocks.counted.mockRejectedValue(new Error('banco'))
    expect(await run()).toMatchObject({ passo: 'feito' })
    expect(mocks.fact).not.toHaveBeenCalled()
  })
})

describe('falhas', () => {
  it('credencial recusada põe o vínculo em atenção', async () => {
    mocks.send.mockResolvedValue({ ok: false, falha: 'credencial', esperarMs: null })
    expect(await run()).toMatchObject({ atencao: true })
    expect(mocks.connection.mock.calls.at(-1)![0]).toMatchObject({ _id: connection._id, companyId, revisao: 3 })
    expect(mocks.connection.mock.calls.at(-1)![1].$set.atencao).toMatchObject({ codigo: 'credencial_invalida' })
    expect(saved()).toMatchObject({ situacao: 'falha', motivo: 'credencial_invalida' })
  })

  it('credencial antiga recusada depois da reconexão não atinge o vínculo novo', async () => {
    let revisao = 3
    mocks.connection.mockImplementation(async (where: { revisao: number }) => ({ matchedCount: where.revisao === revisao ? 1 : 0 }))
    mocks.get.mockImplementation(async () => { revisao = 6; return { ok: false, falha: 'credencial', esperarMs: null } })
    expect(await run()).toMatchObject({ atencao: false })
    expect(mocks.connection.mock.calls.at(-1)![0]).toMatchObject({ revisao: 3 })
    expect(mocks.send).not.toHaveBeenCalled()
    expect(saved()).toMatchObject({ situacao: 'falha', motivo: 'credencial_invalida' })
  })

  it('limite volta para a fila e respeita a espera pedida', async () => {
    mocks.send.mockResolvedValue({ ok: false, falha: 'limite', esperarMs: 3_600_000 })
    await run()
    expect(mocks.settle.mock.calls[0]![2]).toBe('livre')
    expect(saved()).toMatchObject({ situacao: 'pendente', motivo: 'limite' })
    expect(mocks.delivery.mock.calls.at(-1)![1].$max).toHaveProperty(['marketing.proximaEm'])
  })

  it('tempo esgotado fica incerto e sai da fila', async () => {
    mocks.send.mockResolvedValue({ ok: false, falha: 'ambiguo', esperarMs: null })
    await run()
    expect(mocks.settle.mock.calls[0]![2]).toBe('incerta')
    expect(mocks.registerFailure).not.toHaveBeenCalled()
    expect(saved()).toMatchObject({ situacao: 'incerto', 'marketing.estado': 'feito' })
  })

  it('processo interrompido durante a chamada vira incerto, uma vez só', async () => {
    mocks.stale = [{ companyId, deliveryId: delivery._id, token: 't1' }]
    await markInterruptedDispatches({} as never)
    expect(saved()).toMatchObject({ situacao: 'incerto', motivo: 'interrompido' })
    expect(mocks.counted.mock.calls[0]![0]).toEqual({ _id: delivery.conversionId, companyId, consolidadaEm: null, metaContadaEm: null })
    expect(mocks.fact.mock.calls).toEqual([['incerto', OCCURRED, null]])
    expect(mocks.accepted).not.toHaveBeenCalled()
    mocks.delivery.mockClear()
    mocks.settle.mockResolvedValue(false)
    await markInterruptedDispatches({} as never)
    expect(mocks.delivery).not.toHaveBeenCalled()
    expect(mocks.fact).toHaveBeenCalledTimes(1)
  })
})
