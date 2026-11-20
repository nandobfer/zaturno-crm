import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  globalOn: false,
  find: vi.fn(),
  exists: vi.fn(async () => ({ _id: 'x' })),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/garimpeiro/services/global-switch', () => ({ isGarimpeiroGlobalOn: vi.fn(async () => mocks.globalOn) }))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({
  GarimpeiroSettings: { find: mocks.find, exists: mocks.exists, findOne: () => ({ lean: async () => ({ ativo: true }) }) },
}))

import { toLoaded, activeGarimpeiro, isGarimpeiroActive } from '@/features/garimpeiro/services/settings-store'
import { classifyAllCompanies } from '@/features/garimpeiro/services/classification-service'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.globalOn = false
})

describe('Garimpeiro com o interruptor global', () => {
  it('ligado na empresa mas desligado no global: não vale (ativo efetivo falso), o da empresa fica guardado', () => {
    expect(toLoaded({ ativo: true }, false)).toMatchObject({ ativo: false, ativoEmpresa: true, ativoGlobal: false })
    expect(toLoaded({ ativo: true }, true)).toMatchObject({ ativo: true, ativoEmpresa: true, ativoGlobal: true })
  })

  it('telas e filtros tratam como desligado', async () => {
    expect(await isGarimpeiroActive('aaaaaaaaaaaaaaaaaaaaaaaa')).toBe(false)
    expect(await activeGarimpeiro('aaaaaaaaaaaaaaaaaaaaaaaa')).toBeNull()
    expect(mocks.exists).not.toHaveBeenCalled()
    mocks.globalOn = true
    expect(await isGarimpeiroActive('aaaaaaaaaaaaaaaaaaaaaaaa')).toBe(true)
  })

  it('a rotina diária não classifica nenhuma empresa', async () => {
    expect(await classifyAllCompanies()).toBe('Agente Garimpeiro desligado em Integrações › Inteligência artificial')
    expect(mocks.find).not.toHaveBeenCalled()
  })
})
