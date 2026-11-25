import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { KANBAN_BOARD_CLASS, KANBAN_CARD_SKELETON_CLASS, KANBAN_COLUMN_CLASS } from "../board-layout"

/** Colunas e cards fantasma do carregamento. */
const SKELETON_COLUMNS = 4
const SKELETON_CARDS = 3

/**
 * Carregamento do kanban do funil (ZC-33) com as MESMAS dimensões do quadro real
 * (`KANBAN_BOARD_CLASS`/`KANBAN_COLUMN_CLASS`): a coluna nasce na largura e na altura do resultado,
 * sem saltar quando os dados chegam (padrão `TasksSkeleton` do Opex).
 */
export function FunnelBoardSkeleton() {
    return (
        <div className={cn(KANBAN_BOARD_CLASS, "overflow-x-hidden")} aria-busy="true" aria-label="Carregando o funil" data-testid="funnel-board-skeleton">
            {Array.from({ length: SKELETON_COLUMNS }, (_, index) => (
                <div key={index} className={cn(KANBAN_COLUMN_CLASS, "overflow-hidden")} data-testid="funnel-column-skeleton">
                    <div className="mb-2 flex items-center justify-between gap-1 border-b pb-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                            <Skeleton className="h-4 w-4 rounded-sm" />
                            <Skeleton className="h-3 w-24" />
                        </div>
                        <Skeleton className="h-5 w-8 rounded-sm" />
                    </div>
                    <div className="min-h-0 flex-1 space-y-2 overflow-hidden">
                        {Array.from({ length: SKELETON_CARDS }, (_, card) => (
                            <Skeleton key={card} className={KANBAN_CARD_SKELETON_CLASS} data-testid="funnel-card-skeleton" />
                        ))}
                    </div>
                </div>
            ))}
        </div>
    )
}
