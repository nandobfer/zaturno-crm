/**
 * Base visual comum dos PDFs do produto (proposta, cotação e relatórios do assistente): os neutros, a fonte e as
 * medidas da página A4. A cor de marca nunca entra aqui — vem do tema da empresa em cada documento.
 */

/** Texto principal. */
export const PDF_INK = "#1f2329"
/** Texto secundário (subtítulos, rodapé, observações). */
export const PDF_MUTED = "#5f6670"
/** Bordas e fios. */
export const PDF_LINE = "#d9dce1"
/** Faixa alternada das tabelas. */
export const PDF_ZEBRA = "#f5f6f8"

export const PDF_FONT = "Helvetica"
export const PDF_FONT_BOLD = "Helvetica-Bold"

/** Margem lateral e largura útil da página A4 (595 − 2 × 40). */
export const PDF_MARGIN_X = 40
export const PDF_CONTENT_WIDTH = 515
