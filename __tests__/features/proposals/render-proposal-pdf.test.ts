// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/storage/s3', () => ({ getFileBuffer: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }))

import { DEFAULT_PROPOSAL_TEXT } from '@/features/proposals/constants'
import { pdfBrandColor, renderProposalPdf } from '@/features/proposals/pdf/render-proposal-pdf'
import { proposalVariables } from '@/features/proposals/utils/proposal-text'

describe('PDF da proposta (@react-pdf/renderer, sem mock)', () => {
  it('gera um PDF válido com acentos, itens e o hash do arquivo', async () => {
    const variaveis = proposalVariables({
      contatoNome: 'João Conceição',
      clienteNome: 'Auto Center São José Ltda',
      clienteDocumento: '12.345.678/0001-90',
      empresaNome: 'Órbita Pneus',
      filialNome: 'Maringá Centro',
      vendedor: { nome: 'Ana Ribeiro', telefone: '(44) 99644-1020', email: 'ana@exemplo.com' },
      numero: '000124',
      total: 460,
      economia: 60,
      pagamento: 'À vista no PIX',
      validaAte: new Date('2026-10-15T15:00:00Z'),
      emitidaEm: new Date('2026-10-08T15:00:00Z'),
    })
    const pdf = await renderProposalPdf({
      numero: '000124',
      versao: 1,
      texto: DEFAULT_PROPOSAL_TEXT,
      variaveis,
      itens: [
        { descricao: 'PNEU-1 · Pneu 185/65 R15', unidade: 'un', quantidade: 4, precoTabela: 100, precoUnitario: 85, subtotal: 340, ofertaNome: 'Queima' },
        { descricao: 'SRV-1 · Alinhamento', unidade: 'serv', quantidade: 1, precoTabela: 120, precoUnitario: 120, subtotal: 120, ofertaNome: null },
      ],
      total: 460,
      economia: 60,
      empresaNome: 'Órbita Pneus',
      filialNome: 'Maringá Centro',
      brandColor: pdfBrandColor('#0B57C4'),
      imagem: null,
    })
    expect(pdf.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.size).toBe(pdf.buffer.length)
    expect(pdf.sha256).toMatch(/^[a-f0-9]{64}$/)
  }, 30_000)

  it('cor de marca inválida no cadastro cai num neutro (o PDF nunca quebra)', () => {
    expect(pdfBrandColor('#0B57C4')).toBe('#0B57C4')
    expect(pdfBrandColor('azul')).toBe('#2b2f36')
    expect(pdfBrandColor(null)).toBe('#2b2f36')
  })
})
