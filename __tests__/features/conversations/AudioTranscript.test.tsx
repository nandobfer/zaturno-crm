/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { AudioTranscript } from '@/features/conversations/components/bubble/AudioTranscript'

afterEach(() => cleanup())

describe('transcrição abaixo do player', () => {
  it('processando: "Transcrevendo…"', () => {
    render(<AudioTranscript transcricao={{ status: 'processando' }} onTranscribe={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toContain('Transcrevendo…')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('pronta: o texto com o rótulo "Transcrição automática", sem edição', () => {
    const { container } = render(<AudioTranscript transcricao={{ status: 'pronta', texto: 'Quero dois pneus aro 22' }} onTranscribe={vi.fn()} />)
    expect(screen.getByText('Transcrição automática')).toBeTruthy()
    expect(screen.getByText('Quero dois pneus aro 22')).toBeTruthy()
    expect(container.querySelector('textarea, input')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ver mais' })).toBeNull()
  })

  it('texto longo mostra o começo e "Ver mais"/"Ver menos"', () => {
    const texto = 'Bom dia, preciso de pneus para a colheitadeira. '.repeat(8)
    render(<AudioTranscript transcricao={{ status: 'pronta', texto }} />)
    const paragraph = screen.getByText(texto.trim())
    expect(paragraph.classList.contains('line-clamp-4')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ver mais' }))
    expect(screen.getByText(texto.trim()).classList.contains('line-clamp-4')).toBe(false)
    expect(screen.getByRole('button', { name: 'Ver menos' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('falhou: "Não foi possível transcrever" e "Tentar de novo"', () => {
    const onTranscribe = vi.fn()
    render(<AudioTranscript transcricao={{ status: 'falha' }} onTranscribe={onTranscribe} />)
    expect(screen.getByText(/Não foi possível transcrever/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onTranscribe).toHaveBeenCalledTimes(1)
  })

  it('áudio antigo (sem transcrição): botão "Transcrever"', () => {
    const onTranscribe = vi.fn()
    render(<AudioTranscript transcricao={undefined} onTranscribe={onTranscribe} />)
    fireEvent.click(screen.getByRole('button', { name: 'Transcrever' }))
    expect(onTranscribe).toHaveBeenCalled()
  })

  it('enquanto o pedido está em andamento, o botão fica desabilitado', () => {
    render(<AudioTranscript transcricao={{ status: 'falha' }} onTranscribe={vi.fn()} pending />)
    expect(screen.getByRole('button', { name: 'Tentar de novo' }).hasAttribute('disabled')).toBe(true)
  })
})
