import { Text, View } from "@react-pdf/renderer"
import { TREND_LABEL } from "@/features/dashboard/utils/trend"
import { PDF_ZEBRA } from "@/lib/pdf/base-styles"
import type { ReportFormat } from "../constants"
import type { ReportIndicator, ReportSection } from "../types"
import { formatReportValue, indicatorText } from "../utils/format"
import { reportStyles as styles } from "./report-styles"

/** Seções do relatório: indicadores em cartões, tabelas com cabeçalho na cor da marca e total, e texto. */

interface Colors {
    corPrimaria: string
    corSecundaria: string
}

const alignOf = (formato: ReportFormat) => (formato === "texto" ? "left" : "right")

function IndicatorCard({ item, cor }: { item: ReportIndicator; cor: string }) {
    const hint = item.anterior !== undefined && item.anterior !== null ? `Antes: ${indicatorText(item.anterior, item.formato)}${item.tendencia ? ` · ${TREND_LABEL[item.tendencia]}` : ""}` : null
    return (
        <View style={styles.card} wrap={false}>
            <View style={[styles.cardBox, { borderLeftColor: cor }]}>
                <Text style={styles.cardLabel}>{item.rotulo}</Text>
                <Text style={styles.cardValue}>{indicatorText(item.valor, item.formato)}</Text>
                {hint && <Text style={styles.cardHint}>{hint}</Text>}
            </View>
        </View>
    )
}

function TableView({ section, colors }: { section: Extract<ReportSection, { tipo: "tabela" }>; colors: Colors }) {
    const flex = (index: number) => ({ flex: index === 0 && section.colunas[0]?.formato === "texto" ? 2 : 1 })
    return (
        <View>
            <View style={styles.table}>
                <View style={[styles.headRow, { backgroundColor: colors.corPrimaria }]} fixed>
                    {section.colunas.map((column, index) => (
                        <Text key={`h-${index}`} style={[styles.headText, styles.cell, flex(index), { textAlign: alignOf(column.formato) }]}>
                            {column.rotulo}
                        </Text>
                    ))}
                </View>
                {section.linhas.length === 0 && <Text style={styles.empty}>Sem dados para este recorte.</Text>}
                {section.linhas.map((row, rowIndex) => (
                    <View key={`r-${rowIndex}`} style={[styles.row, rowIndex % 2 === 1 ? { backgroundColor: PDF_ZEBRA } : {}]} wrap={false}>
                        {section.colunas.map((column, index) => (
                            <Text key={`c-${index}`} style={[styles.cell, flex(index), { textAlign: alignOf(column.formato) }]}>
                                {formatReportValue(row[index] ?? null, section.formatos?.[rowIndex]?.[index] ?? column.formato)}
                            </Text>
                        ))}
                    </View>
                ))}
                {section.total && (
                    <View style={[styles.totalRow, { backgroundColor: colors.corSecundaria }]} wrap={false}>
                        {section.colunas.map((column, index) => (
                            <Text key={`t-${index}`} style={[styles.totalText, styles.cell, flex(index), { textAlign: alignOf(column.formato) }]}>
                                {section.total![index] === null ? "" : formatReportValue(section.total![index] ?? null, column.formato)}
                            </Text>
                        ))}
                    </View>
                )}
            </View>
            {section.observacao && <Text style={styles.note}>{section.observacao}</Text>}
        </View>
    )
}

export function ReportSectionView({ section, colors }: { section: ReportSection; colors: Colors }) {
    const title = section.titulo
    return (
        <View style={styles.section}>
            {title && (
                <Text style={[styles.sectionTitle, { color: colors.corPrimaria }]} minPresenceAhead={40}>
                    {title}
                </Text>
            )}
            {section.tipo === "indicadores" && (
                <View style={styles.cards}>
                    {section.itens.map((item, index) => (
                        <IndicatorCard key={`i-${index}`} item={item} cor={colors.corPrimaria} />
                    ))}
                </View>
            )}
            {section.tipo === "tabela" && <TableView section={section} colors={colors} />}
            {section.tipo === "texto" &&
                section.texto.split(/\n{2,}/).map((paragraph, index) => (
                    <Text key={`p-${index}`} style={styles.paragraph}>
                        {paragraph}
                    </Text>
                ))}
        </View>
    )
}
