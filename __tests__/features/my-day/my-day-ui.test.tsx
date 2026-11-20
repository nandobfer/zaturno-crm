/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { brasiliaDay } from '@/features/offers/constants'
import { shiftDay } from '@/features/agenda/utils/brasilia-time'
import type { AppointmentDto } from '@/features/agenda/types'
import type { TaskDto } from '@/features/tasks/types'
import type { WhoToServeResponse } from '@/features/my-day/types'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  permissions: new Set<string>(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/api', () => ({ api: { get: mocks.get, post: mocks.post, put: mocks.put }, apiErrorMessage: (_error: unknown, fallback: string) => fallback }))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: () => undefined }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyMembers: () => ({ data: [] }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.permissions.has(key), escoposRestritos: ['carteira'] }) }))
vi.mock('@/features/tasks/components/TaskFormDialog', () => ({ TaskFormDialog: () => null }))
vi.mock('@/features/tasks/components/TaskPostponeDialog', () => ({ TaskPostponeDialog: () => null }))
vi.mock('@/features/tasks/components/TaskCancelDialog', () => ({ TaskCancelDialog: () => null }))
vi.mock('@/features/tasks/components/TaskHistoryDialog', () => ({ TaskHistoryDialog: () => null }))
vi.mock('@/features/agenda/components/AppointmentFormDialog', () => ({ AppointmentFormDialog: () => null }))
vi.mock('@/features/agenda/components/AppointmentDetailsDialog', () => ({ AppointmentDetailsDialog: () => null }))

import { MyDayView } from '@/features/my-day/components/MyDayView'

const TODAY = brasiliaDay(new Date())

const appointment = (id: string, inicio: string, clientNome: string): AppointmentDto => ({
  id, tipo: 'reuniao', tipoNome: 'Reunião', cor: 'azul', clientId: `c-${id}`, clientNome, leadId: null, data: TODAY, inicio, fim: inicio.replace(/^(\d\d)/, (hour) => String(Number(hour) + 1).padStart(2, '0')),
  inicioEm: `${TODAY}T${inicio}:00.000-03:00`, fimEm: `${TODAY}T${inicio}:00.000-03:00`, observacoes: '', responsavelId: 'u1', responsavelNome: 'Ana', status: 'agendado', motivoCancelamento: null, historico: [], visita: null,
})

const task = (id: string, titulo: string, prazo: string, status: TaskDto['status']): TaskDto =>
  ({ id, titulo, clientId: 'c1', clientNome: 'Fazenda Boa Vista', leadId: null, prazo, status, responsavelId: 'u1', responsavelNome: 'Ana', motivoCancelamento: null, concluidaEm: null, criadaEm: '2026-10-01T00:00:00Z', historico: [] }) as TaskDto

let data: { appointments: AppointmentDto[]; tasks: TaskDto[]; whoToServe: WhoToServeResponse }

function respond(url: string) {
  if (url.endsWith('/appointments')) return { data: { success: true, data: { items: data.appointments, visao: 'minha', podeVerEquipe: false } } }
  if (url.endsWith('/tasks')) return { data: { success: true, data: { items: data.tasks, total: data.tasks.length, nextOffset: null, visao: 'minha', podeVerEquipe: false } } }
  if (url.endsWith('/my-day/who-to-serve')) return { data: { success: true, data: data.whoToServe } }
  if (url.endsWith('/my-day/preferences')) return { data: { success: true, data: { celular: '', receberResumo: true, empresa: { ativo: true, horario: '07:00', dias: [1, 2, 3, 4, 5] }, somenteLeitura: false } } }
  throw new Error(`URL inesperada: ${url}`)
}

function renderView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MyDayView />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.permissions = new Set(['my_day.view', 'agenda.own', 'clients.portfolio'])
  data = { appointments: [], tasks: [], whoToServe: { itens: [], total: 0 } }
  mocks.get.mockImplementation(async (url: string) => respond(url))
})
afterEach(() => cleanup())

describe('Meu dia (issue #90)', () => {
  it('mostra os compromissos de hoje em ordem de horário (critério 1)', async () => {
    data.appointments = [appointment('a2', '14:00', 'Sítio Toledo'), appointment('a1', '09:00', 'Fazenda Boa Vista')]
    renderView()
    const rows = await screen.findAllByTestId('my-day-appointment')
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining('Fazenda Boa Vista'), expect.stringContaining('Sítio Toledo')])
  })

  it('Concluir tira a tarefa atrasada de "Tarefas até hoje" (critério 2)', async () => {
    data.tasks = [task('t1', 'Ligar para o cliente', shiftDay(TODAY, -2), 'atrasada'), task('t2', 'Enviar cotação', TODAY, 'aberta')]
    mocks.post.mockResolvedValue({ data: { success: true, data: { ...data.tasks[0], status: 'concluida' } } })
    renderView()
    expect(await screen.findAllByTestId('my-day-task')).toHaveLength(2)
    data.tasks = [data.tasks[1]!]
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Concluir Ligar para o cliente' })))
    await vi.waitFor(() => expect(screen.getAllByTestId('my-day-task')).toHaveLength(1))
    expect(screen.queryByText('Ligar para o cliente')).toBeNull()
    expect(mocks.post).toHaveBeenCalledWith('/acme/tasks/t1/complete', {})
  })

  it('cliente Em risco aparece em "Quem atender hoje" com o motivo', async () => {
    data.whoToServe = {
      itens: [{ id: 'c9', razaoSocial: 'Agro Sul Ltda', nomeFantasia: null, cidade: 'Cascavel', uf: 'PR', filialNome: 'Matriz', importancia: { nivel: 'alta', faturamento12m: 1000 }, ultimaCompraEm: null, leadId: null, motivos: [{ tipo: 'em_risco' }] }],
      total: 1,
    }
    renderView()
    const row = await screen.findByTestId('who-to-serve-row')
    expect(within(row).getByText('Agro Sul Ltda')).toBeTruthy()
    expect(within(row).getByText('Em risco')).toBeTruthy()
  })

  it('bloco sem itens mostra "Nada para hoje." (critério 5)', async () => {
    renderView()
    await vi.waitFor(() => expect(screen.getAllByText('Nada para hoje.')).toHaveLength(3))
  })

  it('cada bloco só aparece com a permissão dele', async () => {
    mocks.permissions = new Set(['my_day.view', 'clients.portfolio'])
    renderView()
    await screen.findByText('Quem atender hoje')
    expect(screen.queryByText('Compromissos de hoje')).toBeNull()
    expect(screen.queryByText('Tarefas até hoje')).toBeNull()
    expect(mocks.get).not.toHaveBeenCalledWith('/acme/tasks', expect.anything())
  })
})

describe('Resumo matinal no Meu dia: celular só no "Meu perfil" (#298)', () => {
  it('o cartão mostra o celular sem campo de edição, com o atalho "Alterar no perfil"; só o "Receber" é editável', async () => {
    renderView()
    fireEvent.click(await screen.findByRole('button', { name: /Resumo matinal no WhatsApp/ }))
    const card = screen.getByText('Celular (WhatsApp)').closest('form')!
    expect(within(card).queryByRole('textbox')).toBeNull()
    expect(within(card).getByText('Cadastre o seu celular para receber o resumo matinal')).toBeTruthy()
    expect(within(card).getByRole('link', { name: 'Alterar no perfil' }).getAttribute('href')).toBe('/perfil')
    expect(within(card).getByLabelText('Receber o resumo matinal')).toBeTruthy()
  })
})
