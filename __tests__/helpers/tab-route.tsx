import { useSyncExternalStore, type ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Roteador falso para telas com abas no caminho (ZC-27), sobre o `window.location` do DOM de teste: `push`/`replace`
 * trocam o endereço e `RoutedTab` relê o segmento da aba, como a navegação real remonta a página da aba. Filtros em
 * `useUrlFilters` (que leem `window.location`) continuam valendo. Uso:
 *
 *   vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
 *   tabRouter.reset('/acme/configuracoes/ficha')
 *   render(<RoutedTab base="/acme/configuracoes/ficha">{(secao) => <ClientProfileTab secao={secao} />}</RoutedTab>)
 */
const listeners = new Set<() => void>()

function navigate(href: string) {
  window.history.replaceState(null, '', href)
  listeners.forEach((listener) => listener())
}

export const tabRouter = {
  push: vi.fn((href: string) => navigate(href)),
  replace: vi.fn((href: string) => navigate(href)),
  /** Caminho atual (sem a query). */
  get path() {
    return window.location.pathname
  },
  get query() {
    return window.location.search.replace(/^\?/, '')
  },
  /** Endereço inicial do caso e limpa as chamadas. */
  reset(href = '/') {
    window.history.replaceState(null, '', href)
    tabRouter.push.mockClear()
    tabRouter.replace.mockClear()
  },
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const useHref = () => useSyncExternalStore(subscribe, () => `${window.location.pathname}${window.location.search}`)

export function nextNavigationMock() {
  return {
    useRouter: () => ({ push: tabRouter.push, replace: tabRouter.replace, back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useHref().split('?')[1] ?? ''),
    usePathname: () => useHref().split('?')[0]!,
    useParams: () => ({}),
  }
}

/** Segmentos depois de `base` no caminho atual (a aba e, se houver, a sub-aba). */
export function RoutedTab({ base, children }: { base: string; children: (tab: string | null, sub: string | null) => ReactNode }) {
  const path = useHref().split('?')[0]!
  const rest = path.startsWith(`${base}/`) ? path.slice(base.length + 1).split('/') : []
  return <>{children(rest[0] ?? null, rest[1] ?? null)}</>
}
