import { describe, expect, it } from 'vitest'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'
import { landingContentSchema, landingPublishSchema, type LandingContent } from '@/features/landing/schemas'
import { sameLandingContent } from '@/features/landing/utils/landing-content'
import { landingNavItems, visibleLandingSections } from '@/features/landing/utils/landing-sections'

const errorsOf = (value: unknown) => {
  const result = landingContentSchema.safeParse(value)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}
const features = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, icone: 'chart' as const, titulo: `R${i}`, texto: 'x' }))
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, titulo: `P${i}`, texto: 'x' }))

describe('conteúdo da página de apresentação (ZC-14)', () => {
  it('o conteúdo de fábrica é válido e é o da página atual (rede do início ligada, todas as seções visíveis)', () => {
    expect(landingContentSchema.parse(content)).toEqual(content)
    expect(content.particulas.redeNoInicio).toBe(true)
    expect(content.secoes).toEqual([
      { id: 'recursos', visivel: true },
      { id: 'como-funciona', visivel: true },
      { id: 'planos', visivel: true },
      { id: 'convite', visivel: true },
    ])
  })

  it('limites das listas: recursos 1–9, passos 1–6, destaques 0–5', () => {
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: [] } })).toEqual(['Mantenha ao menos 1 recurso(s)'])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: features(9) } })).toEqual([])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: features(10) } })).toEqual(['Use no máximo 9 recurso(s)'])
    expect(errorsOf({ ...content, passos: { ...content.passos, itens: steps(7) } })).toEqual(['Use no máximo 6 passo(s)'])
    expect(errorsOf({ ...content, passos: { ...content.passos, itens: [] } })).toEqual(['Mantenha ao menos 1 passo(s)'])
    expect(errorsOf({ ...content, inicio: { ...content.inicio, destaques: [] } })).toEqual([])
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `d${i}`, texto: 'x' }))
    expect(errorsOf({ ...content, inicio: { ...content.inicio, destaques: six } })).toEqual(['Use no máximo 5 destaques'])
  })

  it('seções: cada uma exatamente uma vez; ícone fora da lista e texto vazio recusados (mensagens em pt-BR)', () => {
    const repeated = [...content.secoes.slice(0, 3), { id: 'recursos', visivel: true }]
    expect(errorsOf({ ...content, secoes: repeated })).toEqual(['Cada seção precisa aparecer uma vez na ordem'])
    expect(errorsOf({ ...content, secoes: content.secoes.slice(0, 3) })).toEqual(['Cada seção precisa aparecer uma vez na ordem'])
    expect(errorsOf({ ...content, recursos: { ...content.recursos, itens: [{ ...features(1)[0]!, icone: 'rocket' }] } })).toEqual(['Escolha um ícone'])
    expect(errorsOf({ ...content, convite: { ...content.convite, titulo: '   ' } })).toEqual(['Informe o título'])
    expect(errorsOf({ ...content, seo: { ...content.seo, titulo: 'x'.repeat(71) } })).toEqual(['Use no máximo 70 caracteres'])
    expect(errorsOf({ ...content, extra: 1 })).toHaveLength(1)
  })

  it('publicação: notas opcionais (padrão vazio) e no máximo 500 caracteres', () => {
    expect(landingPublishSchema.parse({ conteudo: content }).notas).toBe('')
    expect(landingPublishSchema.safeParse({ conteudo: content, notas: 'x'.repeat(501) }).success).toBe(false)
  })

  it('mesmo conteúdo: ignora espaços nas pontas e a ordem das chaves; mudança de ordem das seções conta', () => {
    const { seo, ...rest } = content
    const reordered = { ...rest, seo: { descricao: seo.descricao, titulo: `  ${seo.titulo} ` } } as LandingContent
    expect(sameLandingContent(reordered, content)).toBe(true)
    expect(sameLandingContent({ ...content, secoes: [...content.secoes].reverse() }, content)).toBe(false)
    expect(sameLandingContent({ ...content, particulas: { redeNoInicio: false } }, content)).toBe(false)
  })
})

describe('seções e menu do topo', () => {
  const custom: LandingContent = {
    ...content,
    passos: { ...content.passos, rotuloMenu: 'Passo a passo' },
    secoes: [
      { id: 'convite', visivel: true },
      { id: 'como-funciona', visivel: true },
      { id: 'recursos', visivel: false },
      { id: 'planos', visivel: true },
    ],
  }

  it('só as visíveis, na ordem publicada; Planos some sem plano ativo', () => {
    expect(visibleLandingSections(custom.secoes, { hasPlans: true })).toEqual(['convite', 'como-funciona', 'planos'])
    expect(visibleLandingSections(custom.secoes, { hasPlans: false })).toEqual(['convite', 'como-funciona'])
  })

  it('menu: mesma ordem, nomes publicados e sem âncora para o convite final', () => {
    expect(landingNavItems(custom, { hasPlans: true })).toEqual([
      { id: 'como-funciona', label: 'Passo a passo' },
      { id: 'planos', label: 'Planos' },
    ])
  })
})
