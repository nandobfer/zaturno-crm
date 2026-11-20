import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))

import { canReturnConversation } from '@/features/sales-agent/services/session-service'
import { companyCtx, IDS } from '../../helpers/auth'

const JOAO = 'f0000000000000000000000f'

describe('"Devolver ao agente" na conversa de outra pessoa (GO-DEV-752)', () => {
  it('o Gerente vê e pode devolver a conversa do vendedor', () => {
    expect(canReturnConversation(companyCtx(['gerente']), { responsavelId: JOAO } as never)).toBe(true)
  })

  it('o responsável continua podendo devolver (com "Assumir e devolver")', () => {
    expect(canReturnConversation(companyCtx(['vendedor']), { responsavelId: IDS.user } as never)).toBe(true)
  })

  it('o Vendedor não devolve a conversa de outro vendedor; conversa sem responsável não tem o que devolver', () => {
    expect(canReturnConversation(companyCtx(['vendedor']), { responsavelId: JOAO } as never)).toBe(false)
    expect(canReturnConversation(companyCtx(['gerente']), { responsavelId: null } as never)).toBe(false)
  })
})
