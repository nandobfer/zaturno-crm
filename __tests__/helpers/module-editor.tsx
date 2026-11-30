import React from 'react'
import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EditorForm, IntegrationsProvider, type IntegrationClientAdapter, type IntegrationsHttpClient } from '@nandobfer/integracoes/react'
import { integrationsRegistry } from '@/features/integrations/registry/definitions'
import { getIntegrationDef, type IntegrationId } from '@/lib/integrations/catalog'

/**
 * Página de uma integração que vem de módulo da biblioteca (ZC-76: Planos, Landing Page, Guias) como o CRM monta: o
 * editor padrão da central com as peças do Zaturno, o rodapé único "Desfazer"/"Salvar" e a API do módulo respondida
 * por `routes` (`'GET /integrations/planos/settings'` → dados ou função). `geralAlterado` simula o Geral alterado. O
 * adaptador de cliente vem do teste (o mesmo de `registry/client.tsx`, sem carregar os demais módulos).
 */

export type ModuleApiRoutes = Record<string, unknown | ((body: unknown, config?: { params?: Record<string, unknown> }) => unknown)>

export function moduleApi(routes: ModuleApiRoutes) {
  const respond = (method: string) =>
    vi.fn(async (url: string, bodyOrConfig?: unknown, maybeConfig?: { params?: Record<string, unknown> }) => {
      const config = (method === 'get' || method === 'delete' ? bodyOrConfig : maybeConfig) as { params?: Record<string, unknown> } | undefined
      const body = method === 'get' || method === 'delete' ? undefined : bodyOrConfig
      const key = `${method.toUpperCase()} ${url}`
      if (!(key in routes)) throw Object.assign(new Error(`sem rota: ${key}`), { response: { status: 404, data: { success: false, error: 'Não encontrado' } } })
      const handler = routes[key]
      const data = typeof handler === 'function' ? await (handler as (body: unknown, config?: unknown) => unknown)(body, config) : handler
      return { data: { success: true, data } }
    })
  return { get: respond('get'), post: respond('post'), put: respond('put'), patch: respond('patch'), delete: respond('delete') }
}

function Page({ id, readOnly, geralAlterado, onGeralSave }: { id: IntegrationId; readOnly: boolean; geralAlterado: boolean; onGeralSave: () => Promise<boolean> }) {
  const [dirty, setDirty] = React.useState(geralAlterado)
  return (
    <EditorForm
      def={getIntegrationDef(id) as never}
      data={{ id, publicValues: {}, secrets: {}, health: { status: 'unknown', checking: false }, capabilities: { edit: !readOnly } } as never}
      draft={{ swaggerUrl: '', publicValues: {}, secrets: {} } as never}
      setDraft={vi.fn()}
      dirty={dirty}
      pending={false}
      readOnly={readOnly}
      capabilities={{ edit: !readOnly, explore: false, test: true, logs: true, run: false, reveal: false }}
      onSave={async () => {
        const ok = await onGeralSave()
        if (ok) setDirty(false)
        return ok
      }}
      onUndo={() => setDirty(false)}
    />
  )
}

export function renderModuleEditor(id: IntegrationId, client: IntegrationClientAdapter, api: ReturnType<typeof moduleApi>, options: { readOnly?: boolean; geralAlterado?: boolean; onGeralSave?: () => Promise<boolean> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <IntegrationsProvider registry={integrationsRegistry} clients={[client]} api={api as unknown as IntegrationsHttpClient} apiBasePath="/api">
        <Page id={id} readOnly={options.readOnly ?? false} geralAlterado={options.geralAlterado ?? false} onGeralSave={options.onGeralSave ?? (async () => true)} />
      </IntegrationsProvider>
    </QueryClientProvider>,
  )
}
