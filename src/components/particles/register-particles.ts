import type { ParticlesPluginRegistrar } from "@tsparticles/react"
import { loadSlim } from "@tsparticles/slim"
import { loadManualParticlesPlugin } from "@tsparticles/plugin-manual-particles"

/**
 * Registro ÚNICO dos plugins do tsParticles (arte da entrada e página de apresentação). O `ParticlesProvider` exige a
 * mesma função de `init` durante toda a vida do app: as duas telas importam esta, nunca uma própria.
 */
export const registerParticlesPlugins: ParticlesPluginRegistrar = async (engine) => {
    await loadSlim(engine)
    await loadManualParticlesPlugin(engine)
}
