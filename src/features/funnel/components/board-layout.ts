import type { CSSProperties } from "react"

/**
 * Classes e medidas de leiaute do kanban (ZC-33), compartilhadas pelos componentes reais
 * (`FunnelBoard`, `FunnelColumn`), pela casca da tela (`FunnelView`) e pelo skeleton de
 * carregamento (`FunnelBoardSkeleton`): mudar aqui muda os três, e o carregamento continua com as
 * dimensões do resultado final (padrão `board-layout` do Opex).
 *
 * Contas: a coluna tem 340px de largura (cabe alça + ícone + nome + contagem + "+" + menu); o card
 * arrastado usa a largura interna da coluna (340 − 2×10 de padding − 2×1 de borda = 318). O quadro
 * tem piso de 520px (abaixo disso a coluna volta a ficar baixa) e teto de 880px para telas grandes —
 * as colunas esticam até a altura do quadro e os cards rolam por dentro.
 *
 * Card (ZC-46): faixas empilhadas com 8px entre elas e piso de 120px (nome + identificação + rodapé).
 * Card típico com cliente ≈ 200px: padding 2×12 + nome 18 + documento/cidade/telefone 3×16 + interesse
 * 20 + campanha 16 + rodapé 37 + 5 vãos de 8 ≈ 203. É a estimativa da virtualização (o `measureElement`
 * mede a altura real; campos personalizados e cotação fazem o card crescer). O esqueleto usa 160px, a
 * média entre o card sem cliente e o completo, para o carregamento não saltar.
 *
 * As medidas aparecem como literal nas classes porque o Tailwind não gera CSS para classe montada
 * com interpolação (`w-[${...}px]` não é encontrado pelo scanner); a largura dos overlays, que não
 * tem classe, sai das constantes em `kanbanColumnDragStyle`/`kanbanCardDragStyle` e os testes
 * garantem que classe e constante não se descolem.
 */

/** Largura da coluna do kanban, em px (fonte única, também usada pelos testes). */
export const KANBAN_COLUMN_WIDTH = 340

/** Largura do card no overlay de arraste: a área interna da coluna (sem padding nem borda). */
export const KANBAN_CARD_DRAG_WIDTH = KANBAN_COLUMN_WIDTH - 22

/** Altura estimada de um card (virtualização acima de 50 cards por coluna); a real é medida. */
export const KANBAN_CARD_ESTIMATE = 200

/** Card: faixas em coluna com 8px entre elas e piso de 120px (cresce com o conteúdo). */
export const KANBAN_CARD_CLASS = "flex min-h-[120px] flex-col gap-2"

/** Card no esqueleto de carregamento: a altura média do card real. */
export const KANBAN_CARD_SKELETON_CLASS = "h-[160px] rounded-md"

/** Altura mínima do quadro, em px, mesmo quando a casca não consegue informar a altura restante. */
export const KANBAN_BOARD_MIN_HEIGHT = 520

/** Raiz da tela: ocupa a altura da área de conteúdo da casca (`AppShell`). */
export const KANBAN_PAGE_CLASS = "flex flex-col gap-6 md:min-h-full"

/** Bloco do kanban (troca de visão): recebe a sobra de altura da raiz no desktop. */
export const KANBAN_VIEW_CLASS = "flex flex-col md:flex-1 md:basis-0"

/** Linha do quadro com os painéis laterais: o quadro ocupa a altura dela (`self-stretch`). */
export const KANBAN_ROW_CLASS = "flex flex-1 items-start gap-3"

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

/** Coluna no `DragOverlay`: mesmo acabamento da coluna real (a largura vem do estilo abaixo). */
export const KANBAN_COLUMN_DRAG_CLASS = "pointer-events-none rotate-1 rounded-md border border-t-4 bg-surface p-2.5 shadow-lg"

/** Card no `DragOverlay`: só o acabamento (a largura vem do estilo abaixo). */
export const KANBAN_CARD_DRAG_CLASS = "pointer-events-none rotate-1 scale-105"

/** Largura da coluna arrastada, da mesma constante da coluna real. */
export function kanbanColumnDragStyle(borderTopColor?: string): CSSProperties {
    return { width: KANBAN_COLUMN_WIDTH, borderTopColor }
}

/** Largura do card arrastado: a área interna da coluna, para não inchar com o conteúdo. */
export function kanbanCardDragStyle(): CSSProperties {
    return { width: KANBAN_CARD_DRAG_WIDTH }
}
