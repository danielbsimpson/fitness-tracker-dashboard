import {expect,it} from 'vitest'
import {createDefaultTrainingState} from '../../data/templateData'
import {computeWorkbook} from '../../engine/calculations'
import {parseImportedJson} from '../../engine/storage'
import {updateSession,elapsedSeconds} from '../../engine/workout'

it('keeps elapsed time through backup, resume and independent rest changes',()=>{
 const state=createDefaultTrainingState()
 const key=computeWorkbook(state).sessions[0].key
 state.sessionLogs[key]=updateSession(undefined,{status:'In progress'},10000)
 const restored=computeWorkbook(parseImportedJson(JSON.stringify(state))).sessions[0]
 expect(elapsedSeconds(restored,80000)).toBe(70)
 expect(updateSession(state.sessionLogs[key],{status:'In progress'},80000).startedAt).toBe(10000)
})
