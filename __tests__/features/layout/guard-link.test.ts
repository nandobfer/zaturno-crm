import { describe, expect, it } from 'vitest'
import { guardedLinkTarget } from '@/features/layout/utils/guard-link'

const click = (over: Partial<Parameters<typeof guardedLinkTarget>[0]> = {}) => ({
  button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, ...over,
})
const anchor = (href: string, over: { target?: string; download?: boolean } = {}) => ({
  href, target: over.target ?? '', hasAttribute: (name: string) => name === 'download' && Boolean(over.download),
})
const here = { origin: 'https://crm.test', pathname: '/acme/produtos/p1', search: '' }

describe('links interceptados pelo aviso de alterações não salvas', () => {
  it('link interno para outra tela devolve o destino com busca e hash', () => {
    expect(guardedLinkTarget(click(), anchor('https://crm.test/acme/funil?aba=x#topo'), here)).toBe('/acme/funil?aba=x#topo')
    expect(guardedLinkTarget(click(), anchor('/acme/produtos'), here)).toBe('/acme/produtos')
  })

  it('não intercepta nova aba, modificadores, download, outra origem, mesma URL ou clique já tratado', () => {
    expect(guardedLinkTarget(click({ ctrlKey: true }), anchor('/acme/funil'), here)).toBeNull()
    expect(guardedLinkTarget(click({ metaKey: true }), anchor('/acme/funil'), here)).toBeNull()
    expect(guardedLinkTarget(click({ button: 1 }), anchor('/acme/funil'), here)).toBeNull()
    expect(guardedLinkTarget(click({ defaultPrevented: true }), anchor('/acme/funil'), here)).toBeNull()
    expect(guardedLinkTarget(click(), anchor('/acme/funil', { target: '_blank' }), here)).toBeNull()
    expect(guardedLinkTarget(click(), anchor('/acme/modelo.xlsx', { download: true }), here)).toBeNull()
    expect(guardedLinkTarget(click(), anchor('https://outro.site/x'), here)).toBeNull()
    expect(guardedLinkTarget(click(), anchor('/acme/produtos/p1#main-content'), here)).toBeNull()
    expect(guardedLinkTarget(click(), null, here)).toBeNull()
  })
})
