import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { fitImage, imageSize } from "@/features/proposals/pdf/image-size"
import { formatUnitPrice } from "@/features/products/price-label"
import { QUOTE_FOOTER } from "../constants"

/**
 * Documento da cotação (RN-046), layout padrão da empresa, sem modelo: logo e cor da marca, filial
 * do cliente, "Cotação" com o código e a data, cliente e contato, itens (preço de tabela riscado
 * quando há oferta), total, economia, validade (prazo do envio ou fim das ofertas), observação do
 * vendedor e rodapé com o vendedor, a empresa, a frase MSG-054 e a paginação. Sem número de
 * proposta, versão nem resultado.
 */

export interface QuoteDocumentItem {
    descricao: string
    unidade: string
    quantidade: number
    precoTabela: number | null
    precoUnitario: number
    subtotal: number
    ofertaNome: string | null
    /** Parcelado por unidade ("2x de R$ 721,00 · 6x de R$ 255,00", #267); `null`/ausente = só à vista. */
    condicoes?: string | null
}

export interface QuoteDocumentProps {
    codigo: string
    geradaEm: string
    empresaNome: string
    filialNome: string
    /** UF dos preços (filial da venda; "Todas as UFs"); `null` em cotações antigas. */
    precosUf?: string | null
    clienteNome: string
    clienteDocumento: string
    contatoNome: string
    itens: QuoteDocumentItem[]
    total: number
    economia: number
    /** "Válida até 21/10/2026", "Preços de oferta válidos até 31/10/2026" ou `null` (sem validade). */
    validade: string | null
    observacao: string
    vendedor: { nome: string; telefone: string; email: string }
    brandColor: string
    logo: { data: Buffer; format: "png" | "jpg" } | null
}

export { QUOTE_FOOTER }

const INK = "#1f2329"
const MUTED = "#5f6670"
const LINE = "#d9dce1"
const ZEBRA = "#f5f6f8"

const styles = StyleSheet.create({
    page: { paddingTop: 32, paddingBottom: 72, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 10, color: INK, lineHeight: 1.45 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", borderBottomWidth: 2, paddingBottom: 10, marginBottom: 14 },
    logo: { objectFit: "contain", marginBottom: 6 },
    company: { fontFamily: "Helvetica-Bold", fontSize: 11 },
    muted: { color: MUTED, fontSize: 9 },
    title: { fontFamily: "Helvetica-Bold", fontSize: 18, textAlign: "right" },
    code: { fontFamily: "Helvetica-Bold", fontSize: 11, textAlign: "right" },
    parties: { flexDirection: "row", gap: 16, marginBottom: 14 },
    party: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 3, padding: 8 },
    label: { fontSize: 8, color: MUTED, textTransform: "uppercase", marginBottom: 2 },
    strong: { fontFamily: "Helvetica-Bold" },
    table: { borderWidth: 1, borderColor: LINE, borderRadius: 3, marginBottom: 10 },
    headRow: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8 },
    headText: { fontFamily: "Helvetica-Bold", fontSize: 8, color: "#ffffff", textTransform: "uppercase" },
    row: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: LINE },
    colItem: { flex: 1, paddingRight: 8 },
    colQty: { width: 60, textAlign: "right" },
    colPrice: { width: 92, textAlign: "right" },
    colSubtotal: { width: 92, textAlign: "right" },
    offer: { fontSize: 8, color: MUTED, marginTop: 2 },
    strike: { textDecoration: "line-through", color: MUTED, fontSize: 8 },
    totalBar: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, paddingHorizontal: 8 },
    totalText: { fontFamily: "Helvetica-Bold", fontSize: 12, color: "#ffffff" },
    economy: { fontSize: 9, color: MUTED, textAlign: "right", marginBottom: 6 },
    validity: { fontFamily: "Helvetica-Bold", marginTop: 4, marginBottom: 10 },
    note: { borderLeftWidth: 3, paddingLeft: 8, paddingVertical: 4, marginBottom: 10 },
    footer: { position: "absolute", left: 40, right: 40, bottom: 24, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 6, fontSize: 8, color: MUTED },
    footerRow: { flexDirection: "row", justifyContent: "space-between" },
})

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const quantity = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 4 })

