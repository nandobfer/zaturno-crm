import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRoleLike } from '@nandobfer/perfix'
import { IDS, makeRoleRow, vinculo } from '../../helpers/auth'

const ANA = '444444444444444444444444'
const BRUNO = '555555555555555555555555'

const mocks = vi.hoisted(() => ({
  sends: [] as Array<Record<string, unknown>>,
  users: new Map<string, { nome: string; telefone: string }>(),
  preferences: new Map<string, boolean | null>(),
  roles: new Map<string, string>(),
  settings: null as unknown,
  content: null as unknown,
  windowOpen: false,
  number: { id: 'abababababababababababab', ativo: true } as Record<string, unknown> | 'inactive' | null,
  conversationFilter: vi.fn(),
  sendOutbound: vi.fn(),
  buildMyDayContent: vi.fn(),
}))

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', slug: 'acme', nome: 'Acme', cores: { primaria: '#000' } }] }) }) },
}))
vi.mock('@/lib/db/models/MorningSummarySend', async () => {
  const { matchesFilter } = await import('../../helpers/mongo-filter')
  const key = (row: Record<string, unknown>) => ({ companyId: row.companyId, userId: row.userId, dia: row.dia })
  return {
    MAX_SUMMARY_ATTEMPTS: 5,
    MorningSummarySend: {
      findOne: (filter: Record<string, unknown>) => ({ select: () => ({ lean: async () => mocks.sends.find((row) => matchesFilter(row, filter)) ?? null }) }),
      create: async (doc: Record<string, unknown>) => {
        if (mocks.sends.some((row) => matchesFilter(row, key(doc)))) throw new Error('E11000')
        mocks.sends.push({ retentavel: false, tentativas: 1, ...doc })
      },
      updateOne: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $inc?: Record<string, number> }) => {
        const row = mocks.sends.find((item) => matchesFilter(item, filter))
        if (!row) return { modifiedCount: 0 }
        Object.assign(row, update.$set)
        for (const [field, by] of Object.entries(update.$inc ?? {})) row[field] = Number(row[field] ?? 0) + by
        return { modifiedCount: 1 }
      },
    },
  }
})
vi.mock('@/lib/db/models/User', () => ({ User: { findById: (id: unknown) => ({ select: () => ({ lean: async () => mocks.users.get(String(id)) ?? null }) }) } }))
vi.mock('@/lib/db/models/UserPreference', () => ({
  UserPreference: { findOne: (filter: { userId: unknown }) => ({ select: () => ({ lean: async () => (mocks.preferences.has(String(filter.userId)) ? { resumoMatinal: { receber: mocks.preferences.get(String(filter.userId)) } } : null) }) }) },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => ({ select: () => ({ lean: async () => [{ _id: 'c1' }] }) }) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { exists: async (filter: unknown) => (mocks.conversationFilter(filter), mocks.windowOpen ? { _id: 'x' } : null) } }))
vi.mock('@/features/whatsapp/numbers/credentials', async () => (await import('../../helpers/whatsapp-numbers')).numberCredentialsMock(() => mocks.number as never))
vi.mock('@/lib/auth/view-as', () => ({
  loadViewAsTarget: async (id: string) => ({ id, nome: mocks.users.get(id)?.nome ?? '', ativo: true, roles: [toRoleLike(makeRoleRow(mocks.roles.get(id) ?? 'vendedor'))], extra: [vinculo(IDS.companyA, [IDS.branch1])] }),
}))
vi.mock('@/features/users/services/company-members', () => ({ listCompanyMembers: async () => [...mocks.users.keys()].map((id) => ({ id, nome: mocks.users.get(id)!.nome, email: '', filiais: [] })) }))
vi.mock('@/features/my-day/services/morning-summary-settings-service', () => ({ getMorningSummarySettings: async () => mocks.settings }))
vi.mock('@/features/my-day/services/my-day-service', () => ({ buildMyDayContent: mocks.buildMyDayContent }))
vi.mock('@/features/whatsapp/outbound', () => ({ sendOutbound: mocks.sendOutbound }))

import { runMorningSummaries } from '@/features/my-day/services/morning-summary-job'

