/** @vitest-environment happy-dom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AlertDto, AlertSettingsDto } from '@/features/alerts/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), settings: vi.fn(), save: vi.fn(), items: [] as unknown[], setState: vi.fn(), close: vi.fn(), alerta: '', tipo: '', bulk: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/alerts/hooks/useAlerts', () => ({
  useAlertSettings: () => ({ data: mocks.settings(), isLoading: false, isError: false, error: null, refetch: vi.fn() }),
  useSaveAlertSettings: () => ({ mutate: mocks.save, isPending: false }),
  useAlertSummary: () => ({ data: { podeVerEquipe: true } }),
  useAlertList: () => ({ data: { pages: [{ itens: mocks.items, temMais: false, contagem: { abertos: mocks.items.length, resolvidos: 0, ignorados: 0 }, podeVerEquipe: true, responsaveis: [] }] }, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() }),
  useAlertDetail: () => ({ data: undefined }),
  useCloseAlert: () => ({ mutate: mocks.close, isPending: false }),
  useBulkIgnoreAlerts: () => ({ mutate: mocks.bulk, reset: vi.fn(), isPending: false, error: null }),
}))
vi.mock('@/features/alerts/hooks/useAlertsUrlState', () => ({
  useAlertsUrlState: () => ({ state: { aba: 'abertos', visao: 'equipe', tipo: mocks.tipo, responsavel: '', alerta: mocks.alerta }, setState: mocks.setState }),
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))

import { IgnoreAlertDialog } from '@/features/alerts/components/IgnoreAlertDialog'
import { AlertsPanelList } from '@/features/alerts/components/bell/AlertsPanelList'
import { AlertSettingsTab } from '@/features/alerts/components/settings/AlertSettingsTab'
import { AlertDetail } from '@/features/alerts/components/AlertDetail'
import { AlertList } from '@/features/alerts/components/AlertList'
import { AlertsView } from '@/features/alerts/components/AlertsView'
import { bulkIgnoreTarget, selectionTarget } from '@/features/alerts/utils/alert-display'

const alertDto = (id: string, faixa: AlertDto['faixa'], tipo: AlertDto['tipo'], titulo: string): AlertDto => ({
  id,
  tipo,
  tipoLabel: tipo === 'lead_parado' ? 'Lead parado na etapa' : 'Atividade vencida',
  status: 'aberto',
  faixa,
  titulo,
  porque: '',
  fechaQuando: '',
  responsavelId: null,
  responsavelNome: null,
  problemaDesde: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  abertoEm: new Date().toISOString(),
  fechadoEm: null,
  fechamento: null,
  ref: { tipo: 'task', acao: 'Abrir atividade', href: '/acme/tarefas' },
  historico: [],
})

const type = (tipo: string, extra: Record<string, unknown> = {}) => ({
  tipo,
  label: tipo,
  descricao: `Descrição ${tipo}`,
  grupo: 'vendas',
  unidade: 'dias',
  unidadeLabel: 'Prazo (dias)',
  min: 1,
  max: 180,
  ligado: true,
  prazo: 7,
  emDesenvolvimento: false,
  disponivel: true,
  aviso: null,
  semPrazoProprio: null,
  ...extra,
})

const SETTINGS = {
  tipos: [
    type('atividade_vencida', { min: 0, max: 30, prazo: 0 }),
    type('lead_sem_responsavel', { unidade: 'horas', unidadeLabel: 'Prazo (horas)', max: 168, prazo: 2 }),
    type('proposta_sem_resposta', { unidade: 'dias_uteis', unidadeLabel: 'Prazo (dias úteis)', max: 30, prazo: 2 }),
    type('lead_parado'),
    type('sem_proxima_acao', { max: 60, prazo: 1 }),
    type('visita_atrasada', { grupo: 'campo', min: 0, disponivel: false, aviso: 'Ligue as Visitas em Configurações › Carteira para usar este alerta.' }),
    type('titulo_vencido', { grupo: 'carteira', ligado: false, emDesenvolvimento: true, disponivel: false, aviso: 'Depende da consulta dos títulos dos clientes.' }),
  ],
  atualizadoEm: null,
} as AlertSettingsDto

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.settings.mockReturnValue(SETTINGS)
  mocks.tipo = ''
  mocks.alerta = ''
})
afterEach(() => cleanup())

describe('central de alertas na tela (#166)', () => {
  it('painel do sino: faixas na ordem Agir agora → Atenção, só as que têm alertas, linha só com tipo e tempo; vazio com "Tudo em dia"', () => {
    const { container } = render(
      <AlertsPanelList
        alerts={[alertDto('2', 'atencao', 'lead_parado', 'Cliente B'), alertDto('1', 'agir_agora', 'atividade_vencida', 'Cliente A')]}
        canAct
        onOpen={vi.fn()}
        onResolve={vi.fn()}
        onIgnore={vi.fn()}
      />,
    )
    expect([...container.querySelectorAll('h3')].map((node) => node.querySelector('span span')?.textContent)).toEqual(['Agir agora', 'Atenção'])
    expect(screen.getByText('Atividade vencida · há 2 dias')).toBeTruthy()
    cleanup()
    render(<AlertsPanelList alerts={[]} canAct onOpen={vi.fn()} onResolve={vi.fn()} onIgnore={vi.fn()} />)
    expect(screen.getByText('Nenhum alerta aberto. Tudo em dia.')).toBeTruthy()
  })

  it('tela: a lista seleciona ao clicar; o detalhe mostra o porquê, as ações e o histórico do mais recente para o mais antigo', () => {
    const select = vi.fn()
    render(<AlertList alerts={[alertDto('1', 'agir_agora', 'atividade_vencida', 'Cliente A'), alertDto('2', 'atencao', 'lead_parado', 'Cliente B')]} selectedId="1" onSelect={select} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Cliente A/ }).getAttribute('aria-current')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Cliente B/ }))
    expect(select).toHaveBeenCalledWith('2')
    cleanup()

    const resolve = vi.fn()
    const base = alertDto('1', 'agir_agora', 'atividade_vencida', 'Ligar para o cliente')
    const historico = [
      { tipo: 'criado' as const, em: '2026-11-02T13:00:00.000Z', porNome: 'Rotina de alertas', motivoLabel: null, detalhe: null },
      { tipo: 'reaberto' as const, em: '2026-11-05T13:00:00.000Z', porNome: 'Rotina de alertas', motivoLabel: null, detalhe: null },
    ]
    render(<AlertDetail alert={{ ...base, porque: 'A tarefa venceu em 01/11.', fechaQuando: 'A tarefa for concluída.', historico }} canAct busy={false} onResolve={resolve} onIgnore={vi.fn()} />)
    expect(screen.getByText('A tarefa venceu em 01/11.')).toBeTruthy()
    expect(screen.getByText('A tarefa for concluída.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvido' }))
    expect(resolve).toHaveBeenCalled()
    const events = [...screen.getByRole('list', { name: 'Histórico do alerta' }).querySelectorAll('li')].map((item) => item.querySelector('p')?.textContent)
    expect(events).toEqual(['Alerta reaberto', 'Alerta criado'])
    cleanup()

    const ignored = { ...base, status: 'ignorado' as const, fechamento: { porNome: 'Usuário Teste', em: '2026-11-06T13:00:00.000Z', motivo: 'outro' as const, motivoLabel: 'Outro', detalhe: 'Cliente viajando' } }
    render(<AlertDetail alert={ignored} canAct busy={false} onResolve={vi.fn()} onIgnore={vi.fn()} />)
    expect(screen.getByText('Ignorado por')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Marcar como resolvido' })).toBeNull()
  })

  it('regressão: resolver o alerta selecionado passa a seleção ao vizinho de baixo (não pula para o primeiro)', () => {
    mocks.items = [alertDto('1', 'agir_agora', 'atividade_vencida', 'Cliente A'), alertDto('2', 'agir_agora', 'atividade_vencida', 'Cliente B'), alertDto('3', 'atencao', 'lead_parado', 'Cliente C')]
    mocks.alerta = '2'
    render(<AlertsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvido' }))
    expect(mocks.setState).toHaveBeenCalledWith({ alerta: '3' })
    expect(mocks.close).toHaveBeenCalledWith({ id: '2', acao: 'resolve' })
  })

  it('Ignorar alerta: sem motivo "Escolha o motivo"; "Outro" sem detalhe "Conte o motivo"; com motivo confirma', async () => {
    const confirm = vi.fn()
    render(<IgnoreAlertDialog alert={{ id: 'a1', titulo: 'Ligar para o cliente' }} onOpenChange={vi.fn()} onConfirm={confirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar alerta' }))
    expect(await screen.findByText('Escolha o motivo')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar alerta' }))
    expect(await screen.findByText('Conte o motivo')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Detalhe'), { target: { value: 'Cliente viajando' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar alerta' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('a1', { motivo: 'outro', detalhe: 'Cliente viajando' }))
  })

  it('Configurações › Alertas: limites com "Máximo de N", tipos travados e somente leitura sem a permissão de alterar', async () => {
    render(<AlertSettingsTab />)
    expect(screen.getByText('Depende da consulta dos títulos dos clientes.')).toBeTruthy()
    expect(screen.getByText('Ligue as Visitas em Configurações › Carteira para usar este alerta.')).toBeTruthy()
    const proposta = screen.getByTestId('alert-setting-proposta_sem_resposta').querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(proposta, { target: { value: '31' } })
    expect(await screen.findByText('Máximo de 30')).toBeTruthy()
    fireEvent.change(proposta, { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alertas' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save.mock.calls[0]![0].tipos.proposta_sem_resposta).toEqual({ ligado: true, prazo: 3 })
    cleanup()
    mocks.can.mockImplementation((key: string) => key !== 'settings.alerts.edit')
    render(<AlertSettingsTab />)
    expect(screen.queryByRole('button', { name: 'Salvar alertas' })).toBeNull()
    const readOnly = screen.getByTestId('alert-setting-lead_parado').querySelector('input[type="number"]') as HTMLInputElement
    expect(readOnly.readOnly).toBe(true)
  })
})

describe('Ignorar os N filtrados (#287)', () => {
  const threeOverdue = () => [alertDto('1', 'agir_agora', 'atividade_vencida', 'Cliente A'), alertDto('2', 'agir_agora', 'atividade_vencida', 'Cliente B'), alertDto('3', 'agir_agora', 'atividade_vencida', 'Cliente C')]

  it('a faixa só aparece em Abertos, com um Tipo, com a permissão e com alertas; diz de quem são', () => {
    const base = { aba: 'abertos' as const, visao: 'equipe' as const, tipo: 'lead_parado' as const, responsavel: '', canBulk: true, abertos: 442, responsaveis: [{ id: 'u1', nome: 'Isabela Araujo' }] }
    expect(bulkIgnoreTarget(base)).toEqual({ tipo: 'lead_parado', quantidade: 442, quem: 'Toda a equipe' })
    expect(bulkIgnoreTarget({ ...base, responsavel: 'u1' })?.quem).toBe('Isabela Araujo')
    expect(bulkIgnoreTarget({ ...base, responsavel: 'sem' })?.quem).toBe('Sem responsável')
    expect(bulkIgnoreTarget({ ...base, visao: 'meus' })?.quem).toBe('Seus alertas')
    expect(bulkIgnoreTarget({ ...base, tipo: '' })).toBeNull()
    expect(bulkIgnoreTarget({ ...base, aba: 'ignorados' })).toBeNull()
    expect(bulkIgnoreTarget({ ...base, canBulk: false })).toBeNull()
    expect(bulkIgnoreTarget({ ...base, abertos: 0 })).toBeNull()
  })

  it('com o Tipo filtrado: "Ignorar os 3" abre o resumo; exige o motivo e envia os filtros, nunca a lista', async () => {
    mocks.items = threeOverdue()
    mocks.tipo = 'atividade_vencida'
    render(<AlertsView />)
    expect(screen.getByTestId('alert-bulk-bar').textContent).toContain('3 alertas de Atividade vencida · Toda a equipe')
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar os 3' }))
    const summary = await screen.findByTestId('bulk-ignore-summary')
    expect(summary.textContent).toContain('Você vai ignorar 3 alertas · Toda a equipe')
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar 3 alertas' }))
    expect(await screen.findByText('Escolha o motivo')).toBeTruthy()
    expect(mocks.bulk).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Já tratei fora do CRM' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar 3 alertas' }))
    await waitFor(() => expect(mocks.bulk).toHaveBeenCalledWith({ visao: 'equipe', tipo: 'atividade_vencida', motivo: 'ja_tratei', detalhe: '' }, expect.anything()))
  })

  it('sem a permissão de lote, nem faixa nem caixas; sem Tipo, a faixa só oferece marcar (sem "Ignorar os N")', () => {
    mocks.items = threeOverdue()
    mocks.tipo = 'atividade_vencida'
    mocks.can.mockImplementation((key: string) => key !== 'alerts.bulk_ignore')
    render(<AlertsView />)
    expect(screen.queryByTestId('alert-bulk-bar')).toBeNull()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    cleanup()
    mocks.can.mockReturnValue(true)
    mocks.tipo = ''
    render(<AlertsView />)
    expect(screen.getByTestId('alert-bulk-bar').textContent).toContain('Selecione para ignorar em lote')
    expect(screen.queryByRole('button', { name: /Ignorar os/ })).toBeNull()
  })

  it('selecionados: marca na lista sem exigir Tipo, "Ignorar N selecionados" (rodapé) mostra o resumo e envia só os ids marcados', async () => {
    mocks.items = threeOverdue()
    render(<AlertsView />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar: Cliente A' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Selecionar: Cliente C' }))
    expect(screen.getByTestId('alert-bulk-bar').textContent).toContain('2 selecionados')
    expect(screen.getByRole('checkbox', { name: 'Selecionar todos os carregados' }).getAttribute('data-state')).toBe('indeterminate')
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar 2 selecionados' }))
    const summary = await screen.findByTestId('bulk-ignore-summary')
    expect(summary.textContent).toContain('Atividade vencida')
    expect(summary.textContent).toContain('Você vai ignorar 2 alertas · Selecionados na lista')
    fireEvent.click(screen.getByRole('radio', { name: 'Já tratei fora do CRM' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ignorar 2 alertas' }))
    await waitFor(() => expect(mocks.bulk).toHaveBeenCalledWith({ visao: 'equipe', ids: ['1', '3'], motivo: 'ja_tratei', detalhe: '' }, expect.anything()))
  })

  it('"Selecionar todos os carregados" marca e desmarca; "Limpar" zera; tipos misturados viram "Tipos variados"', () => {
    mocks.items = threeOverdue()
    render(<AlertsView />)
    const all = screen.getByRole('checkbox', { name: 'Selecionar todos os carregados' })
    fireEvent.click(all)
    expect(screen.getByTestId('alert-bulk-bar').textContent).toContain('3 selecionados')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }))
    expect(screen.queryByTestId('alert-selection-footer')).toBeNull()
    expect(selectionTarget([alertDto('1', 'agir_agora', 'atividade_vencida', 'A'), alertDto('2', 'atencao', 'lead_parado', 'B')])).toEqual({ quantidade: 2, quem: 'Selecionados na lista' })
    expect(selectionTarget([])).toBeNull()
  })
})
