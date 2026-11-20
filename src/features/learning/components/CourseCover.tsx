import { Icon } from "@/components/zaturno/icons/icon"
import { cn } from "@/lib/utils"

interface CourseCoverProps {
    url: string | null
    className?: string
    /** Texto no canto (ex.: a duração da aula). */
    badge?: string
}

/** Capa 16:9 do curso ou da aula; sem imagem, uma capa neutra. */
export function CourseCover({ url, className, badge }: CourseCoverProps) {
    return (
        <div className={cn("relative aspect-video w-24 shrink-0 overflow-hidden rounded-md bg-neutral-subtle", className)}>
            {url ? (
                // eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage, sem otimização do Next
                <img src={url} alt="" className="size-full object-cover" />
            ) : (
                <span className="flex size-full items-center justify-center text-subtle">
                    <Icon name="image" size="lg" />
                </span>
            )}
            {badge && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-xs font-medium text-white">{badge}</span>}
        </div>
    )
}
