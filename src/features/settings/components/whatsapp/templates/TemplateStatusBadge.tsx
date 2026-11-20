import { cn } from "@/lib/utils"
import type { TemplateStatusDto } from "../../../types"
import { TEMPLATE_STATUS_LABEL, TEMPLATE_STATUS_TONE } from "../../../utils/template-format"

export function TemplateStatusBadge({ status, className }: { status: TemplateStatusDto; className?: string }) {
    return (
        <span
            data-status={status}
            className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none", TEMPLATE_STATUS_TONE[status], className)}
        >
            {TEMPLATE_STATUS_LABEL[status]}
        </span>
    )
}
