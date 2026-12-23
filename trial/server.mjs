import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {promisify} from 'node:util'
import {z} from 'zod'
process.umask(0o077)
const dir=process.env.TRIAL_DIR||'data/trial'
const invite=readFileSync(dir+'/invite','utf8').trim()
if(invite.length<16) throw Error('Missing trial code')
const db=new DatabaseSync(dir+'/trial.sqlite')
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,pw BLOB,profile TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS prospects(owner INTEGER,id TEXT,record TEXT,stage TEXT,draft TEXT,PRIMARY KEY(owner,id));`)
const sql=s=>db.prepare(s)
const cities=JSON.parse(readFileSync('lib/us-map-cities.json'))
const states=[...new Set(cities.map(c=>c[1]))].sort()
const field=z.string().trim().min(2).max(90)
const profile=z.object({company:field,industry:field,targets:field,offer:field})
const credentials=z.object({email:z.string().trim().email().max(254).toLowerCase(),password:z.string().min(10).max(128)})
const hash=s=>createHash('sha256').update(s).digest('hex')
const random=()=>randomBytes(32).toString('hex')
const derive=promisify(scrypt)
const assets=new Map(['index.html','style.css','client.js'].map((name,i)=>[i?'/'+name:'/',[readFileSync('trial/'+name),['text/html','text/css','text/javascript'][i]]]))
function search({state,city,target}){
 const pool=cities.filter(([name,code])=>(!state||state===code)&&(!city||name.toLowerCase().includes(city.toLowerCase())))
 if(!pool.length)return []
 const regions=[...new Set(pool.map(c=>c[1]))].sort()
 const names=['Beacon','Orchard','Summit','Blue Oak','Bridgeway','Harbor','Horizon','Sterling','Willow','Elm','Laurel','Stonebrook']
 return Array.from({length:Math.max(12,regions.length)},(_,i)=>{
  const region=regions[i%regions.length]
  const options=pool.filter(c=>c[1]===region)
  const seed=hash(target.toLowerCase()+region+i)
  const [town]=options[parseInt(seed.slice(0,6),16)%options.length]
  const company=names[i%12]+' '+target+' · '+town
  const id=hash(company.toLowerCase()+region+i%12).slice(0,20)
  return {id,company,city:town,state:region,target,email:'hello@'+id+'.example',contact:['Jordan','Taylor','Sam','Riley','Avery'][i%5]}
 })
}
let attempts=0
setInterval(()=>attempts=0,60000).unref()
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 res.setHeader('X-Content-Type-Options','nosniff')
 const reply=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))}
 const fail=(error,status=400)=>reply({error},status)
 try{
  if(req.method==='GET'&&assets.has(req.url)){
   const [body,type]=assets.get(req.url)
   res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});return res.end(body)
  }
  if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers['x-trial']!=='1')return fail('Unavailable',404)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>8192)return fail('Too large')}
  const body=JSON.parse(raw)
  const token=hash(req.headers.cookie?.match(/(?:^|; )trial=([a-f0-9]{64})\b/)?.[1]||'')
  const user=sql('SELECT users.id,profile FROM users JOIN sessions ON users.id=owner WHERE token=? AND expires>?').get(token,Date.now())
  const action=req.url
  if(action==='/signup'||action==='/login'){
   if(++attempts>30)return fail('Please wait one minute.',429)
   const {email,password}=credentials.parse(body)
   let owner
   if(action==='/signup'){
    if(body.code!==invite)return fail('Check the invitation code.')
    const info=profile.parse(body),salt=random(),pw=await derive(password,salt,64)
    const saved=sql('INSERT OR IGNORE INTO users(email,salt,pw,profile) VALUES(?,?,?,?)').run(email,salt,pw,JSON.stringify(info))
    if(!saved.changes)return fail('Account exists. Please sign in.')
    owner=saved.lastInsertRowid
   }else{
    const row=sql('SELECT * FROM users WHERE email=?').get(email)
    const pw=await derive(password,row?.salt||random(),64)
    if(!row||!timingSafeEqual(row.pw,pw))return fail('Check your email and password.')
    owner=row.id
   }
   const key=random()
   sql('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(),token)
   sql('INSERT INTO sessions VALUES(?,?,?)').run(hash(key),owner,Date.now()+86400000)
   res.setHeader('Set-Cookie','trial='+key+'; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=86400')
   return reply({ok:true})
  }
  if(!user)return fail('Sign in to continue.',401)
  const owner=user.id
  if(action==='/logout'){sql('DELETE FROM sessions WHERE token=?').run(token);return reply({ok:true})}
  if(action==='/profile')sql('UPDATE users SET profile=? WHERE id=?').run(JSON.stringify(profile.parse(body)),owner)
  else if(action==='/search'){
   const params=z.object({state:z.enum(['',...states]),city:z.string().trim().max(80),target:field}).parse(body)
   const leads=search(params)
   const add=sql("INSERT OR IGNORE INTO prospects VALUES(?,?,?,'New','')")
   for(const lead of leads)add.run(owner,lead.id,JSON.stringify(lead))
   return reply(leads)
  }else if(action==='/update'){
   const {id,stage,draft}=z.object({id:z.string(),stage:z.enum(['New','Saved','Contacted','Replied','Booked']),draft:z.string().max(3000)}).parse(body)
   if(!sql('UPDATE prospects SET stage=?,draft=? WHERE owner=? AND id=?').run(stage,draft,owner,id).changes)return fail('Unknown prospect.')
  }else if(action!=='/workspace')return fail('Unknown action')
  const saved=sql("SELECT * FROM prospects WHERE owner=? AND stage!='New' ORDER BY rowid DESC").all(owner).map(r=>({...JSON.parse(r.record),stage:r.stage,draft:r.draft}))
  reply({profile:JSON.parse(sql('SELECT profile FROM users WHERE id=?').get(owner).profile),saved,states})
 }catch(e){fail(e instanceof z.ZodError?'Check '+e.issues[0].path.join('.')+' — '+e.issues[0].message:'Unable to process request.')}
}).listen(Number(process.env.TRIAL_PORT||4178),'127.0.0.1')
