/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AppointmentDto, AppointmentListResponse, AppointmentTypeDto } from '@/features/agenda/types'
import type { TaskDto, TaskListResponse } from '@/features/tasks/types'

const mocks = vi.hoisted(() => ({ post: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn() }))
vi.mock('@/lib/api', () => ({ api: { post: mocks.post }, apiErrorMessage: (_error: unknown, fallback: string) => fallback }))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/components/ui/select', () => ({
  Select: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children, disabled, ...rest }: { children?: React.ReactNode; disabled?: boolean; 'data-testid'?: string }) => (
    <div role="option" aria-selected={false} aria-disabled={disabled} data-testid={rest['data-testid']}>
      {children}
    </div>
  ),
}))
vi.mock('framer-motion', () => framerMotionMock())

import { RESCHEDULE_FAILED_MESSAGE, useRescheduleAppointment } from '@/features/agenda/hooks/useAppointmentMutations'
import { useCompleteTask, useReopenTask } from '@/features/tasks/hooks/useTaskMutations'
import { AppointmentTypeSelect } from '@/features/agenda/components/AppointmentTypeSelect'
import { HistoryList } from '@/features/agenda/components/HistoryList'
import { taskHistoryRows } from '@/features/tasks/utils/history'
import { FIXED_APPOINTMENT_TYPE_DEFS, FIXED_APPOINTMENT_TYPES } from '@/features/agenda/constants'

/** Espelho de `fixedTypeDtos` do serviço: Visita só fica ativa com Visitas ligado (issue #51). */
const fixedTypeDtos = (visitasAtivo = true): AppointmentTypeDto[] =>
  FIXED_APPOINTMENT_TYPES.map((id) => ({ id, nome: FIXED_APPOINTMENT_TYPE_DEFS[id].nome, cor: FIXED_APPOINTMENT_TYPE_DEFS[id].cor, ativo: id === 'visita' ? visitasAtivo : true, fixo: true, emDesenvolvimento: FIXED_APPOINTMENT_TYPE_DEFS[id].emDesenvolvimento, dependencia: null }))

const wrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

const appointment = (): AppointmentDto => ({
  id: 'a1', tipo: 'reuniao', tipoNome: 'Reunião', cor: 'azul', clientId: 'c1', clientNome: 'Fazenda', leadId: null, data: '2026-10-23', inicio: '14:00', fim: '15:00',
  inicioEm: '2026-10-23T17:00:00.000Z', fimEm: '2026-10-23T18:00:00.000Z', observacoes: '', responsavelId: 'u1', responsavelNome: 'Ana', status: 'agendado', motivoCancelamento: null, historico: [], visita: null,
})

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

describe('Agenda: arrastar para outro horário', () => {
  const key = ['appointments', 'acme', 'list', { visao: 'minha' }]

  it('se a gravação falha, o compromisso volta ao lugar com o aviso (critério 2)', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData<AppointmentListResponse>(key, { items: [appointment()], visao: 'minha', podeVerEquipe: false })
    let reject: (error: Error) => void = () => {}
    mocks.post.mockReturnValue(new Promise((_resolve, fail) => (reject = fail)))
    const { result } = renderHook(() => useRescheduleAppointment(), { wrapper: wrapper(queryClient) })
    act(() => result.current.mutate({ item: appointment(), data: { data: '2026-10-24', inicio: '09:00', fim: '10:00' } }))
    await vi.waitFor(() => expect(queryClient.getQueryData<AppointmentListResponse>(key)!.items[0]).toMatchObject({ data: '2026-10-24', inicio: '09:00' }))
    await act(async () => reject(new Error('falhou')))
    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(RESCHEDULE_FAILED_MESSAGE))
    expect(RESCHEDULE_FAILED_MESSAGE).toBe('Não foi possível reagendar. Tente de novo.')
    expect(queryClient.getQueryData<AppointmentListResponse>(key)!.items[0]).toMatchObject({ data: '2026-10-23', inicio: '14:00', fim: '15:00' })
  })

  it('ajustar só o fim pela borda: a nova duração entra na hora e volta à anterior se não gravar', async () => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData<AppointmentListResponse>(key, { items: [appointment()], visao: 'minha', podeVerEquipe: false })
    let reject: (error: Error) => void = () => {}
    mocks.post.mockReturnValue(new Promise((_resolve, fail) => (reject = fail)))
    const { result } = renderHook(() => useRescheduleAppointment(), { wrapper: wrapper(queryClient) })
    act(() => result.current.mutate({ item: appointment(), data: { data: '2026-10-23', inicio: '14:00', fim: '16:15' } }))
    await vi.waitFor(() => expect(queryClient.getQueryData<AppointmentListResponse>(key)!.items[0]).toMatchObject({ inicio: '14:00', fim: '16:15', fimEm: '2026-10-23T19:15:00.000Z' }))
    await vi.waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/appointments/a1/reschedule', { data: '2026-10-23', inicio: '14:00', fim: '16:15' }))
    await act(async () => reject(new Error('falhou')))
    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(RESCHEDULE_FAILED_MESSAGE))
    expect(queryClient.getQueryData<AppointmentListResponse>(key)!.items[0]).toMatchObject({ inicio: '14:00', fim: '15:00' })
  })
})

