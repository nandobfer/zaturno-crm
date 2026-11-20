import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/zaturno/utils"

interface CadastroTableSkeletonProps {
    columns?: number
    rows?: number
    className?: string
}

export function CadastroTableSkeleton({ columns = 5, rows = 8, className }: CadastroTableSkeletonProps) {
    return (
        <div className={cn("w-full", className)}>
            <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                    <thead>
                        <tr className="border-b border-default">
                            {Array.from({ length: columns }).map((_, i) => (
                                <th key={i} className="p-150 text-left">
                                    <Skeleton width="6rem" />
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rows }).map((_, i) => (
                            <tr key={i} className="border-b border-default">
                                {Array.from({ length: columns }).map((_, j) => (
                                    <td key={j} className="p-150">
                                        <div className="flex items-center gap-100">
                                            {j === 0 && <Skeleton shape="circle" height="1.5rem" />}
                                            <Skeleton width={j === 0 ? "8rem" : j === columns - 1 ? "2rem" : "6rem"} className={cn("h-3", j === columns - 1 && "ml-auto")} />
                                        </div>
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
