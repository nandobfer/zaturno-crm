import { Skeleton } from "@/components/zaturno/skeleton"

/** Carregando: esqueleto do cabeçalho, do resumo e da lista. */
export function ClientPageSkeleton() {
    return (
        <div className="space-y-4" aria-busy="true" aria-label="Carregando cliente">
            <Skeleton width="10rem" />
            <Skeleton shape="rect" width="50%" height="2rem" />
            <Skeleton width="33%" />
            <Skeleton shape="rect" width="18rem" height="2.5rem" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} shape="rect" height="5rem" />
                ))}
            </div>
            <Skeleton shape="rect" height="10rem" />
        </div>
    )
}