// Segunda-feira, 07:05 em Brasília.
const NOW = new Date('2026-10-26T10:05:00Z')
const DAY_CONTENT = {
  vendedorNome: 'Ana Souza',
  dataTexto: 'segunda, 26/10',
  link: '',
  compromissos: [{ inicio: '09:00', tipoNome: 'Visita', clientNome: 'Fazenda' }],
  tarefas: [],
  tarefasTotal: 0,
  clientes: [],
  clientesTotal: 0,
}
const NUMBER = 'abababababababababababab'
const TEMPLATE = { templateId: 't1', name: 'resumo_dia', language: 'pt_BR', header: null, body: { text: 'Bom dia, {{1}}! {{2}} compromissos.' }, buttons: [], variaveis: { 'body.1': { tipo: 'vendedor', campo: 'primeiroNome' }, 'body.2': { tipo: 'resumo', campo: 'compromissos' } } }
const sendOf = (userId: string) => mocks.sends.find((row) => String(row.userId) === userId)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sends = []
  mocks.users = new Map([[ANA, { nome: 'Ana Souza', telefone: '5541999990000' }]])
  mocks.preferences = new Map()
  mocks.roles = new Map()
  mocks.settings = { ativo: true, horario: '07:00', dias: [1, 2, 3, 4, 5], template: TEMPLATE, whatsappNumberId: NUMBER }
  mocks.number = { id: NUMBER, ativo: true }
  mocks.windowOpen = false
  mocks.buildMyDayContent.mockResolvedValue(DAY_CONTENT)
  mocks.sendOutbound.mockResolvedValue({ status: 'sent', providerMessageId: 'wamid' })
})

