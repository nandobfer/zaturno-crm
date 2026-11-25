/** @vitest-environment happy-dom */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, AxiosHeaders } from 'axios'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  possuiFiliais: false as boolean,
  create: vi.fn(),
  update: vi.fn(),
  cep: vi.fn(),
  customFields: [] as unknown[],
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({ data: [{ id: 'bbbbbbbbbbbbbbbbbbbbbbb1', codigo: 'CWB', nome: 'Curitiba', cidade: 'Curitiba', uf: 'PR', regional: null }] }),
  useCompanyHasBranches: () => ({ data: mocks.possuiFiliais, isLoading: false }),
  useCompanyMembers: () => ({ data: [] }),
}))
vi.mock('@/features/clients/hooks/useClientMutations', () => ({
  useCreateClient: () => ({ mutateAsync: mocks.create, isPending: false }),
  useUpdateClient: () => ({ mutateAsync: mocks.update, isPending: false }),
  useChangeClientBranch: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))

vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useActiveCustomFields: () => ({ data: mocks.customFields }) }))
vi.mock('@/features/clients/hooks/useCepLookup', () => ({ useCepLookup: () => ({ lookup: mocks.cep, isLoading: false }) }))

import { ClientFormDialog } from '@/features/clients/components/ClientFormDialog'

async function renderDialog(props: Partial<Parameters<typeof ClientFormDialog>[0]> = {}) {
  render(<ClientFormDialog open onOpenChange={vi.fn()} {...props} />)
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

// Abas do Radix (Tabs do DS) trocam no mousedown.
const goTo = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.customFields = []
  mocks.possuiFiliais = false
  mocks.create.mockResolvedValue({ id: 'c1' })
})

