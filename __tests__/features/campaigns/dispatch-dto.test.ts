import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db/models/Lead', () => ({ Lead: {} }))
vi.mock('@/lib/db/models/CampaignRecipient', () => ({ CampaignRecipient: {} }))

import { toDispatchDto } from '@/features/campaigns/services/dispatch-dto'

const progress = { total: 10, pendentes: 4, enviando: 1, enviados: 5, entregues: 4, lidas: 2, respostas: 1, falhas: 1, falhasAposEnvio: 0, cancelados: 0, excluidos: 0 }

describe('disparo nas telas', () => {
  it('rascunho: sem disparo, datas nulas e nada publicado', () => {
    expect(toDispatchDto({ status: 'rascunho' } as never)).toMatchObject({ publicada: false, estado: null, progresso: null, iniciadoEm: null, concluidoEm: null, leads: 0, pausa: null })
  })

  it('em envio: estado, progresso contado nos destinatários, início e leads', () => {
    const iniciadoEm = new Date('2026-10-05T12:00:00Z')
    const dto = toDispatchDto({ status: 'em_disparo', disparo: { iniciadoEm, concluidoEm: null, limitacao: { motivo: 'MESSAGING_LIMIT_REACHED', desde: iniciadoEm } } } as never, 3, progress)
    expect(dto).toMatchObject({ publicada: true, estado: 'running', progresso: progress, iniciadoEm: iniciadoEm.toISOString(), leads: 3 })
    expect(dto.limitacao?.texto).toContain('Limite de 24 h')
  })

  it('pausa automática mostra o motivo com o texto da Meta; pausa pedida no CRM não é automática', () => {
    const desde = new Date('2026-10-06T12:00:00Z')
    const auto = toDispatchDto({ status: 'pausada', disparo: { pausa: { motivo: 'ACCOUNT_RESTRICTED', mensagem: 'Conta bloqueada (Meta 131031)', desde } } } as never)
    expect(auto.pausa).toEqual({ motivo: 'ACCOUNT_RESTRICTED', texto: 'A conta ou o número de envio foi restringido pela Meta. Conta bloqueada (Meta 131031)', automatica: true, desde: desde.toISOString() })
    const manual = toDispatchDto({ status: 'pausada', disparo: { pausa: { motivo: 'REQUESTED', mensagem: null, desde } } } as never)
    expect(manual.pausa).toMatchObject({ automatica: false, texto: 'Pausada por um usuário do CRM.' })
  })

  it('encerrada: limitação e aviso do número deixam de valer; motivo da conclusão aparece', () => {
    const em = new Date()
    const dto = toDispatchDto({ status: 'concluida', disparo: { iniciadoEm: em, concluidoEm: em, limitacao: { motivo: 'RATE_LIMITED', desde: em }, aviso: { motivo: 'QUALITY_YELLOW', mensagem: null, em }, motivoConclusao: 'O WhatsApp não está configurado para esta empresa.' } } as never)
    expect(dto).toMatchObject({ publicada: true, estado: 'completed', limitacao: null, aviso: null, motivoConclusao: 'O WhatsApp não está configurado para esta empresa.' })
  })
})
