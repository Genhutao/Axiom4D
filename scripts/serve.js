import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.md':'text/plain'}
export function serve(port=0) {
  const server=createServer(async (req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost')
      const file=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)))
      if(!file.startsWith(root+sep)||!mime[extname(file)]||!['HEAD','GET'].includes(req.method)) throw Error()
      const bytes=await readFile(file)
      res.writeHead(200,{'Content-Type':mime[extname(file)]+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(req.method==='HEAD'?null:bytes)
    } catch {res.writeHead(404);res.end('Not found')}
  })
  return new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(port,'127.0.0.1',()=>resolve(server))
  })
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const server=await serve(Number(process.env.PORT||process.argv[2]||4173))
  console.log('Axiom 4D   http://127.0.0.1:'+server.address().port)
}