describe('ClientFormDialog', () => {
  it('pessoa física mostra só CPF, nome completo, cidade e UF', async () => {
    await renderDialog()
    expect(screen.getByLabelText('CNPJ')).toBeTruthy()
    expect(screen.getByLabelText('Nome fantasia')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Pessoa física' }))
    expect(screen.getByLabelText('CPF')).toBeTruthy()
    expect(screen.getByLabelText('Nome completo')).toBeTruthy()
    expect(screen.queryByLabelText('Nome fantasia')).toBeNull()
    expect(screen.queryByLabelText('Razão social')).toBeNull()
  })

  it('issue #138: trocar PJ → PF limpa o nome fantasia escondido (emoji não trava o cadastro)', async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText('Nome fantasia'), { target: { value: 'Loja 😀' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Pessoa física' }))
    fireEvent.change(screen.getByLabelText('CPF'), { target: { value: '52998224725' } })
    fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'João da Silva' } })
    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ razaoSocial: 'João da Silva', nomeFantasia: null })
  })

  it('avançar para Contatos não cadastra: o clique de "Próximo" é cancelado (regressão)', async () => {
    await renderDialog()
    goTo('Sistema')
    // O mesmo botão vira "Cadastrar cliente" ao chegar em Contatos: sem cancelar o clique, o
    // navegador enviava o formulário no meio da troca de etapa e o cliente era cadastrado.
    const next = screen.getByRole('button', { name: 'Próximo: Contatos' })
    expect(fireEvent.click(next)).toBe(false)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('aba Sistema esconde a filial quando a empresa não possui filiais', async () => {
    await renderDialog()
    goTo('Sistema')
    expect(await screen.findByLabelText('Vendedor da carteira')).toBeTruthy()
    expect(screen.queryByLabelText('Filial')).toBeNull()
  })

  it('aba Sistema mostra a filial quando a empresa possui filiais', async () => {
    mocks.possuiFiliais = true
    await renderDialog()
    goTo('Sistema')
    expect(await screen.findByLabelText('Filial')).toBeTruthy()
  })

  it('contatos são adicionados dinamicamente e exigem nome e celular', async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
    goTo('Contatos')
    expect(await screen.findByText('Nenhum contato adicionado')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar contato' }))
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar contato' }))
    expect(screen.getAllByLabelText('Nome do contato')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(screen.getAllByText('Informe o celular ou o telefone fixo').length).toBe(2))
    expect(mocks.create).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Remover contato 2' }))
    fireEvent.change(screen.getByLabelText('Nome do contato'), { target: { value: 'Maria Souza' } })
    fireEvent.change(screen.getByLabelText('Celular (WhatsApp)'), { target: { value: '(41) 99999-0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({
      documento: '11222333000181',
      filialId: null,
      contatos: [{ nome: 'Maria Souza', celular: '5541999990000', principal: true }],
    })
  })

  it('e-mail e endereço são opcionais: CEP com máscara e enviados limpos no cadastro', async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
    fireEvent.change(screen.getByLabelText('E-mail (opcional)'), { target: { value: 'Compras@Exemplo.com.br' } })
    mocks.cep.mockRejectedValue(new Error('fora'))
    fireEvent.change(screen.getByLabelText('CEP'), { target: { value: '01310100' } })
    expect((screen.getByLabelText('CEP') as HTMLInputElement).value).toBe('01310-100')
    // Busca do CEP falhou: o endereço digitado à mão continua valendo.
    expect(await screen.findByText(/Preencha o endereço manualmente/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Logradouro e número'), { target: { value: 'Rua Exemplo, 100' } })

    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({
      email: 'compras@exemplo.com.br',
      endereco: { logradouro: 'Rua Exemplo, 100', complemento: '', bairro: '', cep: '01310100' },
    })
  })

  it('CEP completo preenche logradouro, bairro, cidade e UF e leva o cursor ao logradouro', async () => {
    mocks.cep.mockResolvedValue({ cep: '01310100', logradouro: 'Avenida Paulista', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' })
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CEP'), { target: { value: '0131010' } })
    expect(mocks.cep).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('CEP'), { target: { value: '01310-100' } })
    await waitFor(() => expect((screen.getByLabelText('Logradouro e número') as HTMLInputElement).value).toBe('Avenida Paulista'))
    expect(mocks.cep).toHaveBeenCalledWith('01310100')
    expect((screen.getByLabelText('Bairro') as HTMLInputElement).value).toBe('Bela Vista')
    expect((screen.getByLabelText('Cidade') as HTMLInputElement).value).toBe('São Paulo')
    expect(screen.getByLabelText('UF').textContent).toContain('SP')
    expect(document.activeElement).toBe(screen.getByLabelText('Logradouro e número'))
  })

  it('contato pode ter só telefone fixo (enviado sem o 9)', async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar contato' }))
    fireEvent.change(screen.getByLabelText('Nome do contato'), { target: { value: 'Recepção' } })
    fireEvent.change(screen.getByLabelText('Telefone fixo'), { target: { value: '(45) 3333-4444' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0].contatos).toEqual([expect.objectContaining({ nome: 'Recepção', celular: null, telefone: '554533334444', principal: true })])
  })

  it('cadastro sem e-mail e sem endereço segue válido', async () => {
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ email: null, endereco: null })
  })

  it('layout: tipo de pessoa, nome fantasia e cidade/UF ocupam toda a largura', async () => {
    await renderDialog()
    const radiogroup = screen.getByRole('radiogroup')
    expect(radiogroup.className).not.toMatch(/max-w-/)
    const fieldsGrid = screen.getByLabelText('Nome fantasia').closest('.grid')!
    expect(fieldsGrid.className).toContain('sm:[&>*:last-child:nth-child(odd)]:col-span-2')
    const cityRow = screen.getByLabelText('Cidade').closest('.grid')!
    expect(cityRow.className).not.toMatch(/max-w-/)
  })

  it('layout: sem filiais, o vendedor ocupa a linha inteira', async () => {
    await renderDialog()
    goTo('Sistema')
    const grid = (await screen.findByLabelText('Vendedor da carteira')).closest('.grid')!
    expect(grid.className).toContain('sm:[&>*:last-child:nth-child(odd)]:col-span-2')
  })

  it('edição trava o tipo de pessoa e não mostra a aba Contatos', async () => {
    await renderDialog({
      client: {
        id: 'c1', documento: '52998224725', tipoPessoa: 'pf', razaoSocial: 'João', nomeFantasia: null, cidade: '', uf: '',
        filialId: null, filialNome: null, vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
        email: null, endereco: null, campos: {},
      },
    })
    expect(screen.getByRole('radio', { name: 'Pessoa física' }).hasAttribute('disabled')).toBe(true)
    expect((screen.getByLabelText('CPF') as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('tab', { name: 'Contatos' })).toBeNull()
  })

  describe('documento e razão social opcionais (ZC-43)', () => {
    const noDocument = {
      id: 'c1', documento: null, tipoPessoa: 'pj', razaoSocial: 'Loja Sem CNPJ', razaoSocialDaFantasia: true, nomeFantasia: 'Loja Sem CNPJ', cidade: '', uf: '',
      filialId: null, filialNome: null, vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
      email: null, endereco: null, campos: {},
    }

    it('PJ sem CNPJ e sem razão social cadastra só com o nome fantasia', async () => {
      await renderDialog()
      fireEvent.change(screen.getByLabelText('Nome fantasia'), { target: { value: 'Padaria do Bairro' } })
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
      await waitFor(() => expect(mocks.create).toHaveBeenCalled())
      expect(mocks.create.mock.calls[0]![0]).toMatchObject({ tipoPessoa: 'pj', documento: null, razaoSocial: 'Padaria do Bairro', nomeFantasia: 'Padaria do Bairro' })
    })

    it('PF sem CPF cadastra com o nome completo', async () => {
      await renderDialog()
      fireEvent.click(screen.getByRole('radio', { name: 'Pessoa física' }))
      fireEvent.change(screen.getByLabelText('Nome completo'), { target: { value: 'Maria da Silva' } })
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
      await waitFor(() => expect(mocks.create).toHaveBeenCalled())
      expect(mocks.create.mock.calls[0]![0]).toMatchObject({ tipoPessoa: 'pf', documento: null, razaoSocial: 'Maria da Silva', nomeFantasia: null })
    })

    it('PJ sem os dois nomes marca os dois campos; preencher a fantasia limpa os dois', async () => {
      await renderDialog()
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
      const razao = await screen.findByLabelText('Razão social')
      const fantasia = screen.getByLabelText('Nome fantasia')
      await waitFor(() => expect(fantasia.getAttribute('aria-invalid')).toBe('true'))
      expect(razao.getAttribute('aria-invalid')).toBe('true')
      expect(screen.getAllByText('Informe a razão social ou o nome fantasia')).toHaveLength(2)
      expect(mocks.create).not.toHaveBeenCalled()

      fireEvent.change(fantasia, { target: { value: 'Padaria do Bairro' } })
      await waitFor(() => expect(razao.getAttribute('aria-invalid')).not.toBe('true'))
      expect(fantasia.getAttribute('aria-invalid')).not.toBe('true')
    })

    it('PJ cadastrada só com a fantasia: a razão social copiada abre vazia e renomear a fantasia renomeia o cliente', async () => {
      mocks.update.mockResolvedValue({ id: 'c1' })
      await renderDialog({ client: noDocument as never })
      expect((screen.getByLabelText('Razão social') as HTMLInputElement).value).toBe('')
      fireEvent.change(screen.getByLabelText('Nome fantasia'), { target: { value: 'Loja Renomeada' } })
      const save = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
      await waitFor(() => expect(save.disabled).toBe(false))
      fireEvent.click(save)
      await waitFor(() => expect(mocks.update).toHaveBeenCalled())
      expect(mocks.update.mock.calls[0]![0]).toMatchObject({ razaoSocial: 'Loja Renomeada', nomeFantasia: 'Loja Renomeada' })
    })

    it('razão social igual à fantasia sem a marca de cópia (com CNPJ) abre preenchida e não muda ao renomear a fantasia', async () => {
      mocks.update.mockResolvedValue({ id: 'c1' })
      await renderDialog({ client: { ...noDocument, documento: '11222333000181', razaoSocial: 'ACME', nomeFantasia: 'ACME', razaoSocialDaFantasia: false } as never })
      expect((screen.getByLabelText('Razão social') as HTMLInputElement).value).toBe('ACME')
      fireEvent.change(screen.getByLabelText('Nome fantasia'), { target: { value: 'Acme Store' } })
      const save = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
      await waitFor(() => expect(save.disabled).toBe(false))
      fireEvent.click(save)
      await waitFor(() => expect(mocks.update).toHaveBeenCalled())
      expect(mocks.update.mock.calls[0]![0]).toMatchObject({ razaoSocial: 'ACME', nomeFantasia: 'Acme Store' })
    })

    it('edição de cliente sem documento: tipo e documento editáveis e o tipo vai no envio', async () => {
      mocks.update.mockResolvedValue({ id: 'c1' })
      await renderDialog({ client: noDocument as never })
      expect(screen.getByRole('radio', { name: 'Pessoa física' }).hasAttribute('disabled')).toBe(false)
      const cnpj = screen.getByLabelText('CNPJ') as HTMLInputElement
      expect(cnpj.disabled).toBe(false)
      expect(cnpj.value).toBe('')
      fireEvent.change(cnpj, { target: { value: '11222333000181' } })
      const save = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
      await waitFor(() => expect(save.disabled).toBe(false))
      fireEvent.click(save)
      await waitFor(() => expect(mocks.update).toHaveBeenCalled())
      expect(mocks.update.mock.calls[0]![0]).toMatchObject({ tipoPessoa: 'pj', documento: '11222333000181' })
    })
  })

  it('campos personalizados: etapa Adicionais, obrigatório exigido e valores enviados; campo da fonte travado no cliente da fonte', async () => {
    mocks.customFields = [
      { id: 'f1', entidade: 'clientes', chave: 'potencial', rotulo: 'Potencial', descricao: '', tipo: 'texto', opcoes: [], preenchidoPor: 'usuarios', obrigatorio: true, grupo: '', ordem: 1, usos: {}, arquivado: false },
      { id: 'f2', entidade: 'clientes', chave: 'veiculos', rotulo: 'Veículos', descricao: '', tipo: 'numero', opcoes: [], preenchidoPor: 'fonte', obrigatorio: false, grupo: '', ordem: 2, usos: {}, arquivado: false },
    ]
    await renderDialog()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
    fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
    // Obrigatório vazio: leva à aba Adicionais com a mensagem.
    expect(await screen.findByText('Preencha Potencial')).toBeTruthy()
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Potencial/), { target: { value: 'Alto' } })
    fireEvent.change(screen.getByLabelText('Veículos'), { target: { value: '1.250' } })
    goTo('Contatos')
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0].campos).toEqual({ potencial: 'Alto', veiculos: 1250 })
  })

  it('edição de cliente da fonte: campo da fonte só leitura, com o nome da fonte', async () => {
    mocks.customFields = [{ id: 'f2', entidade: 'clientes', chave: 'veiculos', rotulo: 'Veículos', descricao: '', tipo: 'numero', opcoes: [], preenchidoPor: 'fonte', obrigatorio: false, grupo: '', ordem: 1, usos: {}, arquivado: false }]
    await renderDialog({
      client: {
        id: 'c1', documento: '11222333000181', tipoPessoa: 'pj', razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: '', uf: '',
        filialId: null, filialNome: null, vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
        email: null, endereco: null, campos: { veiculos: 42 }, externo: { fonte: 'ERP', sincronizadoEm: '2026-10-01T08:00:00.000Z' },
      } as never,
    })
    goTo('Adicionais')
    expect(await screen.findByText('Vem do ERP: atualizado pela fonte.')).toBeTruthy()
    expect(screen.getByText('42')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Veículos' })).toBeNull()
  })

  it('valor salvo fora da regra abre com o erro no campo e só salva depois de corrigido', async () => {
    mocks.customFields = [
      { id: 'f3', entidade: 'clientes', chave: 'limite', rotulo: 'Limite de crédito', descricao: '', tipo: 'moeda', opcoes: [], casasDecimais: null, preenchidoPor: 'usuarios', obrigatorio: false, grupo: '', ordem: 1, usos: {}, arquivado: false },
      { id: 'f4', entidade: 'clientes', chave: 'notas', rotulo: 'Notas em 12 meses', descricao: '', tipo: 'numero', opcoes: [], casasDecimais: 'inteiro', preenchidoPor: 'usuarios', obrigatorio: false, grupo: '', ordem: 2, usos: {}, arquivado: false },
      { id: 'f5', entidade: 'clientes', chave: 'obs', rotulo: 'Observação', descricao: '', tipo: 'texto', opcoes: [], casasDecimais: null, preenchidoPor: 'usuarios', obrigatorio: true, grupo: '', ordem: 3, usos: {}, arquivado: false },
    ]
    mocks.update.mockResolvedValue({ id: 'c1' })
    await renderDialog({
      client: {
        id: 'c1', documento: '11222333000181', tipoPessoa: 'pj', razaoSocial: 'QA-TESTE Pneus Ltda', nomeFantasia: null, cidade: '', uf: '',
        filialId: null, filialNome: null, vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
        email: null, endereco: null, campos: { limite: -12345678901234568, notas: -3500000000 },
      } as never,
    })
    goTo('Adicionais')
    expect(await screen.findByText('Limite de crédito: informe um valor a partir de 0')).toBeTruthy()
    expect(screen.getByText('Notas em 12 meses: informe um valor a partir de 0')).toBeTruthy()
    // Obrigatório vazio não acusa ao abrir: só os campos com valor gravado são conferidos.
    expect(screen.queryByText('Preencha Observação')).toBeNull()

    fireEvent.change(screen.getByLabelText('Notas em 12 meses'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(mocks.update).not.toHaveBeenCalled()

    const limite = screen.getByLabelText('Limite de crédito') as HTMLInputElement
    fireEvent.paste(limite, { clipboardData: { getData: () => '1.500,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    expect(mocks.update.mock.calls[0]![0].campos).toEqual({ limite: 1500, notas: null, obs: 'ok' })
  })

  it('Moeda não obrigatória apagada salva vazio (null, não 0); Moeda obrigatória vazia pede o valor', async () => {
    mocks.customFields = [
      { id: 'f6', entidade: 'clientes', chave: 'limite', rotulo: 'Limite de crédito', descricao: '', tipo: 'moeda', opcoes: [], casasDecimais: null, preenchidoPor: 'usuarios', obrigatorio: false, grupo: '', ordem: 1, usos: {}, arquivado: false },
      { id: 'f7', entidade: 'clientes', chave: 'meta', rotulo: 'Meta anual', descricao: '', tipo: 'moeda', opcoes: [], casasDecimais: null, preenchidoPor: 'usuarios', obrigatorio: true, grupo: '', ordem: 2, usos: {}, arquivado: false },
    ]
    mocks.update.mockResolvedValue({ id: 'c1' })
    await renderDialog({
      client: {
        id: 'c1', documento: '11222333000181', tipoPessoa: 'pj', razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: '', uf: '',
        filialId: null, filialNome: null, vendedorId: null, vendedorNome: null, optOut: null, contatoPrincipal: null, contatos: [], memorias: [],
        email: null, endereco: null, campos: { limite: 1500 },
      } as never,
    })
    goTo('Adicionais')
    const limite = (await screen.findByLabelText('Limite de crédito')) as HTMLInputElement
    const meta = screen.getByLabelText(/Meta anual/) as HTMLInputElement
    expect(meta.value).toBe('')
    act(() => limite.focus())
    fireEvent.keyDown(limite, { key: 'Backspace' })
    expect(limite.value).toBe('')

    const save = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
    await waitFor(() => expect(save.disabled).toBe(false))
    fireEvent.click(save)
    expect(await screen.findByText('Preencha Meta anual')).toBeTruthy()
    expect(mocks.update).not.toHaveBeenCalled()

    fireEvent.paste(meta, { clipboardData: { getData: () => '50.000,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalled())
    expect(mocks.update.mock.calls[0]![0].campos).toEqual({ limite: null, meta: 50000 })
  })

  describe('padrão único de erro (#76)', () => {
    it('"Próximo: Sistema" vazio marca Razão social e Nome fantasia (CNPJ opcional, ZC-43) e leva o foco à Razão social (BUG-15)', async () => {
      await renderDialog()
      fireEvent.click(screen.getByRole('button', { name: 'Próximo: Sistema' }))

      const documento = screen.getByLabelText('CNPJ')
      const razao = screen.getByLabelText('Razão social')
      const fantasia = screen.getByLabelText('Nome fantasia')
      await waitFor(() => expect(razao.getAttribute('aria-invalid')).toBe('true'))
      expect(fantasia.getAttribute('aria-invalid')).toBe('true')
      expect(documento.getAttribute('aria-invalid')).not.toBe('true')
      // O leitor de tela lê o rótulo, o estado inválido e a mensagem ligada ao campo.
      const describedBy = razao.getAttribute('aria-describedby')
      expect(describedBy && document.getElementById(describedBy)?.textContent).toContain('Informe a razão social ou o nome fantasia')
      await waitFor(() => expect(document.activeElement).toBe(razao))
      expect(screen.getByRole('tab', { name: /Geral/ }).getAttribute('aria-selected')).toBe('true')
    })

    it('salvar em Contatos com erro em Geral abre Geral, marca a aba e foca o campo', async () => {
      await renderDialog()
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))

      const geral = screen.getByRole('tab', { name: /Geral/ })
      await waitFor(() => expect(geral.getAttribute('aria-selected')).toBe('true'))
      // Ponto vermelho na aba com erro, lido como "Com erro" (descrição da aba).
      expect(geral.getAttribute('data-invalid-tab')).toBe('true')
      expect(document.getElementById(geral.getAttribute('aria-describedby')!)?.textContent).toBe('Com erro')
      expect(screen.getByRole('tab', { name: 'Contatos' }).hasAttribute('data-invalid-tab')).toBe(false)
      await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Razão social')))
      expect(mocks.create).not.toHaveBeenCalled()
    })

    it('o modal tem a mesma altura em todas as abas, com o meio rolando', async () => {
      await renderDialog()
      const dialog = screen.getByRole('dialog')
      expect(dialog.className).toContain('h-[min(90vh,44rem)]')
      goTo('Contatos')
      expect(screen.getByRole('dialog').className).toBe(dialog.className)
    })

    it('erro de campo do servidor aparece no próprio campo, na aba dele', async () => {
      const config = { headers: new AxiosHeaders() }
      mocks.create.mockRejectedValue(
        new AxiosError('falha', '400', config, null, {
          status: 400, statusText: '', headers: {}, config,
          data: { success: false, error: 'O vendedor informado não tem acesso a esta empresa', code: 'INVALID_SELLER', details: { fieldErrors: [{ field: 'vendedorId', reason: 'O vendedor informado não tem acesso a esta empresa' }] } },
        }),
      )
      await renderDialog()
      fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
      fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))

      expect(await screen.findByText('O vendedor informado não tem acesso a esta empresa')).toBeTruthy()
      expect(screen.getByRole('tab', { name: /Sistema/ }).getAttribute('aria-selected')).toBe('true')
    })

    it('celular de outro cliente (409) aparece no celular do contato certo, com a aba Contatos marcada e o foco nele (#157)', async () => {
      const config = { headers: new AxiosHeaders() }
      const reason = 'Este celular já é do contato João Compras, do cliente Transportes Exemplo'
      mocks.create.mockRejectedValue(
        new AxiosError('falha', '409', config, null, {
          status: 409, statusText: '', headers: {}, config,
          data: { success: false, error: reason, code: 'CELULAR_TAKEN_COMPANY', details: { contatoNome: 'João Compras', clienteNome: 'Transportes Exemplo', fieldErrors: [{ field: 'contatos.1.celular', reason }] } },
        }),
      )
      await renderDialog()
      fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
      fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Adicionar contato' }))
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar contato' }))
      const nomes = screen.getAllByLabelText('Nome do contato')
      fireEvent.change(nomes[0]!, { target: { value: 'Ana' } })
      fireEvent.change(nomes[1]!, { target: { value: 'Maria' } })
      fireEvent.change(screen.getAllByLabelText('Celular (WhatsApp)')[0]!, { target: { value: '(41) 99999-0001' } })
      fireEvent.change(screen.getAllByLabelText('Celular (WhatsApp)')[1]!, { target: { value: '(41) 99999-0000' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cadastrar cliente' }))

      expect(await screen.findByText(reason)).toBeTruthy()
      const celulares = screen.getAllByLabelText('Celular (WhatsApp)')
      expect(celulares[0]!.getAttribute('aria-invalid')).not.toBe('true')
      expect(celulares[1]!.getAttribute('aria-invalid')).toBe('true')
      const contatos = screen.getByRole('tab', { name: /Contatos/ })
      expect(contatos.getAttribute('aria-selected')).toBe('true')
      expect(contatos.getAttribute('data-invalid-tab')).toBe('true')
      await waitFor(() => expect(document.activeElement).toBe(celulares[1]))
    })

    it('documento duplicado (409) aparece no campo CNPJ, com a aba Geral marcada e o foco nele (#137)', async () => {
      const config = { headers: new AxiosHeaders() }
      const reason = 'Já existe um cliente com este documento nesta empresa'
      mocks.create.mockRejectedValue(
        new AxiosError('falha', '409', config, null, {
          status: 409, statusText: '', headers: {}, config,
          data: { success: false, error: reason, code: 'DOCUMENT_TAKEN', details: { fieldErrors: [{ field: 'documento', reason }] } },
        }),
      )
      await renderDialog()
      fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '11222333000181' } })
      fireEvent.change(screen.getByLabelText('Razão social'), { target: { value: 'Transportes Exemplo' } })
      goTo('Contatos')
      fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar cliente' }))

      expect(await screen.findByText(reason)).toBeTruthy()
      const geral = screen.getByRole('tab', { name: /Geral/ })
      expect(geral.getAttribute('aria-selected')).toBe('true')
      expect(geral.getAttribute('data-invalid-tab')).toBe('true')
      await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('CNPJ')))
    })
  })
})
