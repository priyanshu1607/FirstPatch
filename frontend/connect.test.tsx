// @vitest-environment jsdom
import {act} from 'react'
import {test,expect,vi} from 'vitest'
test('username alone saves a public profile',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
 const data={login:'dev',count:1,languages:[],frameworks:[]}
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>data}))
 document.body.innerHTML='<div id="root"></div>'
 await act(async()=>{await import('./entrypoints/connect/main')})
 expect(document.body.textContent).not.toMatch(/sign in|preview/i)
 document.querySelector('input')!.value='dev-name'
 await act(async()=>{document.querySelector('form button')!.dispatchEvent(new MouseEvent('click',{bubbles:true}))})
 expect(JSON.parse(localStorage.getItem('profile')!)).toEqual(data)
 expect(document.body.textContent).toContain('Profile saved')
 localStorage.clear()
 vi.unstubAllGlobals()
})