describe('Tarefas: concluir com resposta otimista', () => {
  it('a tarefa fica concluída na hora e volta se o servidor recusar', async () => {
    const key = ['tasks', 'acme', 'list', {}]
    const task = { id: 't1', titulo: 'Ligar', status: 'aberta' } as TaskDto
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData<InfiniteData<TaskListResponse>>(key, { pageParams: [0], pages: [{ items: [task], total: 1, nextOffset: null, visao: 'minha', podeVerEquipe: false }] })
    mocks.post.mockRejectedValue(new Error('409'))
    const { result } = renderHook(() => useCompleteTask(), { wrapper: wrapper(queryClient) })
    await act(async () => {
      await result.current.mutateAsync(task).catch(() => null)
    })
    expect(queryClient.getQueryData<InfiniteData<TaskListResponse>>(key)!.pages[0]!.items[0]!.status).toBe('aberta')
    expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível concluir a tarefa.')
  })
})

describe('Tarefas: concluir e reabrir em Todas (ZC-40)', () => {
  const key = ['tasks', 'acme', 'list', { situacao: 'todas' }]
  const grupos = { atrasada: 0, aberta: 1, concluida: 3, cancelada: 0 }
  const seed = (task: TaskDto) => {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    queryClient.setQueryData<InfiniteData<TaskListResponse>>(key, { pageParams: [0], pages: [{ items: [task], total: 4, grupos, nextOffset: null, visao: 'minha', podeVerEquipe: false }] })
    return queryClient
  }
  const page = (queryClient: QueryClient) => queryClient.getQueryData<InfiniteData<TaskListResponse>>(key)!.pages[0]!

  it('concluir mantém a linha na lista e move o contador para Concluídas na hora', async () => {
    const queryClient = seed({ id: 't1', titulo: 'Ligar', status: 'aberta', prazo: '2099-01-10' } as TaskDto)
    let resolve: (value: unknown) => void = () => {}
    mocks.post.mockReturnValue(new Promise((done) => (resolve = done)))
    const { result } = renderHook(() => useCompleteTask(), { wrapper: wrapper(queryClient) })
    act(() => result.current.mutate(page(queryClient).items[0]!))
    await vi.waitFor(() => expect(page(queryClient).items[0]!.status).toBe('concluida'))
    expect(page(queryClient).items).toHaveLength(1)
    expect(page(queryClient).grupos).toEqual({ atrasada: 0, aberta: 0, concluida: 4, cancelada: 0 })
    await act(async () => resolve({ data: { success: true, data: { id: 't1', status: 'concluida' } } }))
  })

  it('reabrir volta pendente com o prazo (atrasada se venceu) e reverte com aviso se o servidor recusar', async () => {
    const queryClient = seed({ id: 't1', titulo: 'Ligar', status: 'concluida', prazo: '2020-01-10', concluidaEm: '2026-10-20T12:00:00.000Z' } as TaskDto)
    let reject: (error: Error) => void = () => {}
    mocks.post.mockReturnValue(new Promise((_resolve, fail) => (reject = fail)))
    const { result } = renderHook(() => useReopenTask(), { wrapper: wrapper(queryClient) })
    act(() => result.current.mutate(page(queryClient).items[0]!))
    await vi.waitFor(() => expect(page(queryClient).items[0]).toMatchObject({ status: 'atrasada', prazo: '2020-01-10', concluidaEm: null }))
    expect(mocks.post).toHaveBeenCalledWith('/acme/tasks/t1/reopen', {})
    await act(async () => reject(new Error('409')))
    await vi.waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Não foi possível reabrir a tarefa.'))
    expect(page(queryClient).items[0]!.status).toBe('concluida')
    expect(page(queryClient).grupos).toEqual(grupos)
  })
})

describe('componentes', () => {
  it('Visita só aparece com Visitas ligado; tipo desativado some (exceto o já gravado)', () => {
    const types: AppointmentTypeDto[] = [...fixedTypeDtos(false), { id: 'x1', nome: 'Antigo', cor: 'cinza', ativo: false, fixo: false, emDesenvolvimento: false, dependencia: null }]
    render(<AppointmentTypeSelect id="t" types={types} value="" onChange={() => {}} />)
    expect(screen.queryByTestId('tipo-visita')).toBeNull()
    cleanup()
    render(<AppointmentTypeSelect id="t" types={[...fixedTypeDtos(true), types[3]!]} value="" onChange={() => {}} />)
    expect(screen.getByTestId('tipo-visita').getAttribute('aria-disabled')).not.toBe('true')
    expect(screen.getByTestId('tipo-reuniao').getAttribute('aria-disabled')).not.toBe('true')
    expect(screen.queryByTestId('tipo-x1')).toBeNull()
    cleanup()
    render(<AppointmentTypeSelect id="t" types={types} value="x1" currentType="x1" onChange={() => {}} />)
    expect(screen.getByTestId('tipo-x1')).toBeTruthy()
  })

  it('histórico da tarefa mostra o repasse de quem para quem', () => {
    const rows = taskHistoryRows([
      { tipo: 'criada', em: '2026-10-21T12:00:00.000Z', porNome: 'Gerente', deNome: null, paraNome: null, prazoAnterior: null, prazoNovo: null, motivo: null },
      { tipo: 'repassada', em: '2026-10-21T12:00:01.000Z', porNome: 'Gerente', deNome: 'Gerente', paraNome: 'Ana', prazoAnterior: null, prazoNovo: null, motivo: null },
    ])
    render(<HistoryList rows={rows} />)
    expect(screen.getByText('Repassada de Gerente para Ana')).toBeTruthy()
    expect(screen.getByText('Tarefa criada')).toBeTruthy()
  })

  it('histórico da tarefa mostra a reabertura (ZC-40)', () => {
    const rows = taskHistoryRows([{ tipo: 'reaberta', em: '2026-10-21T12:00:00.000Z', porNome: 'Ana', deNome: null, paraNome: null, prazoAnterior: null, prazoNovo: null, motivo: null }])
    render(<HistoryList rows={rows} />)
    expect(screen.getByText('Tarefa reaberta')).toBeTruthy()
  })
})
