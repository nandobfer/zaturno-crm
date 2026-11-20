import { DEFAULT_NO_SALE_REASONS, VISIT_DEFAULTS } from '@/features/visits/constants'
import type { VisitSettingsDto } from '@/features/visits/types'

/** Configuração padrão de Visitas (issue #51) para os testes, ligada. */
export const defaultSettings = (): VisitSettingsDto => ({
  ativo: true,
  raioMetros: VISIT_DEFAULTS.raioMetros,
  checkinAtrasado: false,
  ciclo: { ...VISIT_DEFAULTS.ciclo },
  motivosSemVenda: DEFAULT_NO_SALE_REASONS.map((item) => ({ ...item })),
  formulario: [],
  lembreteTemplate: null,
})
