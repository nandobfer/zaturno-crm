import { TrendingUp, Users } from "lucide-react"

/**
 * Painel/dashboard neon no centro da arte da entrada: cartão inclinado com a coluna de indicadores, o gráfico de
 * linhas e as barras. Decorativo (sem números de verdade).
 */

const LINE = "M0 92 C 40 80, 60 96, 95 70 S 150 40, 190 58 S 250 30, 290 14"
const AREA = `${LINE} L 290 120 L 0 120 Z`
const BARS = [38, 62, 46, 80, 58, 92, 70, 100]

const surface = "color-mix(in oklab, var(--zaturno-painel) 70%, transparent)"
const border = "color-mix(in oklab, var(--zaturno-destaque) 28%, transparent)"

function Stat({ width }: { width: string }) {
    return (
        <div className="space-y-1.5">
            <span className="block h-1.5 rounded-full bg-[color-mix(in_oklab,var(--zaturno-destaque)_30%,transparent)]" style={{ width }} />
            <span className="block h-2.5 w-3/4 rounded-full bg-[color-mix(in_oklab,white_70%,transparent)]" />
        </div>
    )
}

export function HeroDashboard() {
    return (
        <div
            className="absolute left-[18%] top-[29%] w-[66%] rounded-2xl border p-[3%] shadow-2xl backdrop-blur-sm [transform:perspective(1400px)_rotateY(-14deg)_rotateX(6deg)]"
            style={{ background: surface, borderColor: border, boxShadow: "0 0 60px color-mix(in oklab, var(--zaturno-destaque) 18%, transparent)" }}
            data-testid="auth-hero-dashboard"
        >
            <div className="mb-[4%] flex items-center gap-2">
                <span className="size-2 rounded-full bg-[var(--zaturno-destaque)]" />
                <span className="h-2 w-1/4 rounded-full bg-[color-mix(in_oklab,white_55%,transparent)]" />
                <span className="ml-auto h-2 w-[12%] rounded-full bg-[color-mix(in_oklab,var(--zaturno-destaque)_45%,transparent)]" />
            </div>
            <div className="grid grid-cols-[30%_1fr] gap-[4%]">
                <div className="space-y-4 rounded-xl border p-3" style={{ borderColor: border }}>
                    <span className="flex size-10 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--zaturno-destaque)_22%,transparent)] text-[var(--zaturno-destaque)] [filter:drop-shadow(0_0_6px_var(--zaturno-destaque))]">
                        <Users className="size-6" strokeWidth={2.4} />
                    </span>
                    <Stat width="60%" />
                    <Stat width="45%" />
                </div>
                <div className="rounded-xl border p-3" style={{ borderColor: border }}>
                    <div className="mb-2 flex items-center gap-2 text-[var(--zaturno-destaque)]">
                        <TrendingUp className="size-4" />
                        <span className="h-1.5 w-1/3 rounded-full bg-[color-mix(in_oklab,white_45%,transparent)]" />
                    </div>
                    <svg viewBox="0 0 290 120" className="h-auto w-full">
                        <defs>
                            <linearGradient id="auth-line-area" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--zaturno-destaque)" stopOpacity="0.35" />
                                <stop offset="100%" stopColor="var(--zaturno-destaque)" stopOpacity="0" />
                            </linearGradient>
                        </defs>
                        <path d={AREA} fill="url(#auth-line-area)" />
                        <path d={LINE} fill="none" stroke="var(--zaturno-destaque)" strokeWidth="4" strokeLinecap="round" style={{ filter: "drop-shadow(0 0 6px var(--zaturno-destaque))" }} />
                    </svg>
                </div>
            </div>
            <div className="mt-[4%] flex h-[4.5rem] items-end gap-[3%] rounded-xl border px-3 pb-2 pt-3" style={{ borderColor: border }}>
                {BARS.map((height, index) => (
                    <span
                        key={index}
                        className="flex-1 rounded-t-sm"
                        style={{ height: `${height}%`, background: `color-mix(in oklab, var(--zaturno-destaque) ${index % 2 ? 55 : 28}%, transparent)` }}
                    />
                ))}
            </div>
        </div>
    )
}
