import { describe, expect, it } from 'vitest'
import { branchInputSchema, branchUpdateSchema } from '@/features/companies/schemas'

describe('schema da filial', () => {
  const base = { codigo: 'cba01', nome: 'Cuiabá', cidade: 'Cuiabá', uf: 'MT', regionalId: null, ativa: true }

  it('normaliza o código para maiúsculas', () => {
    expect(branchInputSchema.parse(base).codigo).toBe('CBA01')
  })

  it('recusa UF inválida com mensagem em pt-BR', () => {
    expect(branchInputSchema.safeParse({ ...base, uf: 'XX' }).error?.issues[0].message).toBe('UF inválida')
  })

  it('endereço e coordenadas são opcionais; latitude e longitude andam juntas', () => {
    expect(branchInputSchema.parse({ ...base, endereco: 'Rua A, 10', latitude: -15.6, longitude: -56.1 })).toMatchObject({ latitude: -15.6, longitude: -56.1 })
    expect(branchInputSchema.safeParse(base).success).toBe(true)
    expect(branchInputSchema.safeParse({ ...base, latitude: -15.6, longitude: null }).error?.issues[0].message).toBe('Informe latitude e longitude juntas')
    expect(branchInputSchema.safeParse({ ...base, latitude: 95, longitude: 10 }).success).toBe(false)
  })

  it('regressão: PATCH parcial não apaga endereço/coordenadas gravados (sem defaults)', () => {
    expect(branchUpdateSchema.parse({ ativa: false })).toEqual({ ativa: false })
  })
})
