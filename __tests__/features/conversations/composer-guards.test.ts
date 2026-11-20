import { describe, expect, it } from 'vitest'
import { evaluateComposer } from '@/features/conversations/utils/composer-guards'
import { windowState } from '@/features/conversations/utils/window'

const now = new Date('2026-09-24T12:00:00Z')
const open = new Date('2026-09-24T20:00:00Z')
const base = { currentUserId: 'me', responsavelId: 'me', optOut: false, hasConversation: true, janelaExpiraEm: open, now }

describe('guardas do compositor (FR-035), na ordem', () => {
  it('1) assumida por outro vence todas as outras', () => {
    const result = evaluateComposer({ ...base, responsavelId: 'outro', responsavelNome: 'Ana', optOut: true, janelaExpiraEm: null })
    expect(result).toMatchObject({ block: 'assumida_outro', canSendText: false, canSendTemplate: false })
    expect(result.message).toContain('Ana')
  })

  it('quem responde conversas de outra pessoa não é bloqueado pela posse, mas segue opt-out e janela (GO-DEV-752)', () => {
    const other = { ...base, responsavelId: 'outro', responsavelNome: 'João', canReplyOthers: true }
    expect(evaluateComposer(other)).toMatchObject({ block: null, canSendText: true, canSendTemplate: true })
    expect(evaluateComposer({ ...other, optOut: true })).toMatchObject({ block: 'opt_out', canSendText: false, canSendTemplate: false })
    expect(evaluateComposer({ ...other, janelaExpiraEm: null })).toMatchObject({ block: 'janela_expirada', canSendText: false, canSendTemplate: true })
    expect(evaluateComposer({ ...other, canReplyOthers: false }).message).toBe('Esta conversa foi assumida por João. Só quem assumiu pode responder.')
  })

  it('2) opt-out vem antes da janela', () => {
    expect(evaluateComposer({ ...base, optOut: true, janelaExpiraEm: null })).toMatchObject({ block: 'opt_out', canSendTemplate: false })
  })

  it('3) janela expirada (ou nunca aberta) oferece template', () => {
    expect(evaluateComposer({ ...base, janelaExpiraEm: new Date('2026-09-24T11:00:00Z') })).toMatchObject({ block: 'janela_expirada', canSendText: false, canSendTemplate: true })
    expect(evaluateComposer({ ...base, janelaExpiraEm: null })).toMatchObject({ block: 'janela_expirada', canSendTemplate: true })
  })

  it('4) contato sem conversa oferece template', () => {
    expect(evaluateComposer({ ...base, hasConversation: false, janelaExpiraEm: null })).toMatchObject({ block: 'sem_conversa', canSendTemplate: true })
  })

  it('sem bloqueio: texto livre liberado (inclusive conversa sem responsável)', () => {
    expect(evaluateComposer(base)).toMatchObject({ block: null, canSendText: true })
    expect(evaluateComposer({ ...base, responsavelId: null })).toMatchObject({ block: null, canSendText: true })
  })
})

describe('janela de 24 h (FR-036)', () => {
  it('distingue nunca abriu, aberta, expirando (≤ 2 h) e expirada', () => {
    expect(windowState(null, now)).toBe('nunca')
    expect(windowState(open, now)).toBe('aberta')
    expect(windowState(new Date('2026-09-24T13:30:00Z'), now)).toBe('expirando')
    expect(windowState(new Date('2026-09-24T11:59:00Z'), now)).toBe('expirada')
  })
})
