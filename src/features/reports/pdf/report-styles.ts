import { StyleSheet } from "@react-pdf/renderer"
import { PDF_FONT, PDF_FONT_BOLD, PDF_INK, PDF_LINE, PDF_MARGIN_X, PDF_MUTED } from "@/lib/pdf/base-styles"

/** Estilos do relatório em PDF (ZC-30), na mesma base da proposta (neutros, fonte, margens e rodapé). */

/** Espaço do cabeçalho compacto das páginas seguintes. */
export const PAGE_TOP = 64
export const LOGO_BOX = { width: 180, height: 40 }
export const ZATURNO_BOX = { width: 110, height: 24 }
export const ZATURNO_SMALL_BOX = { width: 72, height: 14 }
export const COMPANY_SMALL_BOX = { width: 90, height: 18 }

export const reportStyles = StyleSheet.create({
    page: { paddingTop: PAGE_TOP, paddingBottom: 64, paddingHorizontal: PDF_MARGIN_X, fontFamily: PDF_FONT, fontSize: 9.5, color: PDF_INK, lineHeight: 1.4 },
    cover: { marginTop: -PAGE_TOP + 24, marginBottom: 14, objectFit: "cover", borderRadius: 3 },
    firstPageTop: { marginTop: -PAGE_TOP + 28 },
    brandRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
    companyName: { fontFamily: PDF_FONT_BOLD, fontSize: 16 },
    zaturnoText: { fontFamily: PDF_FONT_BOLD, fontSize: 11, color: PDF_MUTED },
    heading: { borderBottomWidth: 2, paddingBottom: 8, marginBottom: 14 },
    title: { fontFamily: PDF_FONT_BOLD, fontSize: 17 },
    meta: { color: PDF_MUTED, fontSize: 8.5, marginTop: 2 },
    metaLabel: { fontFamily: PDF_FONT_BOLD, color: PDF_INK },
    compactHeader: { position: "absolute", top: 22, left: PDF_MARGIN_X, right: PDF_MARGIN_X, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, paddingBottom: 5 },
    compactTitle: { fontSize: 8, color: PDF_MUTED, maxWidth: 260, textAlign: "center" },
    sectionTitle: { fontFamily: PDF_FONT_BOLD, fontSize: 11, marginBottom: 6, marginTop: 6 },
    section: { marginBottom: 12 },
    cards: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3 },
    card: { width: "25%", paddingHorizontal: 3, marginBottom: 6 },
    cardBox: { borderWidth: 1, borderColor: PDF_LINE, borderRadius: 3, paddingVertical: 6, paddingHorizontal: 7, borderLeftWidth: 3 },
    cardLabel: { fontSize: 7.5, color: PDF_MUTED, textTransform: "uppercase" },
    cardValue: { fontFamily: PDF_FONT_BOLD, fontSize: 12.5, marginTop: 2 },
    cardHint: { fontSize: 7.5, color: PDF_MUTED, marginTop: 1 },
    table: { borderWidth: 1, borderColor: PDF_LINE, borderRadius: 3 },
    headRow: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 6 },
    headText: { fontFamily: PDF_FONT_BOLD, fontSize: 7.5, color: "#ffffff", textTransform: "uppercase" },
    row: { flexDirection: "row", paddingVertical: 4, paddingHorizontal: 6, borderTopWidth: 1, borderTopColor: PDF_LINE },
    totalRow: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 6 },
    totalText: { fontFamily: PDF_FONT_BOLD, color: "#ffffff" },
    cell: { paddingRight: 4 },
    empty: { color: PDF_MUTED, paddingVertical: 6, paddingHorizontal: 6 },
    note: { fontSize: 8, color: PDF_MUTED, marginTop: 3 },
    paragraph: { marginBottom: 4 },
    footer: { position: "absolute", left: PDF_MARGIN_X, right: PDF_MARGIN_X, bottom: 24, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 6, fontSize: 7.5, color: PDF_MUTED },
    footerLeft: { maxWidth: 380 },
})
