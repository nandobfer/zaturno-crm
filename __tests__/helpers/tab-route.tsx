import { useSyncExternalStore, type ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Navegação falsa para telas com abas no caminho (ZC-27), sobre o `window.location` do DOM de teste. As abas trocam e
 * redirecionam por `history.replaceState` (ZC-59: a aba não entra no histórico), como no App Router; aqui
 * `pushState`/`replaceState` são registradas em `tabRouter.push`/`tabRouter.replace` e avisam
 * `usePathname`/`useSearchParams`. `router.push` e
 * `router.replace` (navegação para outra tela) ficam em `routerPush`/`routerReplace`. Filtros em `useUrlFilters`
 * (que leem `window.location`) continuam valendo. Uso:
 *
 *   vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
 *   tabRouter.reset('/acme/configuracoes/ficha')
 *   render(<ClientProfileTab />)
 */
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

export const tabRouter = {
  /** `history.pushState` (entrada nova; a troca de aba não usa). */
  push: vi.fn<(href: string) => void>(),
  /** `history.replaceState` (troca de aba e redirecionamento para a aba). */
  replace: vi.fn<(href: string) => void>(),
  routerPush: vi.fn((href: string) => window.history.pushState(null, '', href)),
  routerReplace: vi.fn((href: string) => window.history.replaceState(null, '', href)),
  /** Caminho atual (sem a query). */
  get path() {
    return window.location.pathname
  },
  /** Endereço inicial do caso; limpa as chamadas. */
  reset(href = '/') {
    original.replaceState(null, '', href)
    for (const spy of [tabRouter.push, tabRouter.replace, tabRouter.routerPush, tabRouter.routerReplace]) spy.mockClear()
    notify()
  },
}

const original = { pushState: window.history.pushState.bind(window.history), replaceState: window.history.replaceState.bind(window.history) }
window.history.pushState = (state: unknown, title: string, url?: string | URL | null) => {
  original.pushState(state, title, url)
  tabRouter.push(String(url))
  notify()
}
window.history.replaceState = (state: unknown, title: string, url?: string | URL | null) => {
  original.replaceState(state, title, url)
  tabRouter.replace(String(url))
  notify()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const useHref = () => useSyncExternalStore(subscribe, () => `${window.location.pathname}${window.location.search}`)

export function nextNavigationMock() {
  return {
    useRouter: () => ({ push: tabRouter.routerPush, replace: tabRouter.routerReplace, back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useHref().split('?')[1] ?? ''),
    usePathname: () => useHref().split('?')[0]!,
    useParams: () => ({}),
  }
}

/** Re-renderiza os filhos a cada troca de endereço (útil para ler o caminho atual no meio do teste). */
export function RoutedTab({ children }: { children: ReactNode }) {
  useHref()
  return <>{children}</>
}
