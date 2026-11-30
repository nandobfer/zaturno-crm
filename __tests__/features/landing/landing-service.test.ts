import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  latest: vi.fn(),
  findVersion: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  users: vi.fn(),
  connect: vi.fn(),
  warn: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: mocks.connect }))
vi.mock('@/lib/db/models/LandingVersion', () => ({
  LandingVersion: {
    findOne: (filter?: unknown) => ({ lean: () => mocks.findVersion(filter) }),
    // A vigente é a primeira da lista (`list(1)` do store do módulo).
    find: () => ({ sort: () => ({ limit: (n: number) => ({ lean: async () => (n === 1 ? [await mocks.latest()].filter(Boolean) : mocks.list()) }) }) }),
    create: mocks.create,
  },
}))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => ({ select: () => ({ lean: () => mocks.users() }) }) } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: mocks.warn }) }))

import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import { getLandingOverview, getPublicLandingContent, publishLandingVersion } from '@/features/landing/services/landing-service'
import type { LandingContent } from '@/features/landing/schemas'
import { moduleTestRuntime } from '../../helpers/module-runtime'

/** ZC-76: as regras de versão são do módulo `/landing` da biblioteca; a auditoria e o aviso passam pela central. */
let central: ReturnType<typeof moduleTestRuntime>

const PUBLISHER = 'a00000000000000000000001'
const actor = { userId: PUBLISHER, authId: PUBLISHER }
const withInvite = (titulo: string): LandingContent => ({ ...content, convite: { ...content.convite, titulo } })
const record = (versao: number, conteudo: unknown = withInvite(`Convite ${versao}`)) => ({ versao, conteudo, notas: '', publicadoPor: PUBLISHER, publicadoEm: new Date('2026-11-21T12:00:00Z') })

beforeEach(() => {
  vi.clearAllMocks()
  central = moduleTestRuntime({ warn: mocks.warn })
  mocks.connect.mockResolvedValue(undefined)
  mocks.latest.mockResolvedValue(null)
  mocks.users.mockResolvedValue([{ _id: PUBLISHER, nome: 'Ana' }])
  mocks.create.mockResolvedValue({})
})

describe('conteúdo da página pública (ZC-14)', () => {
  it('sem versão publicada: o conteúdo de fábrica; com versão: o da vigente', async () => {
    await expect(getPublicLandingContent()).resolves.toEqual(content)
    mocks.latest.mockResolvedValue(record(3))
    expect((await getPublicLandingContent()).convite.titulo).toBe('Convite 3')
  })

  it('banco fora do ar ou conteúdo gravado inválido: nunca lança, cai no de fábrica e avisa no log', async () => {
    mocks.connect.mockRejectedValue(new Error('sem banco'))
    await expect(getPublicLandingContent()).resolves.toEqual(content)
    mocks.connect.mockResolvedValue(undefined)
    mocks.latest.mockResolvedValue(record(2, { seo: 'quebrado' }))
    await expect(getPublicLandingContent()).resolves.toEqual(content)
    expect(mocks.warn).toHaveBeenCalledTimes(2)
  })
})

describe('publicar uma nova versão', () => {
  it('sem versão: cria a versão 1, audita e avisa o card em tempo real uma vez', async () => {
    await expect(publishLandingVersion({ conteudo: withInvite('Novo'), notas: 'convite' }, actor)).resolves.toEqual({ versao: 1 })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ versao: 1, notas: 'convite', publicadoPor: PUBLISHER, conteudo: withInvite('Novo') }))
    expect(central.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'LandingPagePlataforma', entidadeId: '1', acao: 'PUBLICAR', antes: { versao: 0 }, depois: expect.objectContaining({ versao: 1, redeNoInicio: true }) }))
    expect(central.trigger).toHaveBeenCalledTimes(1)
    expect(central.trigger).toHaveBeenCalledWith('private-integration-landing', 'landing-published', { versao: 1 })
  })

  it('conteúdo igual ao da vigente (ou ao de fábrica, sem publicação) → 400 sem gravar', async () => {
    await expect(publishLandingVersion({ conteudo: content, notas: '' }, actor)).rejects.toMatchObject({ status: 400, code: 'LANDING_UNCHANGED' })
    mocks.latest.mockResolvedValue(record(2))
    await expect(publishLandingVersion({ conteudo: withInvite('Convite 2'), notas: '' }, actor)).rejects.toMatchObject({ status: 400, code: 'LANDING_UNCHANGED' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(central.trigger).not.toHaveBeenCalled()
  })

  it('outra publicação ganhou a corrida (índice único) → 409 sem auditar', async () => {
    mocks.latest.mockResolvedValue(record(1))
    mocks.create.mockRejectedValue(Object.assign(new Error('dup'), { code: 11000 }))
    await expect(publishLandingVersion({ conteudo: withInvite('Outro'), notas: '' }, actor)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    expect(central.audit).not.toHaveBeenCalled()
  })

  it('restaurar a versão 1 com a 2 vigente: publica a 3 com o conteúdo da 1, sem apagar nada', async () => {
    mocks.latest.mockResolvedValue(record(2))
    await expect(publishLandingVersion({ conteudo: withInvite('Convite 1'), notas: 'volta para a 1' }, actor)).resolves.toEqual({ versao: 3 })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ versao: 3, conteudo: withInvite('Convite 1') }))
  })

  it('a falha do aviso em tempo real não desfaz a publicação', async () => {
    central.trigger.mockRejectedValue(new Error('pusher'))
    await expect(publishLandingVersion({ conteudo: withInvite('X'), notas: '' }, actor)).resolves.toEqual({ versao: 1 })
  })
})

