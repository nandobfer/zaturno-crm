import { useSyncExternalStore, type ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Roteador falso para telas com abas no caminho (ZC-27): `push`/`replace` mudam o caminho atual e `RoutedTab` relê o
 * segmento da aba, como a navegação real remonta a página da aba. Uso:
 *
 *   vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
 *   render(<RoutedTab base="/acme/configuracoes/ficha">{(secao) => <ClientProfileTab secao={secao} />}</RoutedTab>)
 */
const listeners = new Set<() => void>()
let current = ''

function navigate(href: string) {
  current = href
  listeners.forEach((listener) => listener())
}

export const tabRouter = {
  push: vi.fn((href: string) => navigate(href)),
  replace: vi.fn((href: string) => navigate(href)),
  /** Caminho atual (sem a query). */
  get path() {
    return current.split('?')[0]!
  },
  get query() {
    return current.split('?')[1] ?? ''
  },
  reset(path = '') {
    current = path
    tabRouter.push.mockClear()
    tabRouter.replace.mockClear()
  },
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function nextNavigationMock() {
  return {
    useRouter: () => ({ push: tabRouter.push, replace: tabRouter.replace, back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => tabRouter.query)),
    usePathname: () => useSyncExternalStore(subscribe, () => tabRouter.path),
    useParams: () => ({}),
  }
}

/** Segmentos depois de `base` no caminho atual (a aba e, se houver, a sub-aba). */
export function RoutedTab({ base, children }: { base: string; children: (tab: string | null, sub: string | null) => ReactNode }) {
  const path = useSyncExternalStore(subscribe, () => tabRouter.path)
  const rest = path.startsWith(`${base}/`) ? path.slice(base.length + 1).split('/') : []
  return <>{children(rest[0] ?? null, rest[1] ?? null)}</>
}
