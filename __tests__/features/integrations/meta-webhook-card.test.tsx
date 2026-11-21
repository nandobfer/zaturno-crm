/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/integrations/hooks/useMetaWebhookStatus', () => ({ useMetaWebhookStatus: () => mocks.query() }))

import { MetaWebhookCard } from '@/features/integrations/components/meta/MetaWebhookCard'

beforeEach(() => {
  mocks.perms = new Set(['integrations.meta.view'])
})
afterEach(() => cleanup())

describe('cartão Webhook da integração Meta', () => {
  it('mostra o endereço somente leitura e a situação do último evento', () => {
    mocks.query.mockReturnValue({
      isLoading: false, isError: false,
      data: { url: 'https://crm.test/api/webhooks/meta', ultimoEvento: { em: '2026-11-20T10:00:00.000Z', resultado: 'processado', detalhe: '1 mensagem(ns)', processadoEm: '2026-11-20T10:00:00.000Z' }, assinaturaInvalida: { em: '2026-11-20T11:00:00.000Z', total: 2 } },
    })
    render(<MetaWebhookCard />)
    const input = screen.getByLabelText(/Endereço do webhook/) as HTMLInputElement
    expect(input.value).toBe('https://crm.test/api/webhooks/meta')
    expect(input.readOnly).toBe(true)
    expect(screen.getByText(/Processado/)).toBeTruthy()
    expect(screen.getByText('1 mensagem(ns)')).toBeTruthy()
    expect(screen.getByText('Recusados por assinatura inválida (aproximado)')).toBeTruthy()
    expect(screen.getByText(/cerca de 2 · último em/)).toBeTruthy()
  })

  it('sem evento: "Nenhum evento recebido ainda"; sem permissão: não aparece', () => {
    mocks.query.mockReturnValue({ isLoading: false, isError: false, data: { url: 'https://crm.test/api/webhooks/meta', ultimoEvento: null, assinaturaInvalida: null } })
    const view = render(<MetaWebhookCard />)
    expect(screen.getByText('Nenhum evento recebido ainda')).toBeTruthy()
    view.unmount()
    mocks.perms = new Set()
    const { container } = render(<MetaWebhookCard />)
    expect(container.textContent).toBe('')
  })
})
