/**
 * Globo verde na base da arte da entrada (SVG puro, decorativo): preenchimento, meridianos, paralelos e a borda
 * brilhante. Coordenadas no espaço 920 × 900 da coluna direita da referência. A rede de nós por cima dele é o
 * `HeroParticles` (tsParticles).
 */

/** Paralelos e meridianos do globo (centro e raio no mesmo espaço). */
const GLOBE = { cx: 700, cy: 1380, r: 760 }

export function HeroGlobe() {
    const { cx, cy, r } = GLOBE
    return (
        <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 920 900" preserveAspectRatio="xMidYMid slice" data-testid="auth-hero-globe">
            <defs>
                <radialGradient id="auth-globe-fill" cx="50%" cy="0%" r="70%">
                    <stop offset="0%" stopColor="var(--zaturno-destaque)" stopOpacity="0.14" />
                    <stop offset="45%" stopColor="var(--zaturno-painel-brilho)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--zaturno-painel)" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="auth-globe-rim" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="var(--zaturno-destaque)" stopOpacity="0.2" />
                    <stop offset="45%" stopColor="var(--zaturno-destaque)" stopOpacity="1" />
                    <stop offset="100%" stopColor="var(--zaturno-destaque)" stopOpacity="0.15" />
                </linearGradient>
                <filter id="auth-rim-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="14" result="blur" />
                    <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                    </feMerge>
                </filter>
            </defs>

            <circle cx={cx} cy={cy} r={r} fill="url(#auth-globe-fill)" />
            <g fill="none" stroke="var(--zaturno-destaque)" strokeOpacity="0.1" strokeWidth="1">
                {[0.18, 0.4, 0.62, 0.84].map((k) => (
                    <ellipse key={`m${k}`} cx={cx} cy={cy} rx={r * k} ry={r} />
                ))}
                {[0.2, 0.42, 0.64, 0.86].map((k) => (
                    <ellipse key={`p${k}`} cx={cx} cy={cy - r * (1 - k) * 0.95} rx={r * Math.sqrt(1 - (1 - k) ** 2) * 1.0} ry={r * 0.14} />
                ))}
            </g>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="url(#auth-globe-rim)" strokeWidth="5" filter="url(#auth-rim-glow)" />
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--zaturno-destaque)" strokeOpacity="0.9" strokeWidth="2" />
        </svg>
    )
}
