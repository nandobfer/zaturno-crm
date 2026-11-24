import { vi } from 'vitest'

/**
 * Mock de `@/features/whatsapp/numbers/credentials` (ZC-37) com a mesma regra do real: o número informado (ou o único
 * ativo, sem número informado). `current()` devolve o número da empresa, `'inactive'` (desativado) ou `null` (sem
 * número). Uso: `vi.mock('@/features/whatsapp/numbers/credentials', () => numberCredentialsMock(() => mocks.number))`.
 */
export type MockNumber = { id: string; ativo?: boolean; [key: string]: unknown }

export async function numberCredentialsMock(current: () => MockNumber | 'inactive' | null) {
  const { DomainError } = await import('@/lib/auth/company-route')
  const resolveCompanyNumber = vi.fn(async (_companyId: string, numberId?: string | null) => {
    const number = current()
    if (number === 'inactive') return { ok: false as const, reason: 'inactive' as const }
    if (!number) return { ok: false as const, reason: numberId ? ('not_found' as const) : ('not_configured' as const) }
    if (numberId && numberId !== number.id) return { ok: false as const, reason: 'not_found' as const }
    if (number.ativo === false) return { ok: false as const, reason: 'inactive' as const }
    return { ok: true as const, number: { ativo: true, ...number } }
  })
  const requireCompanyNumber = vi.fn(async (companyId: string, numberId?: string | null) => {
    const resolution = await resolveCompanyNumber(companyId, numberId)
    if (resolution.ok) return resolution.number
    if (resolution.reason === 'not_found') throw new DomainError(404, 'Número de WhatsApp não encontrado', 'NUMBER_NOT_FOUND')
    if (resolution.reason === 'inactive') throw new DomainError(409, 'O número de WhatsApp escolhido está desativado.', 'WHATSAPP_NUMBER_INACTIVE')
    throw new DomainError(409, 'O WhatsApp não está configurado para esta empresa.', 'WHATSAPP_NOT_CONFIGURED')
  })
  const loadNumber = vi.fn(async (_companyId: string, numberId?: string | null) => {
    const number = current()
    if (!number || number === 'inactive') return number === 'inactive' ? { id: numberId ?? 'n-inativo', ativo: false } : null
    return !numberId || numberId === number.id ? { ativo: true, ...number } : null
  })
  return {
    WHATSAPP_NUMBER_REQUIRED: 'WHATSAPP_NUMBER_REQUIRED',
    resolveCompanyNumber,
    requireCompanyNumber,
    loadNumber,
    listActiveNumbers: vi.fn(async () => {
      const number = current()
      return number && number !== 'inactive' && number.ativo !== false ? [number] : []
    }),
    credentialsOf: (doc: unknown) => doc,
    setNumberStatus: vi.fn(),
    findCompanyNumberDoc: vi.fn(async () => {
      const number = current()
      return number && number !== 'inactive' ? number : null
    }),
  }
}
