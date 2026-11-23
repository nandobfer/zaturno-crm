// @vitest-environment node
import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { ReportDocument, PERSONALIZADO_NOTE } from '@/features/reports/pdf/ReportDocument'
import { renderReportPdf } from '@/features/reports/pdf/render-report-pdf'
import { tableSection } from '@/features/reports/utils/format'
import type { ReportBranding, ReportModel } from '@/features/reports/types'

/** PDF do relatório com o renderizador real (@react-pdf/renderer, sem mock). */

const image = async (width: number, height: number, format: 'png' | 'jpg' = 'png') => {
  const base = sharp({ create: { width, height, channels: 3, background: '#336699' } })
  const data = format === 'png' ? await base.png().toBuffer() : await base.jpeg().toBuffer()
  return { data, format, width, height } as const
}

const model = (overrides: Partial<ReportModel> = {}): ReportModel => ({
  tipo: 'time',
  titulo: 'Desempenho do time',
  periodo: '30 dias · 25/10/2026 a 23/11/2026',
  filtros: [{ rotulo: 'Filiais', valor: 'Maringá Centro' }],
  secoes: [
    { tipo: 'indicadores', titulo: 'Situação', itens: [{ rotulo: 'Aguardando', valor: 3, formato: 'numero' }] },
    tableSection('Vendedores', [{ rotulo: 'Vendedor', formato: 'texto' }, { rotulo: 'Conversas', formato: 'numero', totalizar: true }], [['Ana', 4], ['Bruno', 6]]),
  ],
  resumo: '2 vendedores.',
  ...overrides,
})

async function branding(cor: string, withImages = true): Promise<ReportBranding> {
  return {
    empresaNome: 'Órbita Pneus',
    corPrimaria: cor,
    corSecundaria: cor,
    logoEmpresa: withImages ? await image(120, 40) : null,
    capa: withImages ? await image(900, 300, 'jpg') : null,
    logoZaturno: withImages ? await image(200, 50) : null,
    avisos: [],
  }
}

const meta = { geradoEm: new Date('2026-11-23T15:00:00Z'), geradoPor: 'Ana Ribeiro', pedido: 'relatório do time' }

/** Junta todos os nós da árvore React (props e filhos) para inspecionar o documento. */
function collect(node: unknown, out: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (Array.isArray(node)) node.forEach((item) => collect(item, out))
  else if (node && typeof node === 'object' && 'props' in node) {
    const element = node as { type: unknown; props: Record<string, unknown> }
    if (typeof element.type === 'function') collect((element.type as (props: unknown) => unknown)(element.props), out)
    else {
      out.push(element.props)
      collect(element.props.children, out)
    }
  }
  return out
}

const styleColors = (nodes: Array<Record<string, unknown>>) => JSON.stringify(nodes.map((node) => node.style ?? null))
const texts = (nodes: Array<Record<string, unknown>>) => nodes.flatMap((node) => (typeof node.children === 'string' ? [node.children] : Array.isArray(node.children) ? node.children.filter((c) => typeof c === 'string') : []))

describe('PDF do relatório', () => {
  it('gera um PDF válido com capa, logos, tabela com total e paginação', async () => {
    const pdf = await renderReportPdf({ model: model(), branding: await branding('#0B57C4'), meta })
    expect(pdf.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.size).toBe(pdf.buffer.length)
    expect(pdf.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(pdf.paginas).toBeGreaterThanOrEqual(1)
  }, 30_000)

  it('empresa sem logo nem capa também gera o PDF (nome no lugar)', async () => {
    const pdf = await renderReportPdf({ model: model(), branding: await branding('#0B57C4', false), meta })
    expect(pdf.buffer.subarray(0, 5).toString('latin1')).toBe('%PDF-')
  }, 30_000)

  it('a cor do documento é a do tema de cada empresa (nunca fixa)', async () => {
    const a = collect(ReportDocument({ model: model(), branding: await branding('#0B57C4'), meta }))
    const b = collect(ReportDocument({ model: model(), branding: await branding('#B3261E'), meta }))
    expect(styleColors(a)).toContain('#0B57C4')
    expect(styleColors(a)).not.toContain('#B3261E')
    expect(styleColors(b)).toContain('#B3261E')
  })

  it('primeira página: capa, dois logos, título, período, quem gerou e o pedido', async () => {
    const nodes = collect(ReportDocument({ model: model(), branding: await branding('#0B57C4'), meta }))
    const images = nodes.filter((node) => node.src && typeof node.src === 'object')
    expect(images).toHaveLength(3)
    const all = texts(nodes).join('\n')
    expect(all).toContain('Desempenho do time')
    expect(all).toContain('30 dias · 25/10/2026 a 23/11/2026')
    expect(all).toContain('Gerado em 23/11/2026 12:00 (Brasília) por Ana Ribeiro')
    expect(all).toContain('Pedido: “relatório do time”')
    expect(all).toContain('Órbita Pneus · Gerado pelo Zaturno')
    expect(all).not.toContain(PERSONALIZADO_NOTE)
  })

  it('sem logo: o nome da empresa entra em destaque na cor do tema', async () => {
    const nodes = collect(ReportDocument({ model: model(), branding: await branding('#0B57C4', false), meta }))
    const name = nodes.find((node) => node.children === 'Órbita Pneus')
    expect(JSON.stringify(name?.style)).toContain('#0B57C4')
  })

  it('o personalizado traz a marca "montado pelo assistente" no rodapé', async () => {
    const nodes = collect(ReportDocument({ model: model({ tipo: 'personalizado' }), branding: await branding('#0B57C4'), meta }))
    expect(texts(nodes).join('\n')).toContain(PERSONALIZADO_NOTE)
  })
})
