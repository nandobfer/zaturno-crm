/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('@/features/integrations/components/detail/DebugToggleButton', () => ({ DebugToggleButton: () => null }))

import { DetailHeader } from '@/features/integrations/components/detail/DetailHeader'
import { getIntegrationDef } from '@/lib/integrations/catalog'

afterEach(cleanup)

const data = { publicValues: {}, secrets: {}, health: { status: 'ok' }, encryptionKeyConfigured: true } as never

describe('DetailHeader: botão de voltar opcional (ZC-67)', () => {
  it('com `back`, mostra o link de voltar à esquerda do nome da integração', () => {
    const def = getIntegrationDef('ai_openai')
    render(<DetailHeader def={def} data={data} hasAnySecret={false} back={{ href: '/administracao/integracoes/ai', label: 'Voltar aos provedores' }} />)
    const link = screen.getByRole('link', { name: 'Voltar aos provedores' })
    expect(link.getAttribute('href')).toBe('/administracao/integracoes/ai')
    expect(link.nextElementSibling).toBe(screen.getByRole('heading', { level: 1, name: def.name }))
  })

  it('sem `back` (demais integrações), não há botão de voltar', () => {
    const def = getIntegrationDef('ai')
    render(<DetailHeader def={def} data={data} hasAnySecret={false} />)
    expect(screen.getByRole('heading', { level: 1, name: def.name })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Voltar aos provedores' })).toBeNull()
  })
})
