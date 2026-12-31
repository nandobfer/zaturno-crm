/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ConversionLeadsSection } from '@/features/marketing/components/meta-conversion-leads/ConversionLeadsSection'
const mocks = vi.hoisted(() => ({ config: true, manage: true, view: true, failed: false, mutate: vi.fn(), data: [] as unknown[] }))
vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.view }) }))
const id = 'a'.repeat(24)
vi.mock('@/features/marketing/hooks/useMetaConversionLeads', () => ({
  useStageConnections: () => ({ data: { podeConfigurar: mocks.config, podeGerir: mocks.manage, conexoes: mocks.data }, isError: mocks.failed }),
  useStageOptions: () => ({ data: { formularios: [{ id, nome: 'Página · Contato' }], eventos: [{ id, nome: 'Novo contato', acontecimento: 'criacao_lead' }] } }),
  useStageMutation: () => ({ mutate: mocks.mutate, mutateAsync: mocks.mutate }),
  useStageDiagnostics: () => ({ data: null }),
}))
const doc = {
  id,
  nome: 'Loja',
  datasetId: '12345',
  formularios: [id],
  etapas: [{ eventoId: id, nome: 'Lead' }],
  modo: 'simulacao',
  verificada: true,
  revisao: 2,
  historico: [],
  pendencias: [],
}
beforeEach(() => {
  mocks.data = [doc]
  mocks.config = mocks.manage = mocks.view = true
  mocks.failed = false
  vi.clearAllMocks()
})
afterEach(cleanup)
describe('Devolução de estágios', () => {
  it('separa gestão de configuração e pede confirmação antes de ativar', async () => {
    mocks.config = mocks.view = false
    render(<ConversionLeadsSection />)
    expect(screen.queryByText('Editar')).toBeNull()
    expect(screen.queryByText('Diagnóstico')).toBeNull()
    fireEvent.click(screen.getByText('Ativar transmissão'))
    expect(mocks.mutate).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByText('Confirmar'))
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledWith({ id, action: 'activate', body: { revisao: 2 } }))
  })
  it('bloqueia a ativação e mostra o destino antes do teste', async () => {
    mocks.data = [{ ...doc, pendencias: ['Teste pendente'] }]
    render(<ConversionLeadsSection />)
    expect(screen.getByText('Ativar transmissão').closest('button')?.disabled).toBe(true)
    fireEvent.click(screen.getByText('Teste externo'))
    expect(await screen.findByText(/Destino: 12345 · Estágio: Lead/)).toBeTruthy()
    expect(mocks.mutate).not.toHaveBeenCalled()
  })
  it('preserva rascunho e revisão na falha de releitura', async () => {
    const v = render(<ConversionLeadsSection />)
    fireEvent.click(screen.getByText('Editar'))
    const input = await screen.findByDisplayValue('Loja')
    fireEvent.change(input, { target: { value: 'Nova loja' } })
    mocks.failed = true
    mocks.data = [{ ...doc, revisao: 3 }]
    v.rerender(<ConversionLeadsSection />)
    expect(screen.getByDisplayValue('Nova loja')).toBeTruthy()
    expect(screen.getByLabelText('Página · Contato')).toHaveProperty('checked', true)
    fireEvent.submit(input.closest('form')!)
    await waitFor(() =>
      expect(mocks.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'edit', body: expect.objectContaining({ revisao: 2, nome: 'Nova loja', formularios: [id] }) }),
        expect.anything(),
      ),
    )
  })
})
