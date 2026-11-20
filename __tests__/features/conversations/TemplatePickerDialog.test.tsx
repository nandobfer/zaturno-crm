/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), templates: [] as unknown[] }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: vi.fn() }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => false }) }))
// Os templates do WhatsApp estão em desenvolvimento (lista sempre vazia): a lista é injetada para testar o seletor.
vi.mock('@/features/conversations/hooks/useSendTemplate', () => ({
  useSendableTemplates: () => ({ data: { registrationId: '', templates: mocks.templates }, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}))

import { TemplatePickerDialog } from '@/features/conversations/components/templates/TemplatePickerDialog'

const templates = [
  { templateId: 't1', name: 'boas_vindas', language: 'pt_BR', category: 'MARKETING', header: null, body: 'Olá {{1}}, tudo bem?', bodyExamples: ['Ana'], footer: null, buttons: [], suportado: true, motivo: null },
  { templateId: 't2', name: 'nomeado', language: 'pt_BR', category: 'UTILITY', header: null, body: 'x', bodyExamples: [], footer: null, buttons: [], suportado: false, motivo: 'nomeadas' },
]

function renderDialog(onSubmit = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <TemplatePickerDialog open onOpenChange={vi.fn()} shortcuts={[{ label: 'Nome do contato', value: 'Maria Souza' }]} onSubmit={onSubmit} />
    </QueryClientProvider>,
  )
  return onSubmit
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.templates = templates
})
afterEach(() => cleanup())

describe('seletor de templates do atendimento', () => {
  it('lista os aprovados; formato não suportado fica desabilitado', async () => {
    renderDialog()
    expect(await screen.findByText('boas_vindas')).toBeTruthy()
    expect(screen.getByText('nomeado').closest('button')!.hasAttribute('disabled')).toBe(true)
  })

  it('preenche a variável (exemplo como padrão), mostra a prévia e envia', async () => {
    const onSubmit = renderDialog()
    fireEvent.click(await screen.findByText('boas_vindas'))
    const field = (await screen.findByLabelText('{{1}}')) as HTMLInputElement
    expect(field.value).toBe('Ana')
    fireEvent.change(field, { target: { value: 'João' } })
    await waitFor(() => expect(screen.getByTestId('template-send-preview').textContent).toContain('Olá João, tudo bem?'))
    fireEvent.click(screen.getByRole('button', { name: /Enviar template/ }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ template: { templateId: 't1' }, fields: { templateId: 't1', parametros: { '1': 'João' } }, headerFile: null })
  })

  it('variável vazia bloqueia o envio', async () => {
    const onSubmit = renderDialog()
    fireEvent.click(await screen.findByText('boas_vindas'))
    fireEvent.change(await screen.findByLabelText('{{1}}'), { target: { value: '' } })
    await waitFor(() => expect(screen.getByRole('button', { name: /Enviar template/ }).hasAttribute('disabled')).toBe(true))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sem templates: avisa que os templates do WhatsApp estão em desenvolvimento', async () => {
    mocks.templates = []
    renderDialog()
    expect(await screen.findByText('Templates do WhatsApp em desenvolvimento.')).toBeTruthy()
  })
})
