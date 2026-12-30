import {renderToStaticMarkup} from 'react-dom/server'
import {expect,it} from 'vitest'
import {TodayView} from '../../views/TodayView'
import {createDefaultTrainingState} from '../../data/templateData'
import {computeWorkbook} from '../../engine/calculations'

it('offers Start and workout options on a scheduled day',()=>{
 const computed=computeWorkbook(createDefaultTrainingState())
 const html=renderToStaticMarkup(<TodayView {...{computed,week:1,day:'Monday',breakSlots:[],exerciseConfigs:{},rest:{}} as unknown as React.ComponentProps<typeof TodayView>}/>)
 expect(html.includes('Start Workout')).toBe(true)
 expect(html).toContain('Workout options')
})
it('labels the current prescription and separates exercise options from set entry',()=>{
 const computed=computeWorkbook(createDefaultTrainingState())
 const html=renderToStaticMarkup(<TodayView {...{computed,week:1,day:'Monday',breakSlots:[],exerciseConfigs:{},rest:{}} as unknown as React.ComponentProps<typeof TodayView>}/>)
 for (const label of ['Exercise options','Weight','Reps','RPE','Current set']) expect(html.includes(label)).toBe(true)
})
