import { Document, Image, Page, Text, View } from "@react-pdf/renderer"
import { PDF_CONTENT_WIDTH } from "@/lib/pdf/base-styles"
import { fitImage } from "@/features/proposals/pdf/image-size"
import type { ReportBranding, ReportImage, ReportMeta, ReportModel } from "../types"
import { formatDateTimeBr } from "../utils/format"
import { COMPANY_SMALL_BOX, LOGO_BOX, reportStyles as styles, ZATURNO_BOX, ZATURNO_SMALL_BOX } from "./report-styles"
import { ReportSectionView } from "./ReportSections"

/**
 * Relatório em PDF do Agente Assistente e do MCP (ZC-30), com a identidade do produto, na mesma base visual da
 * proposta (Helvetica, neutros, rodapé fixo com paginação):
 *
 * - primeira página: capa da empresa (3:1, enquadramento do hub), logo da empresa (sem logo, o nome em destaque na
 *   cor do tema) e o logo com nome do Zaturno; título com fio, período, filtros, quem gerou e o pedido;
 * - páginas seguintes: cabeçalho compacto com os dois logos e o título;
 * - cores do TEMA DA EMPRESA (cabeçalho das tabelas, cartões, títulos) e a secundária no fio e no total.
 */

export interface ReportDocumentProps {
    model: ReportModel
    branding: ReportBranding
    meta: ReportMeta
}

export const PERSONALIZADO_NOTE = "Montado pelo assistente com dados consultados na conversa"

function Logo({ image, box }: { image: ReportImage; box: { width: number; height: number } }) {
    const size = fitImage(image, box.width, box.height)
    // eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf/renderer (PDF), não é <img> do HTML
    return <Image style={size} src={{ data: image.data, format: image.format }} />
}

function CompanyMark({ branding, small }: { branding: ReportBranding; small?: boolean }) {
    if (branding.logoEmpresa) return <Logo image={branding.logoEmpresa} box={small ? COMPANY_SMALL_BOX : LOGO_BOX} />
    return <Text style={[styles.companyName, { color: branding.corPrimaria }, small ? { fontSize: 9 } : {}]}>{branding.empresaNome}</Text>
}

function ZaturnoMark({ branding, small }: { branding: ReportBranding; small?: boolean }) {
    if (branding.logoZaturno) return <Logo image={branding.logoZaturno} box={small ? ZATURNO_SMALL_BOX : ZATURNO_BOX} />
    return <Text style={[styles.zaturnoText, small ? { fontSize: 8 } : {}]}>Zaturno</Text>
}

export function ReportDocument({ model, branding, meta }: ReportDocumentProps) {
    const colors = { corPrimaria: branding.corPrimaria, corSecundaria: branding.corSecundaria }
    const personalizado = model.tipo === "personalizado"
    const footer = `${branding.empresaNome} · Gerado pelo Zaturno${personalizado ? ` · ${PERSONALIZADO_NOTE}` : ""}`
    return (
        <Document title={model.titulo} author={branding.empresaNome} creator="Zaturno" producer="Zaturno" language="pt-BR">
            <Page size="A4" style={styles.page}>
                <View
                    fixed
                    render={({ pageNumber }) =>
                        pageNumber > 1 ? (
                            <View style={[styles.compactHeader, { borderBottomColor: branding.corPrimaria }]}>
                                <CompanyMark branding={branding} small />
                                <Text style={styles.compactTitle}>{model.titulo}</Text>
                                <ZaturnoMark branding={branding} small />
                            </View>
                        ) : null
                    }
                />
                {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf/renderer (PDF), não é <img> do HTML */}
                {branding.capa && <Image style={[styles.cover, { width: PDF_CONTENT_WIDTH, height: PDF_CONTENT_WIDTH / 3 }]} src={{ data: branding.capa.data, format: branding.capa.format }} />}
                <View style={branding.capa ? {} : styles.firstPageTop}>
                    <View style={styles.brandRow}>
                        <CompanyMark branding={branding} />
                        <ZaturnoMark branding={branding} />
                    </View>
                    <View style={[styles.heading, { borderBottomColor: branding.corSecundaria }]}>
                        <Text style={styles.title}>{model.titulo}</Text>
                        {model.periodo && (
                            <Text style={styles.meta}>
                                <Text style={styles.metaLabel}>Período: </Text>
                                {model.periodo}
                            </Text>
                        )}
                        {model.filtros.map((filter) => (
                            <Text key={filter.rotulo} style={styles.meta}>
                                <Text style={styles.metaLabel}>{`${filter.rotulo}: `}</Text>
                                {filter.valor}
                            </Text>
                        ))}
                        <Text style={styles.meta}>{`Gerado em ${formatDateTimeBr(meta.geradoEm)} (Brasília) por ${meta.geradoPor}`}</Text>
                        {meta.pedido && <Text style={styles.meta}>{`Pedido: “${meta.pedido}”`}</Text>}
                    </View>
                </View>
                {model.secoes.map((section, index) => (
                    <ReportSectionView key={`s-${index}`} section={section} colors={colors} />
                ))}
                <View style={[styles.footer, { borderTopColor: branding.corPrimaria }]} fixed>
                    <Text style={styles.footerLeft}>{footer}</Text>
                    <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
                </View>
            </Page>
        </Document>
    )
}
