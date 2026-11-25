import { describe, expect, it } from 'vitest'
import { clientInputSchema, clientInputWithBranchSchema, clientUpdateSchema } from '@/features/clients/schemas'
import { maskDocument } from '@/features/clients/utils/document'

const BRANCH = 'bbbbbbbbbbbbbbbbbbbbbbb1'
const base = { cidade: 'Curitiba', uf: 'PR' as const, filialId: null, vendedorId: null, contatos: [] }
const pf = { ...base, tipoPessoa: 'pf' as const, documento: '529.982.247-25', razaoSocial: 'João da Silva', nomeFantasia: null }
const pj = { ...base, tipoPessoa: 'pj' as const, documento: '11.222.333/0001-81', razaoSocial: 'Transportes Exemplo', nomeFantasia: 'Exemplo' }
const messages = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message])

describe('clientInputSchema — pessoa física e jurídica', () => {
  it('pessoa física aceita CPF, grava só dígitos e descarta nome fantasia', () => {
    const data = clientInputSchema.parse({ ...pf, nomeFantasia: 'Ignorado' })
    expect(data).toMatchObject({ documento: '52998224725', razaoSocial: 'João da Silva', nomeFantasia: null })
  })

  it('pessoa física recusa CNPJ e pessoa jurídica recusa CPF', () => {
    expect(messages(clientInputSchema.safeParse({ ...pf, documento: pj.documento }))).toContainEqual(['documento', 'Informe um CPF válido'])
    expect(messages(clientInputSchema.safeParse({ ...pj, documento: pf.documento }))).toContainEqual(['documento', 'Informe um CNPJ válido'])
  })

  it('pessoa jurídica exige razão social ou nome fantasia e mantém o nome fantasia', () => {
    const both = 'Informe a razão social ou o nome fantasia'
    expect(messages(clientInputSchema.safeParse({ ...pj, razaoSocial: '', nomeFantasia: null }))).toEqual(expect.arrayContaining([['razaoSocial', both], ['nomeFantasia', both]]))
    expect(messages(clientInputSchema.safeParse({ ...pj, razaoSocial: 'A' }))).toContainEqual(['razaoSocial', 'Informe ao menos 2 caracteres'])
    expect(clientInputSchema.parse(pj)).toMatchObject({ documento: '11222333000181', nomeFantasia: 'Exemplo' })
  })

  it('issue #138: razão social e nome fantasia recusam emoji (também composto), no cadastro e na edição', () => {
    const NO_EMOJI = 'Não use emojis neste campo'
    for (const razaoSocial of ['QA TESTE LTDA Ação & Cia 😀', 'Família 👨‍👩‍👧', 'Joinha 👍🏽', 'Brasil 🇧🇷', 'Loja 1️⃣', 'Marca®']) {
      expect(messages(clientInputSchema.safeParse({ ...pj, razaoSocial }))).toContainEqual(['razaoSocial', NO_EMOJI])
    }
    expect(messages(clientInputSchema.safeParse({ ...pj, nomeFantasia: 'Exemplo ✨' }))).toContainEqual(['nomeFantasia', NO_EMOJI])
    expect(messages(clientUpdateSchema.safeParse({ razaoSocial: 'Editado 😀' }))).toContainEqual(['razaoSocial', NO_EMOJI])
    expect(clientInputSchema.parse({ ...pj, razaoSocial: "QA TESTE LTDA Ação & Cia - Nº 1/2 (Matriz) D'Ávila ª" }).razaoSocial).toBe("QA TESTE LTDA Ação & Cia - Nº 1/2 (Matriz) D'Ávila ª")
  })

  describe('documento e razão social opcionais (ZC-43)', () => {
    it('PJ sem CNPJ com razão social é válida e sai com documento null', () => {
      for (const documento of ['', null, undefined]) {
        expect(clientInputSchema.parse({ ...pj, documento })).toMatchObject({ documento: null, razaoSocial: 'Transportes Exemplo', nomeFantasia: 'Exemplo' })
      }
    })

    it('PJ só com nome fantasia: a fantasia vira a razão social gravada', () => {
      expect(clientInputSchema.parse({ ...pj, documento: '', razaoSocial: '', nomeFantasia: '  Padaria do Bairro ' })).toMatchObject({ razaoSocial: 'Padaria do Bairro', nomeFantasia: 'Padaria do Bairro' })
      expect(messages(clientInputSchema.safeParse({ ...pj, razaoSocial: '', nomeFantasia: 'P' }))).toContainEqual(['nomeFantasia', 'Informe ao menos 2 caracteres'])
    })

    it('PF sem CPF exige o nome completo', () => {
      expect(clientInputSchema.parse({ ...pf, documento: '' })).toMatchObject({ documento: null, razaoSocial: 'João da Silva' })
      expect(messages(clientInputSchema.safeParse({ ...pf, documento: '', razaoSocial: '' }))).toEqual([['razaoSocial', 'Informe o nome completo']])
    })

    it('documento preenchido continua validado (dígito e tipo)', () => {
      expect(messages(clientInputSchema.safeParse({ ...pj, documento: '11.222.333/0001-80' }))).toContainEqual(['documento', 'Informe um CNPJ válido'])
      expect(messages(clientInputSchema.safeParse({ ...pf, documento: '123' }))).toContainEqual(['documento', 'Informe um CPF válido'])
    })

    it('edição: vazio vira null, ausente fica ausente e inválido é recusado', () => {
      expect(clientUpdateSchema.parse({ documento: '' }).documento).toBeNull()
      expect(clientUpdateSchema.parse({ documento: null }).documento).toBeNull()
      expect(clientUpdateSchema.parse({ cidade: 'X' }).documento).toBeUndefined()
      expect(clientUpdateSchema.parse({ documento: '529.982.247-25', tipoPessoa: 'pf' })).toMatchObject({ documento: '52998224725', tipoPessoa: 'pf' })
      expect(messages(clientUpdateSchema.safeParse({ documento: '123' }))).toContainEqual(['documento', 'CNPJ ou CPF inválido'])
      expect(clientUpdateSchema.parse({ razaoSocial: '' }).razaoSocial).toBe('')
    })
  })

  it('erro de documento aparece junto com os demais erros (validação em tempo real)', () => {
    const result = messages(clientInputSchema.safeParse({ ...pf, documento: '123', razaoSocial: 'J' }))
    expect(result).toEqual(expect.arrayContaining([['documento', 'Informe um CPF válido'], ['razaoSocial', 'Informe ao menos 2 caracteres']]))
  })
})

