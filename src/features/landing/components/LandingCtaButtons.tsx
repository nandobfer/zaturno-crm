import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { AUTH_SUBMIT_STYLE } from "@/features/auth/components/auth-styles"
import { cn } from "@/lib/utils"
import type { LandingCtas } from "../utils/landing-cta"

/**
 * Botões de acordo com a sessão (`landingCtas`): o principal no neon com o degradê da entrada; "Entrar" ao lado, só
 * para quem não entrou. `stack` empilha em largura total (celular e menu).
 */
export function LandingCtaButtons({ ctas, size = "lg", stack = false, onNavigate, className }: { ctas: LandingCtas; size?: "md" | "lg"; stack?: boolean; onNavigate?: () => void; className?: string }) {
    return (
        <div className={cn("flex gap-150", stack ? "flex-col" : "flex-col sm:flex-row sm:flex-wrap", className)}>
            <Button asChild appearance="primary" size={size} iconAfter="arrow-right" fullWidth={stack} style={AUTH_SUBMIT_STYLE} className="not-disabled:hover:brightness-110">
                <Link href={ctas.primary.href} onClick={onNavigate}>
                    {ctas.primary.label}
                </Link>
            </Button>
            {ctas.secondary && (
                <Button asChild size={size} fullWidth={stack}>
                    <Link href={ctas.secondary.href} onClick={onNavigate}>
                        {ctas.secondary.label}
                    </Link>
                </Button>
            )}
        </div>
    )
}