describe('páginas dos agentes (ZC-58)', () => {
  /** Versão publicada antes da ZC-58: sem o bloco `agentes`. */
  const legacy = () => {
    const { agentes: _agentes, ...rest } = withInvite('Convite antigo')
    return rest
  }

  it('versão publicada antes das páginas: mantém os textos dela e recebe as páginas de fábrica, sem aviso', async () => {
    mocks.latest.mockResolvedValue(record(4, legacy()))
    const result = await getPublicLandingContent()
    expect(result.convite.titulo).toBe('Convite antigo')
    expect(result.agentes).toEqual(content.agentes)
    expect(mocks.warn).not.toHaveBeenCalled()
  })

  it('mudar só um texto de agente publica; o mesmo conteúdo da versão antiga (sem agentes) continua "igual"', async () => {
    mocks.latest.mockResolvedValue(record(4, legacy()))
    await expect(publishLandingVersion({ conteudo: { ...withInvite('Convite antigo') }, notas: '' }, actor)).rejects.toMatchObject({ status: 400, code: 'LANDING_UNCHANGED' })
    const changed = withInvite('Convite antigo')
    changed.agentes = { ...changed.agentes, garimpeiro: { ...changed.agentes.garimpeiro, convite: { ...changed.agentes.garimpeiro.convite, titulo: 'Garimpe já' } } }
    await expect(publishLandingVersion({ conteudo: changed, notas: '' }, actor)).resolves.toEqual({ versao: 5 })
  })

  it('página de agente gravada inválida: cai no conteúdo de fábrica inteiro, com aviso no log', async () => {
    const broken = { ...content, agentes: { ...content.agentes, atendente: { seo: 'quebrado' } } }
    mocks.latest.mockResolvedValue(record(2, broken))
    await expect(getPublicLandingContent()).resolves.toEqual(content)
    expect(mocks.warn).toHaveBeenCalledTimes(1)
  })
})

describe('destaque do botão Agentes (ZC-61)', () => {
  /** Versão publicada antes da ZC-61 (como a 23 vigente): sem o bloco `destaqueAgentes` e com a rede desligada. */
  const legacy = () => {
    const { destaqueAgentes: _destaque, ...rest } = { ...withInvite('Convite 23'), particulas: { redeNoInicio: false } }
    return rest
  }

  it('versão anterior ao destaque: mantém o conteúdo dela e recebe o destaque de fábrica (ligado), sem aviso', async () => {
    mocks.latest.mockResolvedValue(record(23, legacy()))
    const result = await getPublicLandingContent()
    expect(result.convite.titulo).toBe('Convite 23')
    expect(result.particulas.redeNoInicio).toBe(false)
    expect(result.destaqueAgentes).toEqual(content.destaqueAgentes)
    expect(result.destaqueAgentes.ativo).toBe(true)
    expect(mocks.warn).not.toHaveBeenCalled()
  })

  it('publicar só com o destaque desligado gera versão nova e audita o destaque', async () => {
    mocks.latest.mockResolvedValue(record(23, legacy()))
    const off = { ...withInvite('Convite 23'), particulas: { redeNoInicio: false }, destaqueAgentes: { ...content.destaqueAgentes, ativo: false } }
    await expect(publishLandingVersion({ conteudo: off, notas: '' }, actor)).resolves.toEqual({ versao: 24 })
    expect(central.audit).toHaveBeenCalledWith(expect.objectContaining({ depois: expect.objectContaining({ destaqueAgentes: { ativo: false, efeito: 'aura' } }) }))
  })
})

describe('histórico', () => {
  it('vigente (a maior) com o conteúdo e o nome de quem publicou; histórico só com o resumo', async () => {
    mocks.list.mockResolvedValue([record(2), record(1)])
    const overview = await getLandingOverview()
    expect(overview.vigente).toMatchObject({ versao: 2, publicadoPorNome: 'Ana', conteudo: { convite: { titulo: 'Convite 2' } } })
    expect(overview.historico.map((item) => item.versao)).toEqual([2, 1])
    expect(overview.historico[0]).not.toHaveProperty('conteudo')
  })
})