describe('e-mail e endereço (opcionais)', () => {
  const endereco = { logradouro: ' RUA EXEMPLO, 100 ', complemento: '', bairro: 'Centro', cep: '01310-100' }

  it('e-mail sai em minúsculas; vazio vira null; inválido é recusado', () => {
    expect(clientInputSchema.parse({ ...pj, email: ' Compras@Exemplo.com.br ' }).email).toBe('compras@exemplo.com.br')
    expect(clientInputSchema.parse({ ...pj, email: '' }).email).toBeNull()
    expect(messages(clientInputSchema.safeParse({ ...pj, email: 'sem-arroba' }))).toContainEqual(['email', 'E-mail inválido'])
  })

  it('endereço: CEP com máscara sai com 8 dígitos; tudo vazio vira null; sem informar fica de fora', () => {
    expect(clientInputSchema.parse({ ...pj, endereco }).endereco).toEqual({ logradouro: 'RUA EXEMPLO, 100', complemento: '', bairro: 'Centro', cep: '01310100' })
    expect(clientInputSchema.parse({ ...pj, endereco: { logradouro: '', complemento: '', bairro: '', cep: '' } }).endereco).toBeNull()
    expect(clientInputSchema.parse(pj).endereco).toBeUndefined()
  })

  it('endereço sem logradouro ou com CEP incompleto é recusado', () => {
    expect(messages(clientInputSchema.safeParse({ ...pj, endereco: { ...endereco, logradouro: '' } }))).toContainEqual(['endereco.logradouro', 'Informe o logradouro e o número'])
    expect(messages(clientInputSchema.safeParse({ ...pj, endereco: { ...endereco, cep: '1234' } }))).toContainEqual(['endereco.cep', 'CEP inválido: informe os 8 dígitos'])
  })
})