export function QuoteDocument(props: QuoteDocumentProps) {
    const { codigo, geradaEm, empresaNome, filialNome, precosUf, clienteNome, clienteDocumento, contatoNome, itens, total, economia, validade, observacao, vendedor, brandColor, logo } = props
    const logoBox = logo ? fitImage(imageSize(logo.data), 180, 40) : null
    const vendedorLinha = [vendedor.nome, vendedor.telefone, vendedor.email].filter(Boolean).join(" · ")
    return (
        <Document title={`Cotação ${codigo}`} author={empresaNome} language="pt-BR">
            <Page size="A4" style={styles.page}>
                <View style={[styles.header, { borderBottomColor: brandColor }]}>
                    <View>
                        {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf/renderer (PDF), não é <img> do HTML */}
                        {logo && logoBox && <Image style={[styles.logo, logoBox]} src={{ data: logo.data, format: logo.format }} />}
                        <Text style={styles.company}>{empresaNome}</Text>
                        {filialNome ? <Text style={styles.muted}>{precosUf ? `Venda por ${filialNome} · preços de ${precosUf}` : filialNome}</Text> : null}
                    </View>
                    <View>
                        <Text style={[styles.title, { color: brandColor }]}>Cotação</Text>
                        <Text style={styles.code}>{codigo}</Text>
                        <Text style={[styles.muted, { textAlign: "right" }]}>{`Gerada em ${geradaEm}`}</Text>
                    </View>
                </View>
                <View style={styles.parties}>
                    <View style={styles.party}>
                        <Text style={styles.label}>Cliente</Text>
                        <Text style={styles.strong}>{clienteNome}</Text>
                        {clienteDocumento ? <Text style={styles.muted}>{clienteDocumento}</Text> : null}
                    </View>
                    <View style={styles.party}>
                        <Text style={styles.label}>Para</Text>
                        <Text style={styles.strong}>{contatoNome}</Text>
                    </View>
                </View>
                <View style={styles.table}>
                    <View style={[styles.headRow, { backgroundColor: brandColor }]} fixed>
                        <Text style={[styles.headText, styles.colItem]}>Item</Text>
                        <Text style={[styles.headText, styles.colQty]}>Qtd.</Text>
                        <Text style={[styles.headText, styles.colPrice]}>Preço unit.</Text>
                        <Text style={[styles.headText, styles.colSubtotal]}>Subtotal</Text>
                    </View>
                    {itens.map((item, index) => (
                        <View key={`${item.descricao}-${index}`} style={[styles.row, index % 2 === 1 ? { backgroundColor: ZEBRA } : {}]} wrap={false}>
                            <View style={styles.colItem}>
                                <Text>{item.descricao}</Text>
                                {item.ofertaNome ? <Text style={styles.offer}>{item.ofertaNome}</Text> : null}
                                {item.condicoes ? <Text style={styles.offer}>{`Ou parcelado (por unidade): ${item.condicoes}`}</Text> : null}
                            </View>
                            <Text style={styles.colQty}>{`${quantity(item.quantidade)} ${item.unidade}`}</Text>
                            <View style={styles.colPrice}>
                                {item.ofertaNome && item.precoTabela !== null && item.precoTabela > item.precoUnitario ? <Text style={styles.strike}>{brl(item.precoTabela)}</Text> : null}
                                <Text>{formatUnitPrice(item.precoUnitario)}</Text>
                            </View>
                            <Text style={styles.colSubtotal}>{brl(item.subtotal)}</Text>
                        </View>
                    ))}
                    <View style={[styles.totalBar, { backgroundColor: brandColor }]} wrap={false}>
                        <Text style={styles.totalText}>Total</Text>
                        <Text style={styles.totalText}>{brl(total)}</Text>
                    </View>
                </View>
                {economia > 0.009 ? <Text style={styles.economy}>{`Economia com ofertas: ${brl(economia)}`}</Text> : null}
                {validade ? <Text style={styles.validity}>{validade}</Text> : null}
                {observacao ? (
                    <View style={[styles.note, { borderLeftColor: brandColor }]} wrap={false}>
                        <Text style={styles.label}>Observação</Text>
                        <Text>{observacao}</Text>
                    </View>
                ) : null}
                <View style={styles.footer} fixed>
                    <Text>{QUOTE_FOOTER}</Text>
                    <View style={styles.footerRow}>
                        <Text>{vendedorLinha ? `${vendedorLinha} · ${empresaNome}` : empresaNome}</Text>
                        <Text render={({ pageNumber, totalPages }) => `${codigo} · Página ${pageNumber} de ${totalPages}`} />
                    </View>
                </View>
            </Page>
        </Document>
    )
}
