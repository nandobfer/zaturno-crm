/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { useForm } from 'react-hook-form'

/** ZC-47 (R2): o escopo "Escolher números" do alerta de custo lista só os números da Meta (instância não tem custo). */

const mocks = vi.hoisted(() => ({ options: vi.fn() }))

vi.mock('@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions', () => ({ useWhatsAppNumberOptions: (options: unknown) => (mocks.options(options), { data: [] }) }))

import { WhatsAppCostAlertFields } from '@/features/alerts/components/settings/WhatsAppCostAlertFields'
import type { AlertSettingsInput } from '@/features/alerts/schemas'

function Harness() {
  const form = useForm<AlertSettingsInput>({ defaultValues: {} as AlertSettingsInput })
  return <WhatsAppCostAlertFields control={form.control} register={form.register} errors={form.formState.errors} editable />
}

afterEach(() => cleanup())

describe('alerta de custo do WhatsApp — números', () => {
  it('pede as opções só do canal Meta, inclusive as desativadas', () => {
    render(<Harness />)
    expect(mocks.options).toHaveBeenCalledWith({ todos: true, canal: 'meta' })
  })
})
