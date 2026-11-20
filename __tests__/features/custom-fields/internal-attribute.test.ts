import { describe, expect, it } from 'vitest'
import { customFieldInputSchema } from '@/features/custom-fields/schemas'

const base = { rotulo: 'Custo', tipo: 'moeda', preenchidoPor: 'usuarios' }

describe('atributo interno do produto', () => {
  it('produto pode marcar o atributo como interno', () => {
    expect(customFieldInputSchema.parse({ ...base, entidade: 'produtos', interno: true }).interno).toBe(true)
  })

  it('campo do cliente nunca é interno', () => {
    expect(customFieldInputSchema.parse({ ...base, entidade: 'clientes', interno: true }).interno).toBe(false)
  })

  it('sem a marca, o atributo não é interno', () => {
    expect(customFieldInputSchema.parse({ ...base, entidade: 'produtos' }).interno).toBe(false)
  })
})
