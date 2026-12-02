/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { stub } = vi.hoisted(() => ({
  stub: (name: string) =>
    function Stub() {
      return React.createElement('div', { 'data-testid': name })
    },
}))

// Cards da central (`@nandobfer/integracoes`): aqui só importa se o card "Documentação da API" aparece (o
// `hasApiDocs` é o real, da lib).
vi.mock('@nandobfer/integracoes/react', async (original) => ({
  ...(await original<typeof import('@nandobfer/integracoes/react')>()),
  ApiDocsCard: stub('api-docs-card'),
  PublicFieldsCard: stub('public-card'),
  SecretFieldsCard: stub('secret-card'),
  CronJobsCard: stub('cron-card'),
  DetailActions: stub('actions'),
}))
vi.mock('@/features/integrations/components/crm-api/SystemApiTokensCard', () => ({ SystemApiTokensCard: stub('system-tokens') }))
vi.mock('@/features/integrations/components/meta/MetaWebhookCard', () => ({ MetaWebhookCard: stub('meta-webhook') }))

import { DefaultIntegrationSections } from '@/features/integrations/components/detail/DefaultIntegrationSections'
import { getIntegrationDef, type IntegrationId } from '@/lib/integrations/catalog'

function renderSections(id: IntegrationId) {
  render(
    <DefaultIntegrationSections
      def={getIntegrationDef(id) as never}
      data={{ publicValues: {}, secrets: {} } as never}
      draft={{ swaggerUrl: '', publicValues: {}, secrets: {} } as never}
      setDraft={vi.fn()}
      dirty={false}
      readOnly={false}
      pending={false}
      capabilities={{ edit: true, explore: true, test: true, logs: true, run: false, reveal: true }}
      onSave={vi.fn(async () => true)}
      onUndo={vi.fn()}
      onExplore={vi.fn()}
    />,
  )
}

afterEach(cleanup)

describe('card "Documentação da API" no editor padrão (lib v0.21.0)', () => {
  it.each(['smtp', 'pusher'] as const)('%s não tem API para documentar: sem o card', (id) => {
    renderSections(id)
    expect(screen.queryByTestId('api-docs-card')).toBeNull()
    expect(screen.getByTestId('public-card')).toBeTruthy()
  })

  it('API do CRM (com API e chave de explorar) continua com o card', () => {
    renderSections('crm_api')
    expect(screen.getByTestId('api-docs-card')).toBeTruthy()
    expect(screen.getByTestId('system-tokens')).toBeTruthy()
  })
})