describe('Resumo matinal (issue #90)', () => {
  it('janela fechada: envia o template com os valores do dia, pelo número de envio configurado, uma vez por dia', async () => {
    await runMorningSummaries(NOW)
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    // ZC-37: a janela de 24 h é a da conversa NO número de envio.
    expect(String((mocks.conversationFilter.mock.calls[0]![0] as { whatsappNumberId: unknown }).whatsappNumberId)).toBe(NUMBER)
    expect(mocks.sendOutbound).toHaveBeenCalledWith(expect.objectContaining({ to: '5541999990000', companyId: IDS.companyA, whatsappNumberId: NUMBER, origem: 'automatico', payload: expect.objectContaining({ type: 'template', templateName: 'resumo_dia', parameters: { 1: 'Ana', 2: '1' } }) }))
    expect(sendOf(ANA)).toMatchObject({ status: 'enviado', formato: 'template', dia: '2026-10-26' })
    await runMorningSummaries(new Date('2026-10-26T10:10:00Z'))
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
  })

  it('janela aberta: envia o texto completo', async () => {
    mocks.windowOpen = true
    await runMorningSummaries(NOW)
    expect(mocks.sendOutbound.mock.calls[0]![0].payload).toMatchObject({ type: 'text', text: expect.stringContaining('Bom dia, Ana!') })
  })

  it('ZC-37: número de envio ausente, desativado ou removido: ninguém recebe e o motivo sai no relatório da rotina', async () => {
    mocks.number = 'inactive'
    const report = await runMorningSummaries(NOW)
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(report).toContain('Sem envio: Acme: O número de envio configurado está desativado.')
    mocks.number = null
    expect(await runMorningSummaries(NOW)).toContain('O número de envio configurado foi removido.')
    mocks.settings = { ...(mocks.settings as object), whatsappNumberId: null }
    expect(await runMorningSummaries(NOW)).toContain('Escolha o número de envio nas configurações.')
    expect(mocks.sends).toHaveLength(0)
  })

  it('vendedor que desligou o resumo no perfil não recebe (critério 4)', async () => {
    mocks.preferences.set(ANA, false)
    await runMorningSummaries(NOW)
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(sendOf(ANA)).toMatchObject({ status: 'ignorado', motivo: 'preferencia_desligada' })
  })

  it('sem celular, sem nada para o dia ou sem template (janela fechada) não envia', async () => {
    mocks.users.set(BRUNO, { nome: 'Bruno', telefone: '' })
    mocks.users.set('666666666666666666666666', { nome: 'Carla', telefone: '41988887777' })
    mocks.buildMyDayContent.mockImplementation(async (ctx: { auth: { userId: string } }) => (ctx.auth.userId === '666666666666666666666666' ? { ...DAY_CONTENT, compromissos: [] } : DAY_CONTENT))
    mocks.settings = { ...(mocks.settings as object), template: null }
    await runMorningSummaries(NOW)
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    expect(sendOf(BRUNO)).toMatchObject({ motivo: 'sem_celular' })
    expect(sendOf('666666666666666666666666')).toMatchObject({ motivo: 'nada_para_hoje' })
    expect(sendOf(ANA)).toMatchObject({ motivo: 'sem_template' })
  })

  it('fora do horário, fora dos dias ou desligado na empresa: nada acontece; sem o Meu dia, não recebe', async () => {
    await runMorningSummaries(new Date('2026-10-26T09:55:00Z'))
    await runMorningSummaries(new Date('2026-10-25T10:05:00Z'))
    mocks.settings = { ...(mocks.settings as object), ativo: false }
    await runMorningSummaries(NOW)
    expect(mocks.sends).toEqual([])
    mocks.settings = { ...(mocks.settings as object), ativo: true }
    mocks.roles.set(ANA, 'financeiro')
    await runMorningSummaries(NOW)
    expect(mocks.sends).toEqual([])
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('falha definitiva do canal WhatsApp fica registrada e não é retomada', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'failed', errorCode: 'TEMPLATE_NOT_FOUND', errorMessage: 'Template não existe', retryable: false })
    expect(await runMorningSummaries(NOW)).toContain('falhas: 1')
    expect(sendOf(ANA)).toMatchObject({ status: 'falhou', retentavel: false, erro: 'TEMPLATE_NOT_FOUND: Template não existe' })
    await runMorningSummaries(new Date('2026-10-26T10:10:00Z'))
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
  })

  it('canal WhatsApp indisponível: a próxima execução da janela tenta de novo e envia uma vez só', async () => {
    mocks.sendOutbound.mockResolvedValueOnce({ status: 'failed', errorCode: 'CHANNEL_UNAVAILABLE', errorMessage: 'Fora do ar', retryable: true })
    await runMorningSummaries(NOW)
    expect(sendOf(ANA)).toMatchObject({ status: 'falhou', retentavel: true })
    await runMorningSummaries(new Date('2026-10-26T10:10:00Z'))
    expect(sendOf(ANA)).toMatchObject({ status: 'enviado', tentativas: 2 })
    await runMorningSummaries(new Date('2026-10-26T10:15:00Z'))
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(2)
    // Fora da janela (depois de 2 h) não tenta mais.
    mocks.sends = []
    mocks.sendOutbound.mockClear()
    await runMorningSummaries(new Date('2026-10-26T12:05:00Z'))
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
  })

  it('reserva abandonada por execução interrompida é retomada; a recente não (outra instância trabalhando)', async () => {
    mocks.sends = [{ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', userId: ANA, dia: '2026-10-26', status: 'processando', retentavel: false, tentativas: 1, reservadoEm: new Date('2026-10-26T10:03:00Z') }]
    await runMorningSummaries(NOW)
    expect(mocks.sendOutbound).not.toHaveBeenCalled()
    await runMorningSummaries(new Date('2026-10-26T10:20:00Z'))
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(1)
    expect(sendOf(ANA)).toMatchObject({ status: 'enviado', tentativas: 2 })
  })

  it('falha retentável para depois de 5 tentativas', async () => {
    mocks.sendOutbound.mockResolvedValue({ status: 'failed', errorCode: 'CHANNEL_UNAVAILABLE', errorMessage: 'Fora do ar', retryable: true })
    for (let minute = 5; minute <= 40; minute += 5) await runMorningSummaries(new Date(`2026-10-26T10:${String(minute).padStart(2, '0')}:00Z`))
    expect(mocks.sendOutbound).toHaveBeenCalledTimes(5)
  })
})

