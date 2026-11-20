/** @vitest-environment happy-dom */

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { ContactDto } from '@/features/clients/types'

vi.mock('framer-motion', () => framerMotionMock())
const { mutate, mutateAsync } = vi.hoisted(() => ({ mutate: vi.fn(), mutateAsync: vi.fn() }))
vi.mock('@/features/clients/components/profile/ContactWhatsAppAction', () => ({ ContactWhatsAppAction: () => null }))
vi.mock('@/features/clients/hooks/useClientMutations', () => ({ useContactMutation: () => ({ mutate, mutateAsync, isPending: false }) }))

import { ContactsSection } from '@/features/clients/components/profile/ContactsSection'

const contact = (over: Partial<ContactDto>): ContactDto => ({
  id: 'k1', clientId: 'c1', nome: 'Maria Souza', cargo: '', celular: null, whatsappValido: false, telefone: null, principal: false, origem: 'cadastro', filialId: null, fonte: null, conversaId: null, ...over,
})

describe('contatos na ficha', () => {
  it('mostra o celular (WhatsApp) e o fixo de cada contato; contato só com fixo aparece como fixo', () => {
    render(
      <ContactsSection
        clientId="c1"
        clientName="Cliente"
        clientOptOut={false}
        canEdit={false}
        contacts={[
          contact({ celular: '5545999887766', whatsappValido: true, telefone: '554533334444', principal: true }),
          contact({ id: 'k2', nome: 'Recepção', telefone: '554532221111' }),
        ]}
      />,
    )
    expect(screen.getByText('+55 (45) 99988-7766')).toBeTruthy()
    expect(screen.getByText(/\+55 \(45\) 3333-4444 · fixo/)).toBeTruthy()
    expect(screen.getByText(/\+55 \(45\) 3222-1111 · fixo/)).toBeTruthy()
    expect(screen.queryByText('Sem telefone')).toBeNull()
  })

  it('contato da fonte: selo com o nome da fonte; editar mostra só nome e cargo, com os telefones travados', () => {
    render(<ContactsSection clientId="c1" clientName="Cliente" clientOptOut={false} canEdit contacts={[contact({ celular: '5545999887766', whatsappValido: true, origem: 'fonte', fonte: 'ERP', principal: true })]} />)
    expect(screen.getByTitle('Celular e telefone vêm do ERP').textContent).toBe('ERP')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Maria Souza' }))
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Maria Souza')
    expect(screen.queryByLabelText('Celular (WhatsApp)')).toBeNull()
    expect(screen.getByText(/Celular e telefone vêm do ERP: para corrigir, altere no ERP/)).toBeTruthy()
  })

  it('remover contato da fonte pede confirmação e arquiva; contato do CRM é removido direto', () => {
    render(
      <ContactsSection
        clientId="c1"
        clientName="Cliente"
        clientOptOut={false}
        canEdit
        contacts={[contact({ celular: '5545999887766', whatsappValido: true, origem: 'fonte', fonte: 'ERP', principal: true }), contact({ id: 'k2', nome: 'Recepção', telefone: '554532221111' })]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remover Recepção' }))
    expect(mutate).toHaveBeenCalledWith({ type: 'remove', contactId: 'k2' })

    fireEvent.click(screen.getByRole('button', { name: 'Arquivar Maria Souza' }))
    expect(mutate).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }))
    expect(mutate).toHaveBeenLastCalledWith({ type: 'remove', contactId: 'k1', arquivar: true })
  })

  it('celular de outro cliente (409) aparece no campo Celular, com o foco nele, e o formulário segue aberto (#157)', async () => {
    const config = { headers: new AxiosHeaders() }
    const reason = 'Este celular já é do contato João Compras, do cliente Transportes Exemplo'
    mutateAsync.mockRejectedValue(
      new AxiosError('falha', '409', config, null, {
        status: 409, statusText: '', headers: {}, config,
        data: { success: false, error: reason, code: 'CELULAR_TAKEN_COMPANY', details: { contatoNome: 'João Compras', clienteNome: 'Transportes Exemplo', fieldErrors: [{ field: 'celular', reason }] } },
      }),
    )
    render(<ContactsSection clientId="c1" clientName="Cliente" clientOptOut={false} canEdit contacts={[contact({ celular: '5545999887766', whatsappValido: true, principal: true })]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar Maria Souza' }))
    fireEvent.change(screen.getByLabelText('Celular (WhatsApp)'), { target: { value: '(41) 99999-0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar contato' }))

    expect(await screen.findByText(reason)).toBeTruthy()
    expect(mutateAsync).toHaveBeenCalledWith({ type: 'update', contactId: 'k1', input: expect.objectContaining({ celular: '5541999990000' }) })
    const celular = screen.getByLabelText('Celular (WhatsApp)')
    expect(celular.getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(celular))
    expect(screen.getByRole('button', { name: 'Salvar contato' })).toBeTruthy()
  })
})
