/**
 * Fundo da tela de entrada (ZC-3): quase preto, com o brilho verde-profundo à esquerda e o do globo embaixo, à
 * direita, como na referência. As cores vêm do tema da plataforma (painel e destaque).
 */
const GLOWS = [
    "radial-gradient(55% 45% at 0% 72%, color-mix(in oklab, var(--zaturno-painel-brilho) 85%, transparent) 0%, transparent 70%)",
    "radial-gradient(60% 55% at 72% 100%, color-mix(in oklab, var(--zaturno-destaque) 16%, transparent) 0%, transparent 65%)",
    "radial-gradient(40% 35% at 85% 10%, color-mix(in oklab, var(--zaturno-painel-brilho) 60%, transparent) 0%, transparent 70%)",
].join(", ")

export function HeroBackdrop() {
    return <div aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundImage: GLOWS }} data-testid="auth-backdrop" />
}
