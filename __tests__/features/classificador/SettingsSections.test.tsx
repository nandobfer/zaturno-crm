/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ClassificadorSettingsDto } from '@/features/classificador/types'

const mocks = vi.hoisted(() => ({ toggle: vi.fn(), push: vi.fn(), can: vi.fn(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/classificador/components/settings/ClassificationPreview', () => ({ ClassificationPreview: () => null }))
vi.mock('@/features/classificador/hooks/useClassificador', () => ({
  useSaveClassificador: () => ({ mutateAsync: vi.fn(async () => null), isPending: false }),
  useSuggestWeights: () => ({ mutate: vi.fn(), isPending: false }),
  useToggleClassificador: () => ({ mutate: mocks.toggle, isPending: false }),
}))

import { ClassesSection } from '@/features/classificador/components/settings/ClassesSection'
import { SignalsSection } from '@/features/classificador/components/settings/SignalsSection'
import { ClassificadorToggleCard, CLASSIFICADOR_COMPANY_GLOBAL_OFF } from '@/features/classificador/components/settings/ClassificadorToggleCard'

const settings = (patch: Partial<ClassificadorSettingsDto> = {}): ClassificadorSettingsDto => ({
  ativo: false,
  global: true,
  config: {
    janelaMeses: 12,
    pesos: { recencia: 30, frequencia: 30, valor: 30, variedade: 10, resposta: 0 },
    variedadeBase: 'familias',
    classes: [
      { id: 'o', nome: 'Ouro', cor: 'amarelo', notaMin: 70 },
      { id: 'p', nome: 'Prata', cor: 'cinza', notaMin: 40 },
      { id: 'b', nome: 'Bronze', cor: 'laranja', notaMin: 0 },
    ],
    recompra: { periodoMeses: 12, tolerancia: 20, minimoCompras: 2 },
  },
  faltando: [],
  execucao: { rodando: false, concluidaEm: null, falha: null },
  classificadoEm: null,
  sugestaoIa: null,
  ia: { pesos: { available: true, reason: null }, afins: { available: true, reason: null } },
  updatedAt: null,
  ...patch,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})

describe('aba Classes (regressão do React #185)', () => {
  it('abre sem entrar em loop e mantém o que foi digitado entre renderizações', () => {
    const data = settings()
    const { rerender } = render(<ClassesSection settings={data} onDirtyChange={vi.fn()} />)
    const names = screen.getAllByLabelText('Nome da classe') as HTMLInputElement[]
    expect(names.map((input) => input.value)).toEqual(['Ouro', 'Prata', 'Bronze'])
    fireEvent.change(names[0]!, { target: { value: 'Diamante' } })
    // Pai re-renderiza com os mesmos dados (nova refer\u00eancia de objeto): o digitado continua.
    rerender(<ClassesSection settings={{ ...data, config: { ...data.config } }} onDirtyChange={vi.fn()} />)
    expect((screen.getAllByLabelText('Nome da classe')[0] as HTMLInputElement).value).toBe('Diamante')
  })

  it('adicionar classe acrescenta uma linha', () => {
    render(<ClassesSection settings={settings()} onDirtyChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Adicionar classe/ }))
    expect(screen.getAllByLabelText('Nome da classe')).toHaveLength(4)
  })
})

describe('aba Sinais e pesos', () => {
  it('"Sugerir pesos e cortes" fica na linha do título e o peso digitado não se perde', () => {
    const data = settings()
    const { rerender, container } = render(<SignalsSection settings={data} onDirtyChange={vi.fn()} />)
    const action = container.querySelector('[data-section-action]')
    expect(action?.textContent).toContain('Sugerir pesos e cortes')
    const recencia = screen.getByLabelText(/Recência/) as HTMLInputElement
    fireEvent.change(recencia, { target: { value: '40' } })
    rerender(<SignalsSection settings={{ ...data, config: { ...data.config } }} onDirtyChange={vi.fn()} />)
    expect((screen.getByLabelText(/Recência/) as HTMLInputElement).value).toBe('40')
  })
})



describe('interruptor da empresa com o global desligado', () => {
  it('não liga e avisa, com o link para a Inteligência artificial', () => {
    render(<ClassificadorToggleCard data={settings({ global: false })} onGoTo={vi.fn()} />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(CLASSIFICADOR_COMPANY_GLOBAL_OFF)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ir para Inteligência artificial' }))
    expect(mocks.push).toHaveBeenCalledWith('/administracao/integracoes/ai/agente-classificador/classificador-explanation')
  })

  it('sem integrations.ai.view, o aviso vem sem link; ligado na empresa, ainda dá para desligar', () => {
    mocks.can.mockReturnValue(false)
    render(<ClassificadorToggleCard data={settings({ global: false, ativo: true })} onGoTo={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Ir para Inteligência artificial' })).toBeNull()
    const toggle = screen.getByRole('switch') as HTMLButtonElement
    expect(toggle.disabled).toBe(false)
    fireEvent.click(toggle)
    expect(mocks.toggle).toHaveBeenCalledWith({ ativo: false }, expect.anything())
  })
})
