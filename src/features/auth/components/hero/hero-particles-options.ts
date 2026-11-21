import type { ISourceOptions } from "@tsparticles/engine"

/** A arte só aparece a partir de `xl` (coluna `hidden xl:block` do `AuthLayout`); abaixo disso o canvas nem monta. */
export const HERO_PARTICLES_MEDIA_QUERY = "(min-width: 1280px)"

/** Token do tema da plataforma de onde sai a cor das partículas e das linhas. */
export const HERO_PARTICLES_COLOR_TOKEN = "--zaturno-destaque"

/**
 * Sementes da rede: os nós da arte original (espaço 920 × 900 da coluna direita) em porcentagem da área, com o raio
 * de cada nó. As partículas nascem aqui e depois derivam devagar.
 */
const ORIGINAL_NODES: ReadonlyArray<readonly [number, number, number]> = [
    [400, 45, 3],
    [655, 70, 4],
    [880, 55, 3],
    [345, 140, 2.5],
    [480, 135, 3],
    [612, 25, 2],
    [820, 160, 2.5],
    [905, 250, 3],
    [120, 330, 2],
    [60, 520, 2.5],
    [880, 610, 3],
    [810, 820, 2.5],
    [560, 845, 2],
]

const ART_WIDTH = 920
const ART_HEIGHT = 900
const toPercent = (value: number, total: number) => Math.round((value / total) * 1000) / 10

export const HERO_SEED_NODES = ORIGINAL_NODES.map(([x, y, radius]) => ({ x: toPercent(x, ART_WIDTH), y: toPercent(y, ART_HEIGHT), radius }))

/** Partículas soltas além das sementes, para a rede não ficar rala quando as sementes se afastam. */
export const HERO_EXTRA_PARTICLES = 6
/** Alcance das ligações: as linhas da arte original mediam de ~110 a ~250 unidades (≈ 95–220 px na coluna). */
export const HERO_LINK_DISTANCE = 170
/** Opacidade das linhas, a mesma do traço original (`strokeOpacity` 0.22). */
export const HERO_LINK_OPACITY = 0.22
/** Deriva lenta, sem "chuva" nem turbulência. */
export const HERO_MOVE_SPEED = 0.35
/** A rede é decorativa e se move devagar: 30 quadros por segundo bastam. */
export const HERO_FPS_LIMIT = 30

/**
 * Configuração do tsParticles da arte da entrada. Com movimento reduzido, as partículas ficam paradas nas posições
 * originais e o cursor não interage.
 */
export function buildHeroParticlesOptions({ color, reducedMotion }: { color: string; reducedMotion: boolean }) {
    const animated = !reducedMotion
    return {
        fullScreen: { enable: false },
        background: { color: { value: "transparent" } },
        detectRetina: true,
        fpsLimit: HERO_FPS_LIMIT,
        pauseOnBlur: true,
        pauseOnOutsideViewport: true,
        manualParticles: HERO_SEED_NODES.map(({ x, y, radius }) => ({ position: { x, y, mode: "percent" as const }, options: { size: { value: radius } } })),
        interactivity: {
            detectsOn: "canvas",
            events: {
                onHover: { enable: animated, mode: "grab" },
                onClick: { enable: false },
            },
            modes: { grab: { distance: HERO_LINK_DISTANCE, links: { opacity: 0.45 } } },
        },
        particles: {
            // O total inclui as sementes: o plugin de partículas manuais desconta as dele do `number.value`.
            number: { value: HERO_SEED_NODES.length + HERO_EXTRA_PARTICLES, density: { enable: false } },
            paint: { color: { value: color }, fill: { enable: true } },
            shape: { type: "circle" },
            size: { value: { min: 1.5, max: 2.5 } },
            opacity: { value: { min: 0.6, max: 0.9 } },
            links: { enable: true, color, distance: HERO_LINK_DISTANCE, opacity: HERO_LINK_OPACITY, width: 1 },
            move: { enable: animated, speed: HERO_MOVE_SPEED, direction: "none", random: true, straight: false, outModes: { default: "bounce" } },
        },
    } satisfies ISourceOptions
}

export type HeroParticlesOptions = ReturnType<typeof buildHeroParticlesOptions>
