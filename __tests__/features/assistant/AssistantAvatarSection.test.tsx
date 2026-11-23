/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { DEFAULT_ASSISTANT_AVATAR } from '@/features/assistant/avatar'
import { AssistantAvatarSection } from '@/features/assistant/components/settings/AssistantAvatarSection'
import { assistantFeatureSchema, DEFAULT_ASSISTANT_FEATURE, type AssistantFeatureSettings } from '@/features/ai/schemas'

afterEach(cleanup)

const avatarOfPreview = () => screen.getByTestId('assistant-avatar') as HTMLElement
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement

/** Mesa mínima: o card recebe o mesmo formulário (react-hook-form + schema da API) da aba de integração. */
function Harness({ readOnly = false, defaults = DEFAULT_ASSISTANT_FEATURE }: { readOnly?: boolean; defaults?: AssistantFeatureSettings }) {
  const form = useForm<AssistantFeatureSettings>({ resolver: zodResolver(assistantFeatureSchema), mode: 'onChange', defaultValues: defaults })
  return (
    <>
      <span data-testid="dirty">{form.formState.isDirty ? 'sim' : 'nao'}</span>
      <AssistantAvatarSection form={form} readOnly={readOnly} />
    </>
  )
}

describe('avatar das respostas na integração (ZC-32)', () => {
  it('mostra os padrões e a prévia com a marca dentro do círculo', () => {
    render(<Harness />)
    expect(input('Tamanho do avatar (px)').value).toBe('28')
    expect(input('Tamanho da marca (% do avatar)').value).toBe('85')
    expect(input('Distância até a mensagem (px)').value).toBe('10')
    expect(input('Deslocamento vertical (px)').value).toBe('2')
    expect(input('Opacidade do avatar (%)').value).toBe('100')
    expect(screen.getByRole('radio', { name: 'Primária suave' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Suave' }).getAttribute('aria-checked')).toBe('true')

    const preview = screen.getByTestId('assistant-avatar-preview')
    expect(preview.querySelector('[data-testid="assistant-mark"]')).not.toBeNull()
    expect(avatarOfPreview().style.width).toBe('28px')
  })

  it('alterar os campos atualiza a prévia antes de salvar', async () => {
    render(<Harness />)
    fireEvent.change(input('Tamanho do avatar (px)'), { target: { value: '40' } })
    fireEvent.change(input('Deslocamento vertical (px)'), { target: { value: '-2' } })
    fireEvent.change(input('Opacidade do avatar (%)'), { target: { value: '70' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Primária' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Sem contorno' }))

    await waitFor(() => expect(avatarOfPreview().style.width).toBe('40px'))
    expect(avatarOfPreview().style.marginTop).toBe('-2px')
    expect(avatarOfPreview().style.opacity).toBe('0.7')
    expect(avatarOfPreview().classList.contains('bg-primary')).toBe(true)
    expect(avatarOfPreview().classList.contains('ring-1')).toBe(false)
    expect(screen.getByTestId('dirty').textContent).toBe('sim')
  })

  it('"Voltar ao padrão" restaura os sete campos como alteração pendente', async () => {
    render(<Harness defaults={{ ...DEFAULT_ASSISTANT_FEATURE, avatar: { ...DEFAULT_ASSISTANT_AVATAR, size: 44 } }} />)
    expect(input('Tamanho do avatar (px)').value).toBe('44')
    fireEvent.change(input('Tamanho do avatar (px)'), { target: { value: '36' } })
    await waitFor(() => expect(avatarOfPreview().style.width).toBe('36px'))

    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao padrão' }))
    expect(input('Tamanho do avatar (px)').value).toBe('28')
    expect(input('Tamanho da marca (% do avatar)').value).toBe('85')
    expect(input('Distância até a mensagem (px)').value).toBe('10')
    expect(input('Deslocamento vertical (px)').value).toBe('2')
    expect(input('Opacidade do avatar (%)').value).toBe('100')
    expect(screen.getByRole('radio', { name: 'Primária suave' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('dirty').textContent).toBe('sim')
  })

  it('exportar mostra no diálogo o JSON que está no formulário', async () => {
    render(<Harness />)
    fireEvent.change(input('Tamanho do avatar (px)'), { target: { value: '36' } })
    fireEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    const dialog = await screen.findByRole('dialog', { name: 'Exportar avatar em JSON' })
    const json = within(dialog).getByLabelText('JSON do avatar') as HTMLTextAreaElement
    await waitFor(() => expect(json.value).toContain('"size": 36'))
    expect(json.readOnly).toBe(true)
    expect(json.value).toContain('"background": "soft"')
  })

  it('importar um JSON parcial válido aplica com os padrões restantes e fecha o diálogo', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Importar JSON' }))
    const dialog = await screen.findByRole('dialog', { name: 'Importar avatar em JSON' })
    const json = within(dialog).getByLabelText('JSON do avatar') as HTMLTextAreaElement
    fireEvent.change(json, { target: { value: '{"size": 40, "background": "surface"}' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Importar avatar em JSON' })).toBeNull())
    expect(input('Tamanho do avatar (px)').value).toBe('40')
    expect(screen.getByRole('radio', { name: 'Superfície' }).getAttribute('aria-checked')).toBe('true')
    expect(avatarOfPreview().style.width).toBe('40px')
    expect(screen.getByTestId('dirty').textContent).toBe('sim')
  })

  it('JSON inválido ou com campo desconhecido lista o erro e não altera o avatar', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Importar JSON' }))
    const dialog = await screen.findByRole('dialog', { name: 'Importar avatar em JSON' })
    const json = within(dialog).getByLabelText('JSON do avatar') as HTMLTextAreaElement

    fireEvent.change(json, { target: { value: 'não é json' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('JSON inválido'))

    fireEvent.change(json, { target: { value: '{"size": 40, "foo": 1}' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('Avatar:'))
    expect(input('Tamanho do avatar (px)').value).toBe('28')
    expect(screen.getByTestId('dirty').textContent).toBe('nao')
  })

  it('somente leitura: campos desabilitados e ações ocultas', () => {
    render(<Harness readOnly />)
    expect(input('Tamanho do avatar (px)').disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Voltar ao padrão' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Exportar JSON' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Importar JSON' })).toBeNull()
  })
})
