import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { isChannelAuthorized, parseChannel, type ChannelAuthDeps } from '@/lib/pusher/channel-auth'
import { LEARNING_CATALOG_CHANNEL, LEARNING_CHANNEL } from '@/lib/pusher/channel-names'
import { isLearningCourseKey, learningCoursePrefix, learningLessonVideoKey } from '@/lib/storage/keys'
import { storageKeyInfo, storageResourceLabel } from '@/lib/storage/resources'
import { storageOperationCategory } from '@/lib/storage/usage-events'
import { ADMIN_NAV, adminHomeHref, visibleSections } from '@/features/layout/navigation'
import { requiresForPath } from '@/features/layout/utils/route-permissions'
import { CATEGORY_SEED } from '@/features/learning/constants'
import { createFakeModel } from '../helpers/learning-models'
import { makeUser } from '../helpers/auth'

const mocks = vi.hoisted(() => ({ fake: { current: null as null | { Model: unknown } } }))
vi.mock('@/lib/db/models/LearningCategory', () => ({
  get LearningCategory() {
    return mocks.fake.current!.Model
  },
}))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

const noDeps: ChannelAuthDeps = { companyContextById: async () => null, canAccessConversation: async () => false }

describe('storage do Aprender', () => {
  it('as chaves ficam sob learning/courses/{curso}/ e só valem para o próprio curso', () => {
    const key = learningLessonVideoKey('c1', 'a1', 'Aula 01.mp4')
    expect(key.startsWith(learningCoursePrefix('c1'))).toBe(true)
    expect(isLearningCourseKey(key, 'c1')).toBe(true)
    expect(isLearningCourseKey(key, 'c2')).toBe(false)
    expect(isLearningCourseKey(`${learningCoursePrefix('c1')}../x`, 'c1')).toBe(false)
  })

  it('o consumo agrupa o prefixo global learning/ em um recurso sem empresa', () => {
    expect(storageKeyInfo('learning/courses/c1/aulas/a1/video.mp4')).toEqual({ companyId: null, resource: 'learning' })
    expect(storageResourceLabel('learning')).toBe('Vídeos e capas do Aprender')
  })

  it('envio em partes e exclusão contam como gravação', () => {
    expect(storageOperationCategory('multipart')).toBe('gravacao')
    expect(storageOperationCategory('delete')).toBe('gravacao')
    expect(storageOperationCategory('read')).toBe('acesso')
  })
})

describe('canal privado do Aprender', () => {
  it('é global e só quem gerencia cursos assina', async () => {
    expect(parseChannel(LEARNING_CHANNEL)).toEqual({ kind: 'learning' })
    expect(await isChannelAuthorized(buildAuthContext(makeUser(['admin'])), LEARNING_CHANNEL, noDeps)).toBe(true)
    expect(await isChannelAuthorized(buildAuthContext(makeUser(['vendedor'])), LEARNING_CHANNEL, noDeps)).toBe(false)
  })

  it('o canal dos alunos é global e qualquer usuário autenticado assina; o do painel segue restrito', async () => {
    expect(parseChannel(LEARNING_CATALOG_CHANNEL)).toEqual({ kind: 'learning-catalog' })
    expect(await isChannelAuthorized(buildAuthContext(makeUser(['vendedor'])), LEARNING_CATALOG_CHANNEL, noDeps)).toBe(true)
    expect(await isChannelAuthorized(buildAuthContext(makeUser([])), LEARNING_CATALOG_CHANNEL, noDeps)).toBe(true)
    expect(await isChannelAuthorized(buildAuthContext(makeUser(['vendedor'])), LEARNING_CHANNEL, noDeps)).toBe(false)
  })
})

describe('menu da Administração', () => {
  it('"Cursos" vem logo depois de "Perfis" e exige learning.manage', () => {
    const items = ADMIN_NAV.flatMap((section) => section.items)
    const labels = items.map((item) => item.label)
    expect(labels[labels.indexOf('Perfis') + 1]).toBe('Cursos')
    expect(items.find((item) => item.label === 'Cursos')).toMatchObject({ href: '/administracao/cursos', requires: ['learning.manage'] })
  })

  it('só aparece para quem tem a permissão; a URL direta usa a mesma exigência (tela de acesso negado)', () => {
    const can = (allowed: string[]) => (keys: readonly string[]) => keys.some((key) => allowed.includes(key))
    const labelsOf = (allowed: string[]) => visibleSections(ADMIN_NAV, can(allowed) as never).flatMap((section) => section.items.map((item) => item.label))
    expect(labelsOf(['roles.view'])).not.toContain('Cursos')
    expect(labelsOf(['roles.view', 'learning.manage'])).toEqual(['Perfis', 'Cursos'])
    expect(requiresForPath('/administracao/cursos', 'admin')).toEqual(['learning.manage'])
    expect(requiresForPath('/administracao/cursos/vendas', 'admin')).toEqual(['learning.manage'])
    expect(adminHomeHref(can(['learning.manage']) as never)).toBe('/administracao/cursos')
  })
})

describe('migração das categorias do Aprender', () => {
  beforeEach(() => {
    mocks.fake.current = createFakeModel([{ field: 'nomeNormalizado' }], () => ({ ativa: true }))
  })

  it('cria as 5 categorias iniciais e rodar de novo não duplica nem desfaz alterações', async () => {
    const { seedLearningCategories } = await import('@/lib/db/migrations/learning-categories-seed')
    const fake = mocks.fake.current as unknown as ReturnType<typeof createFakeModel>
    expect(await seedLearningCategories()).toBe(5)
    expect([...fake.rows.values()].map((row) => row.nome)).toEqual([...CATEGORY_SEED])

    const vendas = [...fake.rows.values()].find((row) => row.nome === 'Vendas')!
    vendas.ativa = false
    expect(await seedLearningCategories()).toBe(0)
    expect(fake.rows.size).toBe(5)
    expect([...fake.rows.values()].find((row) => row.nome === 'Vendas')!.ativa).toBe(false)
  })
})
