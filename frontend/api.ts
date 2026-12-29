import { originFor } from './origin'
declare const __FIRSTPATCH_ORIGIN__: string
export const api =
  (typeof __FIRSTPATCH_ORIGIN__ === 'undefined' ? originFor() : __FIRSTPATCH_ORIGIN__) + '/'
