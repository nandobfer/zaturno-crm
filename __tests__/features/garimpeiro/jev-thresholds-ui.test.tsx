/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ run: { data: undefined as unknown, isLoading: false, isError: false, refetch: () => undefined } }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/garimpeiro/hooks/useGarimpeiroRuns', () => ({ useGarimpeiroRun: () => mocks.run }))

import { DEFAULT_GARIMPEIRO_FEATURE, garimpeiroFeatureSchema, type GarimpeiroFeatureSettings } from '@/features/ai/schemas'
import { GarimpeiroJevThresholds } from '@/features/ai/components/garimpeiro/GarimpeiroJevThresholds'
import { RunDetailDialog } from '@/features/garimpeiro/components/runs/RunDetailDialog'

afterEach(() => cleanup())

const holder: { form?: UseFormReturn<GarimpeiroFeatureSettings> } = {}
function Harness() {
  const form = useForm<GarimpeiroFeatureSettings>({ defaultValues: DEFAULT_GARIMPEIRO_FEATURE })
  React.useEffect(() => {
    holder.form = form
  }, [form])
  return <GarimpeiroJevThresholds form={form} readOnly={false} />
}

describe('limiares do JEV do Agente Garimpeiro (ZC-66)', () => {
  it('um slider por uso, vermelho à esquerda do "não", amarelo no meio e verde à direita do "sim"', () => {
    render(<Harness />)
    for (const key of ['criterios', 'motivos']) {
      const section = screen.getByTestId(`garimpeiro-jev-band-${key}`)
      const track = section.querySelector('[data-thumb="0"]')!.parentElement!
      const [before, between] = Array.from(track.children) as HTMLElement[]
      expect(before!.className).toContain('bg-danger-bold')
      expect(between!.className).toContain('bg-warning-bold')
      expect(track.className).toContain('bg-success-bold')
    }
  })

  it('arrastar pelo teclado grava o limiar só daquele uso', () => {
    render(<Harness />)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Motivos de desqualificação: "sim" a partir de (%)' }), { key: 'ArrowRight' })
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Motivos de desqualificação: "não" até (%)' }), { key: 'ArrowLeft' })
    expect(holder.form!.getValues('jevLimiares')).toEqual({ criterios: { nao: 30, sim: 70 }, motivos: { nao: 29, sim: 71 } })
    expect(screen.getByText(/"Não" até 29%, "sim" a partir de 71%/)).toBeTruthy()
  })

  it('o schema recusa "sim" abaixo do "não" e documento antigo sem limiares recebe o padrão', () => {
    const invalid = garimpeiroFeatureSchema.safeParse({ ...DEFAULT_GARIMPEIRO_FEATURE, jevLimiares: { criterios: { nao: 60, sim: 40 }, motivos: { nao: 30, sim: 70 } } })
    expect(invalid.success).toBe(false)
    expect(DEFAULT_GARIMPEIRO_FEATURE.jevLimiares).toEqual({ criterios: { nao: 30, sim: 70 }, motivos: { nao: 30, sim: 70 } })
  })
})

describe('detalhe da execução', () => {
  it('candidata descartada por motivo mostra o texto do motivo', () => {
    mocks.run.data = {
      id: 'r1',
      empresa: null,
      status: 'concluida',
      origem: 'agendada',
      resultado: 'sem_resultado',
      motivoRecusa: null,
      repeticoes: 0,
      resumo: null,
      queuedAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      durationMs: null,
      entregue: null,
      candidatas: [{ nome: 'Mind7Marketing', site: null, pontuacao: [], total: 0, minima: 50, entregue: false, descarte: { motivo: 'desqualificacao', motivoId: 'm1', motivoTexto: 'Agência parceira de CRM concorrente (ex.: Kommo)', detalhe: 'Selo parceiro oficial Kommo' } }],
      consumo: { tokensEntrada: 0, tokensSaida: 0, buscas: 0, paginas: 0, custoBuscaUsd: 0, jev: 0 },
      erro: null,
      passos: [],
    }
    render(<RunDetailDialog scope={{ tipo: 'global' } as never} runId="r1" onClose={vi.fn()} />)
    expect(screen.getByText(/Descartada: Caiu em motivo de desqualificação — "Agência parceira de CRM concorrente \(ex\.: Kommo\)" — Selo parceiro oficial Kommo/)).toBeTruthy()
  })
})
