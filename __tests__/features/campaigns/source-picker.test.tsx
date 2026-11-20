/** @vitest-environment happy-dom */

import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { SourcePicker } from '@/features/whatsapp/template-mapping/components/SourcePicker'
import { TemplateVariablesForm } from '@/features/whatsapp/template-mapping/components/TemplateVariablesForm'
import { CAMPAIGN_CATALOG, CONVERSATION_CATALOG } from '@/features/whatsapp/template-mapping/catalogs'
import type { VariableSource } from '@/features/campaigns/utils/template-variables'
import type { WhatsAppTemplateDto } from '@/features/settings/types'

function Harness({ initial, onPick = vi.fn() }: { initial?: VariableSource; onPick?: (source: unknown) => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<VariableSource | undefined>(initial)
  return (
    <SourcePicker
      catalog={CAMPAIGN_CATALOG}
      label="Mensagem {{1}}"
      value={value}
      open={open}
      onOpenChange={setOpen}
      onPick={(source) => {
        onPick(source)
        setValue(source as VariableSource)
      }}
    />
  )
}

const trigger = () => screen.getByRole('button', { name: /^Origem de Mensagem \{\{1\}\}/ })

afterEach(() => cleanup())

describe('SourcePicker', () => {
  it('origem → só os campos dela → escolher fecha e mostra a origem no botão', () => {
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    expect(trigger().textContent).toContain('Escolher origem')
    fireEvent.click(trigger())
    const origins = within(screen.getByRole('group', { name: 'Origens' }))
    expect(origins.getAllByRole('button').map((b) => b.textContent)).toEqual(['Cliente', 'Contato', 'Responsável', 'Campanha', 'Oferta', 'Empresa', 'Texto livre'])
    fireEvent.click(screen.getByRole('button', { name: 'Oferta' }))
    expect(screen.queryByRole('group', { name: 'Origens' })).toBeNull()
    expect(within(screen.getByRole('group', { name: 'Campos de Oferta' })).getAllByRole('button')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Fim da vigência da oferta' }))
    expect(onPick).toHaveBeenCalledWith({ tipo: 'oferta', campo: 'fimVigencia' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(trigger().textContent).toContain('Oferta · Fim da vigência da oferta')
  })

  it('origem com um campo só (Campanha) ainda abre o segundo nível; voltar retorna às origens', () => {
    render(<Harness />)
    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole('button', { name: 'Campanha' }))
    expect(screen.getByRole('button', { name: 'Nome da campanha' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para origens' }))
    expect(screen.getByRole('group', { name: 'Origens' })).toBeTruthy()
  })

  it('busca: filtra origens (sem acento) e acha campos direto; no 2º nível filtra os campos; vazio + Limpar busca', () => {
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    fireEvent.click(trigger())
    const search = screen.getByRole('textbox', { name: 'Buscar origem' })
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'responsavel' } })
    expect(within(screen.getByRole('group', { name: 'Origens' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Responsável'])

    fireEvent.change(search, { target: { value: 'cidade' } })
    expect(screen.queryByRole('group', { name: 'Origens' })).toBeNull()
    fireEvent.keyDown(search, { key: 'Enter' }) // um resultado só: escolhe
    expect(onPick).toHaveBeenCalledWith({ tipo: 'cliente', campo: 'cidade' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(trigger())
    const levelSearch = screen.getByRole('textbox', { name: 'Buscar em Cliente' })
    expect(levelSearch.getAttribute('value')).toBe('')
    fireEvent.change(levelSearch, { target: { value: 'nome' } })
    expect(within(screen.getByRole('group', { name: 'Campos de Cliente' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Nome fantasia'])
    fireEvent.change(levelSearch, { target: { value: 'xyz' } })
    expect(screen.getByText('Nenhuma opção encontrada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }))
    expect(within(screen.getByRole('group', { name: 'Campos de Cliente' })).getAllByRole('button')).toHaveLength(4)
    fireEvent.change(levelSearch, { target: { value: 'uf' } })
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para origens' }))
    expect(screen.getByRole('textbox', { name: 'Buscar origem' }).getAttribute('value')).toBe('')
  })

  it('Esc limpa a busca primeiro; com a busca vazia fecha', () => {
    render(<Harness />)
    fireEvent.click(trigger())
    const search = screen.getByRole('textbox', { name: 'Buscar origem' })
    fireEvent.change(search, { target: { value: 'zz' } })
    expect(screen.getByText('Nenhuma origem encontrada')).toBeTruthy()
    fireEvent.keyDown(search, { key: 'Escape' })
    expect((search as HTMLInputElement).value).toBe('')
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('texto livre fecha direto; reabrir com origem salva começa nela; Esc fecha e devolve o foco', () => {
    const onPick = vi.fn()
    const { unmount } = render(<Harness onPick={onPick} />)
    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole('button', { name: 'Texto livre' }))
    expect(onPick).toHaveBeenCalledWith({ tipo: 'texto' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    unmount()

    render(<Harness initial={{ tipo: 'cliente', campo: 'cidade', seVazio: 'x' }} />)
    fireEvent.click(trigger())
    expect(screen.getByRole('button', { name: 'Cidade' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cidade' }), { key: 'Escape' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger())
  })
})

describe('TemplateVariablesForm', () => {
  const template = {
    templateId: 't', header: { format: 'TEXT', text: 'Oferta {{1}}' }, body: { text: 'Olá {{1}}', examples: { '1': 'SORRISO-MT' } },
    buttons: [{ type: 'COPY_CODE', example: 'CUPOM10' }],
  } as unknown as WhatsAppTemplateDto

  it('agrupa em Cabeçalho, Mensagem e Botões com badge numérico e o exemplo ao lado', () => {
    render(
      <TemplateVariablesForm
        template={template}
        catalog={CAMPAIGN_CATALOG}
        variaveis={{}}
        onVariableChange={vi.fn()}
        headerMedia={{ value: null, onChange: vi.fn(), upload: { mutate: vi.fn(), isPending: false, progress: null }, hint: '', 'aria-label': 'Arquivo' }}
        noVariablesText="Sem variáveis"
      />,
    )
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Cabeçalho', 'Mensagem', 'Botões'])
    const body = within(screen.getByRole('region', { name: 'Mensagem' }))
    expect(body.getByText('1')).toBeTruthy()
    expect(body.getByTestId('variable-example').textContent).toBe('SORRISO-MT')
    expect(body.queryByText(/Exemplo do template/)).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Botões' })).getByTestId('variable-example').textContent).toBe('CUPOM10')
  })
})

describe('catálogo da Nova conversa', () => {
  it('mostra Atendente e não mostra Campanha nem Oferta; com o destinatário conhecido, mostra o valor que vai sair', () => {
    const template = { templateId: 't', header: null, body: { text: 'Olá {{1}} e {{2}}', examples: {} }, buttons: [] } as unknown as WhatsAppTemplateDto
    const resolve = (source: { tipo: string; campo?: string }) => (source.tipo === 'contato' ? 'Maria' : '')
    render(
      <TemplateVariablesForm
        template={template}
        catalog={CONVERSATION_CATALOG}
        variaveis={{ 'body.1': { tipo: 'contato', campo: 'nome' }, 'body.2': { tipo: 'cliente', campo: 'nomeFantasia' } }}
        onVariableChange={vi.fn()}
        headerMedia={{ value: null, onChange: vi.fn(), upload: { mutate: vi.fn(), isPending: false, progress: null }, hint: '', 'aria-label': 'Arquivo' }}
        resolve={resolve}
        noVariablesText="Sem variáveis"
      />,
    )
    const [first, second] = screen.getAllByTestId('variable-resolved')
    expect(first!.textContent).toContain('Vai sair: Maria')
    expect(second!.textContent).toContain('Este dado está vazio no cadastro')
    expect(screen.queryByText('Se o dado estiver vazio, usar')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Origem de Mensagem \{\{1\}\}/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para origens' }))
    expect(within(screen.getByRole('group', { name: 'Origens' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cliente', 'Contato', 'Responsável', 'Atendente', 'Empresa', 'Texto livre'])
  })
})
