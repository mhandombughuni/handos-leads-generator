import {spawn} from 'node:child_process'
import {mkdtempSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const dir=mkdtempSync('/tmp/handos-test-')
const code='testing-only-123456'
writeFileSync(dir+'/invite',code)
const server=spawn(process.execPath,['trial/server.mjs'],{env:{TRIAL_DIR:dir,TRIAL_PORT:'4181'},stdio:'inherit'})
let cookie=''
async function call(path,body={},status=200){
 const r=await fetch('http://127.0.0.1:4181/'+path,{method:'POST',headers:{cookie,'X-Trial':'1','Content-Type':'application/json'},body:JSON.stringify(body)})
 assert.equal(r.status,status)
 cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie
 return r.json()
}
try{
 await new Promise(r=>setTimeout(r,600))
 const info={email:'a@example.org',password:'test-only-123',company:'Acme',industry:'Accounting',targets:'Hotels',offer:'Payroll',code}
 await call('workspace',{},401)
 await call('signup',{...info,code:''},400)
 await call('signup',info)
 const search={state:'',city:'',target:'Hotels'}
 const leads=await call('search',search)
 assert.equal(new Set(leads.map(l=>l.state)).size,51)
 assert.equal((await call('search',{...search,state:'HI',city:'Honolulu'}))[0].city,'Honolulu')
 assert.equal((await call('search',{...search,city:'xxxxxxxx'})).length,0)
 const saved={id:leads[0].id,stage:'Booked',draft:'demo'}
 await call('update',saved)
 await call('logout')
 await call('workspace',{},401)
 await call('signup',{...info,email:'b@example.org'})
 assert.equal((await call('workspace')).saved.length,0)
 await call('update',saved,400)
 await call('login',info)
 assert.equal((await call('workspace')).saved[0].stage,'Booked')
 console.log('Account isolation, session, nationwide and city searches, saved pipeline passed')
}finally{server.kill()}
