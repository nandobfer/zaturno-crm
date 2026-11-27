import React from 'react'

/**
 * Mock de `framer-motion` para os testes (padrão do Smart Desk): `motion.*` vira a tag HTML
 * sem as props de animação e `AnimatePresence` só renderiza os filhos.
 *
 * Uso: `vi.mock('framer-motion', () => framerMotionMock())`. Com `{ keepLayoutId: true }`, o `layoutId` vira
 * `data-layout-id` para o teste afirmar a ligação de layout compartilhado (ex.: formulário que consolida no item).
 */
const MOTION_PROPS = new Set([
  'initial', 'animate', 'exit', 'variants', 'transition', 'whileTap', 'whileHover', 'whileDrag',
  'layout', 'layoutId', 'drag', 'dragConstraints', 'onAnimationComplete',
])

export function framerMotionMock({ keepLayoutId = false }: { keepLayoutId?: boolean } = {}) {
  const cache: Record<string, React.FC<Record<string, unknown>>> = {}
  const passthrough = (tag: string) =>
    function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
      const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
      if (keepLayoutId && typeof props.layoutId === 'string') domProps['data-layout-id'] = props.layoutId
      return React.createElement(tag, domProps, children)
    }
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    MotionConfig: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    LayoutGroup: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    motion: new Proxy({}, { get: (_, tag: string) => (cache[tag] ??= passthrough(tag)) }),
    useReducedMotion: () => true,
    useIsPresent: () => true,
    useMotionValue: (value: unknown) => ({ get: () => value, set: () => {} }),
    animate: () => ({ stop: () => {} }),
  }
}
