import { Package } from "lucide-react"
import { cn } from "@/lib/utils"

/** Miniatura da imagem do produto (URL assinada do S3) ou o ícone de produto. */
export function ProductThumb({ url, className, iconClassName }: { url: string | null; className?: string; iconClassName?: string }) {
    return (
        <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded border bg-muted/40", className)}>
            {url ? (
                // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage, sem domínio fixo para o next/image
                <img src={url} alt="" className="h-full w-full object-contain" loading="lazy" />
            ) : (
                <Package className={cn("h-4 w-4 text-muted-foreground", iconClassName)} aria-hidden />
            )}
        </span>
    )
}
