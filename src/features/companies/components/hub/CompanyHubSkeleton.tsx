import { Skeleton } from "@/components/zaturno/skeleton"

/** Carregamento do hub na administração (#12): a grade de cartões com o mesmo leiaute (1/2/3 colunas). */
export function CompanyHubSkeleton({ cards = 6 }: { cards?: number }) {
    return (
        <div role="status" aria-busy="true" aria-label="Carregando empresas" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: cards }).map((_, index) => (
                <div key={index} data-testid="company-card-skeleton" className="flex flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
                    <Skeleton shape="rect" height="auto" className="aspect-[3/1] rounded-none" />
                    <div className="flex flex-col gap-3 px-4 pb-4 pt-6">
                        <Skeleton width="60%" />
                        <Skeleton width="85%" />
                        <Skeleton width="40%" />
                        <Skeleton shape="rect" height="2.25rem" />
                    </div>
                </div>
            ))}
        </div>
    )
}
