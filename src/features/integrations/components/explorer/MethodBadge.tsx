import { cn } from "@/lib/utils"
import type { HttpMethod } from "../../openapi/types"

const METHOD_STYLES: Record<HttpMethod, string> = {
    get: "bg-success text-success",
    post: "bg-information text-information",
    put: "bg-warning text-warning",
    patch: "bg-discovery text-discovery",
    delete: "bg-danger text-danger",
    head: "bg-neutral text-default",
    options: "bg-neutral text-default",
}

export function MethodBadge({ method, className }: { method: HttpMethod; className?: string }) {
    return (
        <span
            className={cn(
                "inline-flex w-16 shrink-0 justify-center rounded px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide",
                METHOD_STYLES[method],
                className,
            )}
        >
            {method}
        </span>
    )
}

/** Cor do status HTTP da resposta. */
export function statusTone(status: number): string {
    if (status >= 500) return "bg-danger text-danger"
    if (status >= 400) return "bg-warning text-warning"
    if (status >= 300) return "bg-neutral text-default"
    return "bg-success text-success"
}
