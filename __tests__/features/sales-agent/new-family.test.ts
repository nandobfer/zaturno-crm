import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useCustomFieldSettings: vi.fn(), useUpdateCustomField: vi.fn() }))

import { newFamilyError } from '@/features/sales-agent/components/settings/NewFamilyForm'

describe('nova família', () => {
  it('aceita nome novo e recusa vazio, longo ou repetido (sem acento/caixa)', () => {
    expect(newFamilyError('Acompanhamentos', ['Lanches', 'Porções'])).toBeNull()
    expect(newFamilyError(' ', [])).toBe('Escreva o nome da família')
    expect(newFamilyError('x'.repeat(61), [])).toBe('Use até 60 caracteres')
    expect(newFamilyError('porcoes', ['Lanches', 'Porções'])).toBe('Essa família já existe')
  })
})
