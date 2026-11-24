import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { inGender, type CategoryArticle } from "../constants"
import type { ProposalItemDto } from "../types"
import { brl, documentTitle, proposalBlocks, type ProposalVariables } from "../utils/proposal-text"
import { fitImage, imageSize } from "./image-size"
import { formatUnitPrice } from "@/features/products/price-label"
import { PDF_CONTENT_WIDTH, PDF_INK, PDF_LINE, PDF_MUTED, PDF_ZEBRA } from "@/lib/pdf/base-styles"

/**
 * Documento PDF da proposta (RF-019), gerado no servidor com `@react-pdf/renderer`: imagem do topo
 * do modelo (no canto superior esquerdo, altura máxima de 68 pt e proporção original), título da
 * categoria com número, versão e emissão, texto do modelo com as variáveis, tabela de
 * itens (oferta e preço de tabela quando houver), total na cor da marca da empresa e rodapé fixo
 * em todas as páginas com empresa, filial, validade e paginação. O texto passa pela mesma função da
 * prévia da tela (`proposalBlocks`), então o que o vendedor vê é o que o cliente recebe.
 */

export interface ProposalDocumentProps {
    numero: string
    versao: number
    /** Título da categoria no singular ("Proposta", "Orçamento"). */
    titulo: string
    /** Artigo da categoria ("Válida"/"Válido"). */
    artigo?: CategoryArticle
    texto: string
    variaveis: ProposalVariables
    itens: ProposalItemDto[]
    total: number
    economia: number
    empresaNome: string
    filialNome: string
    /** Cor da marca da empresa (hex validado em `pdfBrandColor`). */
    brandColor: string
    imagem: { data: Buffer; format: "png" | "jpg" } | null
}

const INK = PDF_INK
const MUTED = PDF_MUTED
const LINE = PDF_LINE
const ZEBRA = PDF_ZEBRA

const styles = StyleSheet.create({
    page: { paddingTop: 0, paddingBottom: 64, paddingHorizontal: 0, fontFamily: "Helvetica", fontSize: 10, color: INK, lineHeight: 1.45 },
    body: { paddingHorizontal: 40, paddingTop: 28 },
    cover: { alignSelf: "flex-start", objectFit: "contain", marginBottom: 14 },
    heading: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 2, paddingBottom: 8, marginBottom: 16 },
    title: { fontFamily: "Helvetica-Bold", fontSize: 15 },
    subtitle: { color: MUTED, fontSize: 9, marginTop: 2 },
    issued: { color: MUTED, fontSize: 9, textAlign: "right" },
    paragraph: { marginBottom: 10 },
    table: { marginTop: 4, marginBottom: 14, borderWidth: 1, borderColor: LINE, borderRadius: 3 },
    row: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: LINE },
    headRow: { flexDirection: "row", paddingVertical: 6, paddingHorizontal: 8 },
    headText: { fontFamily: "Helvetica-Bold", fontSize: 8, color: "#ffffff", textTransform: "uppercase" },
    colItem: { flex: 1, paddingRight: 8 },
    colQty: { width: 56, textAlign: "right" },
    colPrice: { width: 92, textAlign: "right" },
    colSubtotal: { width: 92, textAlign: "right" },
    offer: { fontSize: 8, color: MUTED, marginTop: 2 },
    strike: { textDecoration: "line-through", color: MUTED, fontSize: 8 },
    totalBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, paddingHorizontal: 8 },
    totalText: { fontFamily: "Helvetica-Bold", fontSize: 12, color: "#ffffff" },
    economy: { fontSize: 9, color: MUTED, textAlign: "right", marginTop: -8, marginBottom: 12 },
    footer: { position: "absolute", left: 40, right: 40, bottom: 24, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: LINE, paddingTop: 6, fontSize: 8, color: MUTED },
})

/** Imagem do topo: até 40% da faixa antiga (170 pt), na largura útil da página A4 (595 − 2 × 40). */
export const COVER_MAX_HEIGHT = 68
const CONTENT_WIDTH = PDF_CONTENT_WIDTH

const quantity = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 4 })

function ItemsTable({ itens, total, economia, brandColor }: Pick<ProposalDocumentProps, "itens" | "total" | "economia" | "brandColor">) {
    return (
        <View>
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
                            {item.ofertaNome && <Text style={styles.offer}>{item.ofertaNome}</Text>}
                            {item.condicoes ? <Text style={styles.offer}>{`Ou parcelado (por unidade): ${item.condicoes}`}</Text> : null}
                        </View>
                        <Text style={styles.colQty}>{`${quantity(item.quantidade)} ${item.unidade}`}</Text>
                        <View style={styles.colPrice}>
                            {item.precoTabela !== null && item.precoTabela > item.precoUnitario && <Text style={styles.strike}>{brl(item.precoTabela)}</Text>}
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
            {economia > 0.009 && <Text style={styles.economy}>{`Economia com ofertas: ${brl(economia)}`}</Text>}
        </View>
    )
}

export function ProposalDocument({ numero, versao, titulo, artigo = "a", texto, variaveis, itens, total, economia, empresaNome, filialNome, brandColor, imagem }: ProposalDocumentProps) {
    const blocks = proposalBlocks(texto, variaveis)
    const place = filialNome ? `${empresaNome} · ${filialNome}` : empresaNome
    const cover = imagem ? fitImage(imageSize(imagem.data), CONTENT_WIDTH, COVER_MAX_HEIGHT) : null
    return (
        <Document title={documentTitle(titulo, numero, versao)} author={empresaNome} language="pt-BR">
            <Page size="A4" style={styles.page}>
                <View style={styles.body}>
                    {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf/renderer (PDF), não é <img> do HTML */}
                    {imagem && cover && <Image style={[styles.cover, cover]} src={{ data: imagem.data, format: imagem.format }} />}
                    <View style={[styles.heading, { borderBottomColor: brandColor }]}>
                        <View>
                            <Text style={styles.title}>{`${titulo} nº ${numero}`}</Text>
                            <Text style={styles.subtitle}>{`Versão ${versao} · ${place}`}</Text>
                        </View>
                        <Text style={styles.issued}>{`Emitida em ${variaveis.data ?? ""}`}</Text>
                    </View>
                    {blocks.map((block, index) =>
                        block.kind === "items" ? (
                            <ItemsTable key={`itens-${index}`} itens={itens} total={total} economia={economia} brandColor={brandColor} />
                        ) : (
                            <Text key={`p-${index}`} style={styles.paragraph}>
                                {block.lines.join("\n")}
                            </Text>
                        ),
                    )}
                </View>
                <View style={styles.footer} fixed>
                    <Text>{`${place} · ${inGender("Válida", artigo)} até ${variaveis.validade ?? ""}`}</Text>
                    <Text render={({ pageNumber, totalPages }) => `${titulo} ${numero} v${versao} · Página ${pageNumber} de ${totalPages}`} />
                </View>
            </Page>
        </Document>
    )
}
