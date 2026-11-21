import { useEffect, type ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Apoio dos testes da arte da entrada com tsParticles (canvas não roda no happy-dom).
 *
 * Uso:
 * - `vi.mock('@tsparticles/react', () => tsParticlesReactMock())` (ou `tsParticlesReactMock({ container })` para receber
 *   o contêiner no `particlesLoaded`)
 * - `vi.mock('@tsparticles/slim', () => ({ loadSlim: vi.fn(async () => {}) }))`
 * - `vi.mock('@tsparticles/plugin-manual-particles', () => ({ loadManualParticlesPlugin: vi.fn(async () => {}) }))`
 */
export function tsParticlesReactMock(loaded?: { container: unknown }) {
  function Particles(props: { id?: string; options?: unknown; className?: string; particlesLoaded?: (container?: never) => unknown }) {
    const { particlesLoaded } = props
    // Com `loaded`, entrega o contêiner falso ao `particlesLoaded`, como o pacote faz depois de carregar o canvas.
    useEffect(() => {
      if (loaded) void particlesLoaded?.(loaded.container as never)
    }, [particlesLoaded])
    return <div data-testid="tsparticles" data-id={props.id} data-options={JSON.stringify(props.options)} className={props.className} />
  }
  return {
    default: Particles,
    Particles,
    ParticlesProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
  }
}

/** Opções recebidas pelo `Particles` mockado. */
export function particlesOptionsOf(element: HTMLElement): unknown {
  return JSON.parse(element.getAttribute('data-options') ?? 'null')
}

/** Fixa a largura simulada: `matchMedia` responde `matches` para qualquer consulta (happy-dom simula 1024 px). */
export function stubMatchMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    matches,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

/** Devolve `value` para o token CSS `name` no `getComputedStyle` (o happy-dom não carrega o CSS do tema). */
export function stubCssToken(name: string, value: string) {
  const original = window.getComputedStyle.bind(window)
  return vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element, pseudo?: string | null) => {
    const style = original(element, pseudo)
    return new Proxy(style, {
      get(target, key) {
        if (key === 'getPropertyValue') return (property: string) => (property === name ? value : target.getPropertyValue(property))
        const result = Reflect.get(target, key, target)
        return typeof result === 'function' ? result.bind(target) : result
      },
    })
  })
}
