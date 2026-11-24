/**
 * Grades de formulário (regra de layout: campos ocupam TODA a largura disponível).
 * Dois campos dividem a linha; o último de uma quantidade ímpar — inclusive quando outro campo
 * some por condição — ocupa a linha inteira, em vez de deixar meia linha vazia. Abaixo de `sm`,
 * um campo por linha.
 *
 * O `grid-cols-1` declara a coluna única como `minmax(0, 1fr)` já no celular: a coluna implícita
 * (`auto`) nunca fica menor que o `min-content`, então um texto longo alargaria a grade — e o
 * diálogo em volta. A partir de `sm`, o `grid-cols-2` do Tailwind 4 já usa `minmax(0, 1fr)`.
 */
const LAST_ODD_FULL_ROW = "sm:[&>*:last-child:nth-child(odd)]:col-span-2"

/** Espaçamento padrão dos formulários (cards e diálogos). */
export const FORM_GRID = `grid grid-cols-1 gap-4 sm:grid-cols-2 ${LAST_ODD_FULL_ROW}`

/** Espaçamento compacto (listas dinâmicas de campos, ex.: variáveis, parâmetros). */
export const FORM_GRID_COMPACT = `grid grid-cols-1 gap-3 sm:grid-cols-2 ${LAST_ODD_FULL_ROW}`

/** Espaçamento amplo (páginas de configuração, ex.: integrações). */
export const FORM_GRID_WIDE = `grid grid-cols-1 gap-5 sm:grid-cols-2 ${LAST_ODD_FULL_ROW}`

/**
 * Três campos curtos dividindo a mesma linha (ex.: SKU | Unidade | Preço). Use só quando a linha
 * tem exatamente 3 campos — com outra quantidade, prefira `FORM_GRID`.
 */
export const FORM_GRID_3 = "grid grid-cols-1 gap-4 sm:grid-cols-3"
