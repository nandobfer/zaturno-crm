/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ events: {} as Record<string, unknown>, create: vi.fn(), update: vi.fn(), denied: [] as string[] }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/marketing/hooks/useMarketing',()=>({useMarketingSettings:()=>({data:{versao:1}}),useSaveMarketingSettings:()=>({mutate:vi.fn()})}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key) }) }))
vi.mock('@/features/marketing/components/conversions/ConversionSimulationDialog', () => ({ ConversionSimulationDialog: () => <p>diálogo de simulação</p> }))
vi.mock('@/features/marketing/hooks/useMarketingEvents', () => ({
  useEventMappingRealtime: vi.fn(),
  useConversionEvents: () => ({ isLoading: false, isError: false, data: mocks.events }),
  useEventOptions: () => ({ isLoading: false, isError: false, data: { coluna: [{ id: 'col-a', nome: 'Qualificados', disponivel: true, motivo: null }], tipo_compromisso: [] } }),
  useEventVersions: () => ({ isLoading: false, isError: false, data: [] }),
  useCreateEvent: () => ({ isPending: false, mutateAsync: mocks.create }),
  useUpdateEvent: () => ({ isPending: false, mutateAsync: mocks.update }),
}))

import { MarketingConversionsTab } from '@/features/marketing/components/settings/MarketingConversionsTab'

const event = {
  id: 'e1', nome: 'Lead bom', descricao: '', acontecimento: 'entrada_coluna', referencia: 'removida', referenciaNome: null, ativo: true, situacao: 'atencao', problema: 'A coluna escolhida não existe mais.',
  resumo: 'Registrar quando o lead entrar na coluna.', versao: 2, atualizadoEm: '2026-12-20T12:00:00.000Z', atualizadoPorNome: 'Bia',
}
const sugestoes = [{ id: 'venda', nome: 'Venda', acontecimento: 'venda' }, { id: 'qualificado', nome: 'Lead qualificado', acontecimento: 'entrada_coluna' }]
const field = (name: RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.events = { eventos: [event], sugestoes, indisponivel: null }
})
afterEach(() => cleanup())

describe('Configurações › Marketing › Conversões', () => {
  it('usa a validação do sistema ao salvar os indicadores', () => {
    render(<MarketingConversionsTab />)
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Salvar indicadores' })
    expect(save.form?.noValidate).toBe(true)
  })

  it('só oferece a coluna ativa para qualificação',()=>{
    mocks.events.eventos=[event,{...event,id:'e2',nome:'Primeira visita',referenciaNome:'Visita',situacao:'ativo'}]
    render(<MarketingConversionsTab/>)
    expect(within(screen.getByRole('listbox',{name:/Qualificados/})).getAllByRole('option')).toHaveLength(1)
    expect(within(screen.getByRole('listbox',{name:/Demonstrações/})).queryAllByRole('option')).toHaveLength(0)
  })
  it('avisa quando há envio e mostra o evento com o mapeamento a corrigir', () => {
    render(<MarketingConversionsTab />)
    expect(screen.getByText('A avaliação é feita no CRM. Só há envio nos destinos que a empresa ativou.')).toBeTruthy()
    const card = within(screen.getByRole('article', { name: 'Lead bom' }))
    expect(card.getByText('Requer atenção')).toBeTruthy()
    expect(card.getByRole('button', { name: 'Corrigir mapeamento' })).toBeTruthy()
    expect(card.getByText(/Versão 2 .* por Bia/)).toBeTruthy()
  })

  it('a sugestão só preenche o formulário; nada é criado antes de salvar', async () => {
    render(<MarketingConversionsTab />)
    expect(screen.queryByRole('button', { name: 'Usar a sugestão Lead qualificado' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Usar a sugestão Venda' }))
    expect(field(/Nome do evento/).value).toBe('Venda')
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Criar evento' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ nome: 'Venda', descricao: '', acontecimento: 'venda', referencia: null, ativo: true }))
  })

  it('editar mostra o resumo antes de gravar, com a versão lida', async () => {
    mocks.events = { eventos: [{ ...event, referencia: 'col-a', referenciaNome: 'Qualificados', situacao: 'ativo', problema: null }], sugestoes: [], indisponivel: null }
    render(<MarketingConversionsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(field(/Nome do evento/), { target: { value: 'Lead ótimo' } })
    const review = screen.getByRole('button', { name: 'Revisar alterações' }) as HTMLButtonElement
    await waitFor(() => expect(review.disabled).toBe(false))
    fireEvent.click(review)
    await waitFor(() => expect(screen.getByText('Lead ótimo')).toBeTruthy())
    expect(mocks.update).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar alterações' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1', versao: 2, nome: 'Lead ótimo', referencia: 'col-a' })))
  })

  it('desativar pede confirmação', async () => {
    render(<MarketingConversionsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }))
    expect(mocks.update).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Desativar evento' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ id: 'e1', versao: 2, ativo: false }))
  })

  it('quem só consulta não cria, não edita e vê o vazio', () => {
    mocks.denied = ['marketing.configure']
    const view = render(<MarketingConversionsTab />)
    for (const name of ['Novo evento', 'Editar', 'Desativar', 'Corrigir mapeamento']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: 'Histórico' })).toBeTruthy()
    view.unmount()
    mocks.events = { eventos: [], sugestoes, indisponivel: 'O plano não inclui Marketing.' }
    render(<MarketingConversionsTab />)
    expect(screen.getByText('Nenhum evento configurado')).toBeTruthy()
    expect(screen.getByText('O plano não inclui Marketing.')).toBeTruthy()
  })
})
