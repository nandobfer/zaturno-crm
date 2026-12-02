import { DATA_DELETION_PATH, PRIVACY_PATH, TERMS_PATH } from "@/features/legal/constants"
import { LANDING_AGENT_IDS, agentPagePath } from "../agents"

/** Páginas públicas indexáveis (sitemap, ZC-58): a landing, as páginas dos agentes e os documentos legais. */
export const PUBLIC_SITEMAP_PATHS: readonly string[] = ["/", ...LANDING_AGENT_IDS.map(agentPagePath), TERMS_PATH, PRIVACY_PATH, DATA_DELETION_PATH]

export const isLegalPath = (path: string) => path === TERMS_PATH || path === PRIVACY_PATH || path === DATA_DELETION_PATH
