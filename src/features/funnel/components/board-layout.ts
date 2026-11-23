/**
 * Classes de leiaute do kanban (ZC-33), compartilhadas pelos componentes reais (`FunnelBoard`,
 * `FunnelColumn`) e pelo skeleton de carregamento (`FunnelBoardSkeleton`): mudar aqui muda os dois,
 * e o carregamento continua com as dimensões do resultado final (padrão `board-layout` do Opex).
 *
 * Contas: a coluna tem 340px de largura (cabe alça + ícone + nome + contagem + "+" + menu); o card
 * arrastado usa a largura interna da coluna (340 − 2×10 de padding − 2 de borda = 320). O quadro tem
 * piso de 520px (abaixo disso a coluna volta a ficar baixa) e teto de 880px para telas grandes — as
 * colunas esticam até a altura do quadro e os cards rolam por dentro.
 */

/** Largura da coluna do kanban, em px (também usada pelos testes como fonte única). */
export const KANBAN_COLUMN_WIDTH = 340

/** Largura do card no overlay de arraste: a área interna da coluna. */
export const KANBAN_CARD_DRAG_WIDTH = 320

/** Altura mínima do quadro, em px, mesmo quando a casca não consegue informar a altura restante. */
export const KANBAN_BOARD_MIN_HEIGHT = 520

/**
 * Área do quadro: ocupa a altura que sobra na página e rola para os lados. Sem `items-start`, as
 * colunas esticam e ficam todas com a MESMA altura; o `self-stretch` faz o quadro ocupar a altura da
 * linha mesmo com os painéis laterais alinhados ao topo; o "Nova coluna" acompanha.
 */
export const KANBAN_BOARD_CLASS = "flex min-h-[520px] max-h-[880px] min-w-0 flex-1 self-stretch items-stretch gap-3 overflow-x-auto pb-4"

/** Coluna: 340px de largura, altura herdada do quadro (stretch), sem altura própria. */
export const KANBAN_COLUMN_CLASS = "flex w-[340px] min-w-[340px] flex-col rounded-md border border-t-4 bg-muted/60 p-2.5 transition-colors"

/**
 * Área dos cards: consome o resto da coluna e rola por dentro, sem teto de altura próprio. O
 * estado vazio ocupa a área (`h-full`), mantendo o alvo de drop e a leitura.
 */
export const KANBAN_CARDS_CLASS = "min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5"

/** Botão "Nova coluna" no fim do quadro: mesma altura das colunas (item flex com stretch). */
export const KANBAN_NEW_COLUMN_CLASS =
    "flex w-[180px] min-w-[180px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-muted/30 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"

/** Coluna no `DragOverlay`: mesma largura e acabamento da coluna real. */
export const KANBAN_COLUMN_DRAG_CLASS = "pointer-events-none w-[340px] rotate-1 rounded-md border border-t-4 bg-surface p-2.5 shadow-lg"

/** Card no `DragOverlay`: largura interna da coluna, para não inchar com o conteúdo. */
export const KANBAN_CARD_DRAG_CLASS = "pointer-events-none w-[320px] rotate-1 scale-105"
