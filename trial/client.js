const el=id=>document.getElementById(id)
let workspace,results=[],view='discover',login=false
const stages=['New','Saved','Contacted','Replied','Booked']
function showError(message){
 const node=el('error')
 ;(el('detail').open?el('detail'):document.body).append(node)
 node.textContent=message
 node.hidden=!message
}
async function api(path,body={}){
 showError('')
 const unavailable='This demo link may have expired. Open the latest invitation link and sign in again.'
 const response=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Trial':'1'},body:JSON.stringify(body)}).catch(()=>{throw Error(unavailable)})
 if(!response.headers.get('content-type')?.includes('application/json'))throw Error(unavailable)
 const data=await response.json().catch(()=>{throw Error(unavailable)})
 if(response.status===401){if(workspace)location.reload();return null}
 if(!response.ok)throw Error(data.error)
 return data
}
window.onunhandledrejection=e=>showError(e.reason.message)
el('switch').onclick=()=>{
 login=!login
 el('extra').disabled=el('extra').hidden=login
 el('title').textContent=login?'Welcome back':'Create an account'
 el('submitAccount').textContent=login?'Sign in →':'Create workspace →'
 el('switch').textContent=login?'Create an account':'Sign in instead'
 el('account').elements.password.autocomplete=login?'current-password':'new-password'
 showError('')
}
const values=form=>Object.fromEntries(new FormData(form))
el('account').onsubmit=async e=>{
 e.preventDefault()
 await api(login?'login':'signup',values(e.target))
 location.reload()
}
el('logout').onclick=async()=>{await api('logout');location.reload()}
function defaults(){
 const targets=workspace.profile.targets.split(',').map(t=>t.trim()).filter(t=>t.length>=2)
 el('targets').replaceChildren(...targets.map(t=>new Option(t,t)))
 el('filters').elements.target.value=targets[0]||workspace.profile.targets
}
function render(){
 const {profile,saved}=workspace
 el('identity').textContent=profile.company+' / '+profile.industry
 const finding=view==='discover',editing=view==='settings'
 for(const button of document.querySelectorAll('nav button'))button.classList.toggle('active',button.id===view)
 el('headline').textContent=editing?'Company profile':finding?'Find prospects':'Your pipeline'
 el('filters').hidden=!finding
 el('profile').hidden=!editing
 const rows=el('rows'),summary=el('summary')
 rows.replaceChildren();summary.replaceChildren()
 if(editing)return
 const leads=finding?results:saved
 summary.textContent=finding?(leads.length?leads.length+' sample matches · '+new Set(leads.map(l=>l.state)).size+' regions':'Try a different city or leave it blank for wider coverage.'):saved.length+' saved · '+stages.slice(2).map((s,i)=>saved.filter(l=>stages.indexOf(l.stage)>=i+2).length+' '+s.toLowerCase()).join(' · ')
 if(!finding&&saved.length){
  const button=document.createElement('button')
  button.textContent='Export CSV'
  button.onclick=()=>{
   const csv=[['Company','Target','City','State','Email','Stage'],...saved.map(l=>[l.company,l.target,l.city,l.state,l.email,l.stage])].map(row=>row.map(s=>'"'+s.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\n')
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='demo-leads.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  summary.append(button)
 }
 if(!finding&&!saved.length)summary.textContent='Save a prospect from Discover to start your pipeline.'
 for(const item of leads){
  const lead=saved.find(l=>l.id===item.id)||item
  const row=document.createElement('article')
  const name=document.createElement('strong'),place=document.createElement('span'),open=document.createElement('button'),save=document.createElement('button')
  name.textContent=lead.company
  place.textContent=lead.city+', '+lead.state
  open.textContent='Outreach ↗';open.onclick=()=>detail(lead)
  save.textContent=lead.stage||'+ Save'
  save.onclick=()=>lead.stage?detail(lead):update(lead,'Saved','')
  row.append(name,place,save,open);rows.append(row)
 }
}
async function update(lead,stage,draft){
 workspace=await api('update',{id:lead.id,stage,draft})
 el('detail').close();render()
}
function detail(lead){
 const p=workspace.profile,stage=lead.stage||'New'
 el('business').textContent=lead.company
 el('contact').textContent=lead.contact+' · '+lead.email
 el('draft').value=lead.draft||['Hi '+lead.contact+',','','I’m reaching out from '+p.company+'. We work in '+p.industry+' and offer '+p.offer+' for '+lead.target+'.','', 'Would you be open to a short conversation about what your team in '+lead.city+' needs this quarter?','','Best,',p.company].join('\n')
 el('advance').hidden=stage==='Booked'
 el('advance').textContent=({New:'Simulate send',Saved:'Simulate send',Contacted:'Simulate reply',Replied:'Simulate booking'})[stage]||''
 el('advance').onclick=()=>update(lead,stages[Math.max(2,stages.indexOf(stage)+1)],el('draft').value)
 el('keep').onclick=()=>update(lead,lead.stage||'Saved',el('draft').value)
 el('remove').hidden=!lead.stage
 el('remove').onclick=()=>update(lead,'New','')
 el('detail').showModal()
}
el('close').onclick=()=>el('detail').close()
async function search(){results=await api('search',values(el('filters')));render()}
el('filters').onsubmit=e=>{e.preventDefault();return search()}
el('profile').onsubmit=async e=>{
 e.preventDefault();workspace=await api('profile',values(e.target));defaults();view='discover';await search()
}
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>{view=b.id;render()}
async function init(){
 workspace=await api('workspace')
 if(!workspace)return
 el('auth').hidden=true;el('work').hidden=el('logout').hidden=false
 el('profile').prepend(el('fields'))
 for(const [k,v] of Object.entries(workspace.profile))el('profile').elements[k].value=v
 el('filters').elements.state.replaceChildren(new Option('Nationwide',''),...workspace.states.map(s=>new Option(s,s)))
 defaults();await search()
}
init()