describe('filial', () => {
  it('é opcional quando a empresa não possui filiais', () => {
    expect(clientInputSchema.parse(pj).filialId).toBeNull()
  })

  it('é obrigatória na variante de empresa com filiais', () => {
    expect(messages(clientInputWithBranchSchema.safeParse(pj))).toContainEqual(['filialId', 'Selecione a filial'])
    expect(clientInputWithBranchSchema.parse({ ...pj, filialId: BRANCH }).filialId).toBe(BRANCH)
  })
})

describe('contatos do cadastro', () => {
  const contato = (over: Record<string, unknown> = {}) => ({ nome: 'Maria Souza', cargo: '', celular: '(41) 99999-0000', principal: false, ...over })

  it('nome e ao menos um telefone (celular ou fixo) são obrigatórios em cada contato', () => {
    const result = messages(clientInputSchema.safeParse({ ...pj, contatos: [contato({ nome: '', celular: '' })] }))
    expect(result).toEqual(expect.arrayContaining([['contatos.0.nome', 'Informe ao menos 2 caracteres'], ['contatos.0.celular', 'Informe o celular ou o telefone fixo']]))
  })

  it('contato só com fixo é válido; o fixo é gravado sem o 9 e o celular fica vazio', () => {
    const data = clientInputSchema.parse({ ...pj, contatos: [contato({ celular: '', telefone: '(45) 3333-4444' })] })
    expect(data.contatos[0]).toMatchObject({ celular: null, telefone: '554533334444' })
  })

  it('fixo no campo de celular e celular no campo de fixo são recusados com a orientação', () => {
    expect(messages(clientInputSchema.safeParse({ ...pj, contatos: [contato({ celular: '(45) 3333-4444' })] }))).toContainEqual(['contatos.0.celular', 'É um telefone fixo: informe no campo Telefone fixo'])
    expect(messages(clientInputSchema.safeParse({ ...pj, contatos: [contato({ telefone: '(45) 99999-4444' })] }))).toContainEqual(['contatos.0.telefone', 'Telefone fixo inválido: informe DDD e os 8 dígitos'])
  })

  it('recusa celular repetido no mesmo cadastro (mesmo com máscara diferente)', () => {
    const result = messages(clientInputSchema.safeParse({ ...pj, contatos: [contato(), contato({ nome: 'Ana Lima', celular: '41999990000' })] }))
    expect(result).toContainEqual(['contatos.1.celular', 'Celular repetido neste cadastro'])
  })

  it('sai com exatamente um principal: o marcado ou, sem marcação, o primeiro', () => {
    const semMarcacao = clientInputSchema.parse({ ...pj, contatos: [contato(), contato({ nome: 'Ana Lima', celular: '41988887777' })] })
    expect(semMarcacao.contatos.map((c) => c.principal)).toEqual([true, false])
    const marcado = clientInputSchema.parse({ ...pj, contatos: [contato(), contato({ nome: 'Ana Lima', celular: '41988887777', principal: true })] })
    expect(marcado.contatos.map((c) => c.principal)).toEqual([false, true])
    expect(marcado.contatos[1]!.celular).toBe('5541988887777')
  })

  it('cadastro sem contatos é válido', () => {
    expect(clientInputSchema.parse({ ...pj, contatos: undefined }).contatos).toEqual([])
  })
})

describe('maskDocument', () => {
  it('aplica a máscara progressiva de CPF e CNPJ e corta o excedente', () => {
    expect(maskDocument('5299822', 'cpf')).toBe('529.982.2')
    expect(maskDocument('529982247251234', 'cpf')).toBe('529.982.247-25')
    expect(maskDocument('11222333000181', 'cnpj')).toBe('11.222.333/0001-81')
    expect(maskDocument('11a22', 'cnpj')).toBe('11.22')
  })
})
