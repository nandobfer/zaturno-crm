/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))

import { MessageTimeline } from '@/features/conversations/components/MessageTimeline'
import { AttachMenu } from '@/features/conversations/components/composer/AttachMenu'
import type { MessageDto } from '@/features/conversations/types'

const CONV = 'conv1'
const msg = (id: string, over: Partial<MessageDto> = {}): MessageDto => ({
  kind: 'message', id, direcao: 'entrada', autor: 'cliente', autorNome: null, tipo: 'text', conteudo: { texto: `Texto ${id}` },
  status: 'recebida', erro: null, botaoRespondidoId: null, canalMessageId: `wamid.${id}`, reacoes: [], citada: null, em: new Date().toISOString(), ...over,
})

function renderTimeline(items: MessageDto[], extra: Partial<React.ComponentProps<typeof MessageTimeline>> = {}) {
  return render(<MessageTimeline items={items} optOut={false} canRetry conversationId={CONV} contactName="Maria" currentUserId="u1" {...extra} />)
}

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => cleanup())

describe('balões de mídia e tipos estruturados', () => {
  it('foto usa a rota da empresa (auth + escopo) e abre o visualizador', () => {
    const onOpenMedia = vi.fn()
    const { container } = renderTimeline([msg('f', { tipo: 'media', conteudo: { midia: { mediaType: 'image', mimeType: 'image/jpeg', status: 'disponivel' } } })], { onOpenMedia })
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe('/api/acme/conversations/conv1/messages/f/media')
    fireEvent.click(screen.getByRole('button', { name: 'Abrir foto' }))
    expect(onOpenMedia).toHaveBeenCalledWith(expect.objectContaining({ id: 'f' }))
  })

  it('mídia expirada mostra aviso, sem imagem quebrada', () => {
    const { container } = renderTimeline([msg('x', { tipo: 'media', conteudo: { midia: { mediaType: 'image', status: 'expirada' } } })])
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('Esta mídia não está mais disponível no WhatsApp.')).toBeTruthy()
  })

  it('documento mostra nome, tipo, tamanho e baixar', () => {
    renderTimeline([msg('d', { tipo: 'media', conteudo: { midia: { mediaType: 'document', mimeType: 'application/pdf', fileName: 'proposta.pdf', fileSize: 2048, status: 'disponivel' } } })])
    expect(screen.getByText('proposta.pdf')).toBeTruthy()
    expect(screen.getByText('PDF · 2,0 KB')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Baixar proposta.pdf' }).getAttribute('href')).toBe('/api/acme/conversations/conv1/messages/d/media?download=1')
  })

  it('localização e contato viram cartões (nunca documento vazio)', () => {
    renderTimeline([
      msg('l', { tipo: 'location', conteudo: { localizacao: { latitude: -25.4, longitude: -49.2, name: 'Obra Norte', address: 'Rua A' } } }),
      msg('c', { tipo: 'contacts', conteudo: { contatos: [{ nome: 'João', telefones: [{ phone: '+5541999990000', waId: '5541999990000' }] }] } }),
    ])
    expect(screen.getByText('Obra Norte')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Abrir localização no mapa' }).getAttribute('href')).toContain('query=-25.4,-49.2')
    expect(screen.getByRole('link', { name: 'Conversar com João no WhatsApp' }).getAttribute('href')).toBe('https://wa.me/5541999990000')
  })

  it('mensagem citada aparece no balão e leva à original', () => {
    renderTimeline([
      msg('orig', { em: new Date(Date.now() - 60_000).toISOString() }),
      msg('resp', { direcao: 'saida', autor: 'usuario', status: 'enviada', citada: { id: 'orig', direcao: 'entrada', autorNome: null, tipo: 'text', mediaType: null, previa: 'Texto orig' } }),
    ])
    const quote = screen.getByRole('button', { name: 'Ir para a mensagem citada de Maria' })
    expect(quote.textContent).toContain('Texto orig')
    fireEvent.click(quote)
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  })

  it('reações aparecem sob o balão; reagir só com permissão e mensagem com wamid', () => {
    const onReact = vi.fn()
    const { rerender } = renderTimeline([msg('r', { reacoes: [{ autor: 'cliente', userId: null, autorNome: null, emoji: '👍' }] })], { canInteract: true, onReact })
    expect(screen.getByLabelText('Reações: 👍 Maria')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reagir à mensagem' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reagir com ❤️' }))
    expect(onReact).toHaveBeenCalledWith(expect.objectContaining({ id: 'r' }), '❤️')

    rerender(<MessageTimeline items={[msg('s', { canalMessageId: null })]} optOut={false} canRetry conversationId={CONV} contactName="Maria" currentUserId="u1" canInteract onReact={onReact} />)
    expect(screen.queryByRole('button', { name: 'Reagir à mensagem' })).toBeNull()
  })
})

describe('menu de anexos', () => {
  it('lista os tipos disponíveis e marca catálogo/cobrança como "Em desenvolvimento" (desabilitados)', () => {
    const onFiles = vi.fn()
    const onLocation = vi.fn()
    render(<AttachMenu onFiles={onFiles} onContact={vi.fn()} onLocation={onLocation} onInteractive={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Anexar' }))
    const catalog = screen.getByRole('menuitem', { name: /Catálogo/ })
    expect(catalog.hasAttribute('disabled')).toBe(true)
    expect(catalog.textContent).toContain('Em desenvolvimento')
    expect(screen.getByRole('menuitem', { name: /Cobrança/ }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Localização' }))
    expect(onLocation).toHaveBeenCalled()

    const input = screen.getByTestId('attach-input-document') as HTMLInputElement
    const file = new File(['x'], 'p.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(onFiles).toHaveBeenCalledWith([file], 'document')
  })
})
