import { createFakeModel } from './learning-models'

/** Instâncias compartilhadas dos modelos em memória do Aprender (um módulo = um banco por arquivo de teste). */
export const course = createFakeModel([{ field: 'slug' }, { field: 'boasVindas', when: (row) => row.boasVindas === true }], () => ({
  status: 'rascunho',
  boasVindas: false,
  ordem: 0,
  descricao: '',
  icone: '',
  empresas: { todas: true, ids: [] },
  perfis: [],
}))
export const lesson = createFakeModel([], () => ({ ordem: 0, status: 'rascunho', titulo: '', descricao: '', aprendizados: [], telas: [], capitulos: [], video: null, quadroKey: null, capa: null }))
export const progress = createFakeModel()
export const category = createFakeModel([{ field: 'nomeNormalizado' }], () => ({ ativa: true }))
export const company = createFakeModel()
export const role = createFakeModel()

export const resetLearningFakes = () => [course, lesson, progress, category, company, role].forEach((fake) => fake.reset())
