# Modified 2026-11-29: portable local port, private runtime directory and reader/workbench mode.
"""Local atlas + one-at-a-time portrait jobs. No network bind beyond loopback."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
import os,sys,json,threading,time,uuid,urllib.request,urllib.parse,hashlib
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/'scripts/local'))
from generate_portraits import workflow,request
PORT=int(os.environ.get('JIANGSHAN_PORT','18779'));jobs={};lock=threading.Lock()
PEOPLE={p['id']:p for p in json.loads((ROOT/'data/people/people.json').read_text())['people']}
JOBS=ROOT/'.local/interactive-jobs';JOBS.mkdir(parents=True,exist_ok=True)
def save(j):
 (JOBS/(j['id']+'.json')).write_text(json.dumps(j,ensure_ascii=False,indent=2))
def run(j):
 try:
  p=PEOPLE[j['person']];prompt=f"Traditional Chinese ink and mineral pigment portrait painting of {p['name']}. {j['description']}. One person, warm ivory paper, restrained indigo and cinnabar, detailed brushwork, no letters or watermark. Artistic historical imagination, not a reconstructed likeness."
  flow=workflow(prompt,int(j['id'][:8],16),modern=bool(set(p.get('periods',[]))&{'modern','contemporary'}));a=request('/prompt',{'prompt':flow,'client_id':'jiangshan-people-interactive'});j.update(prompt_id=a['prompt_id'],workflow=flow,prompt=prompt,state='queued',message='已提交本机模型队列，等待实际处理。');save(j)
  while time.time()-j['started_at']<420:
   if j.get('cancel_requested'):
    request('/queue',{'delete':[j['prompt_id']]});request('/interrupt',{'prompt_id':j['prompt_id']});j.update(state='cancelled',message='本次画像任务已取消，原画像保留。');save(j);return
   h=request('/history/'+j['prompt_id']).get(j['prompt_id'])
   if h:
    if h.get('status',{}).get('status_str')=='error':raise RuntimeError('本机模型执行失败，请查看任务记录。')
    imgs=h.get('outputs',{}).get('7',{}).get('images',[])
    if imgs:
     raw=urllib.request.urlopen('http://127.0.0.1:8188/view?'+urllib.parse.urlencode(imgs[0]),timeout=20).read();folder=ROOT/'assets/people/generated';folder.mkdir(exist_ok=True);dest=folder/(j['id']+'.png');dest.write_bytes(raw);j.update(state='done',message=f"画像已生成，用时{time.time()-j['started_at']:.1f}秒。原画像保留，可下载此新版本。",url='/assets/people/generated/'+dest.name,seconds=round(time.time()-j['started_at'],2),sha256=hashlib.sha256(raw).hexdigest());save(j);return
   q=request('/queue');running=any(x[1]==j['prompt_id'] for x in q.get('queue_running',[]));j.update(state='running' if running else 'queued',message='本机模型正在绘画，请稍候。' if running else '在本机队列中等待；可取消此任务。');save(j);time.sleep(1.5)
  request('/queue',{'delete':[j['prompt_id']]});request('/interrupt',{'prompt_id':j['prompt_id']});raise TimeoutError('任务超过420秒保护时限，已停止本次计算。可稍后重试。')
 except Exception as e:j.update(state='error',message=str(e));save(j)
class Handler(SimpleHTTPRequestHandler):
 timeout=20
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
 def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
 def respond(self,a,status=200):
  data=json.dumps(a,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(data)));self.end_headers();
  if self.command!='HEAD':self.wfile.write(data)
 def do_GET(self):
  path=urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
  if any(part.startswith('.') for part in Path(path).parts if part not in ('/','')):return self.send_error(404)
  if path in ('/','/index.html'):
   body=(ROOT/'index.html').read_text().replace('window.JIANGSHAN_PUBLIC=true;', 'window.JIANGSHAN_PUBLIC=false;').encode()
   self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers()
   if self.command!='HEAD':self.wfile.write(body)
   return
  if path=='/health':return self.respond({'project':'jiangshan-people','port':PORT,'people':len(PEOPLE)})
  if path.startswith('/api/portraits/'):
   j=jobs.get(path.rsplit('/',1)[-1]);return self.respond(j if j else {'error':'任务不存在或服务已重新启动'},200 if j else 404)
  if path=='/.git' or path.startswith('/.git/') or path.startswith('/scripts/') or path.endswith('.py'):return self.send_error(404)
  return super().do_HEAD() if self.command=='HEAD' else super().do_GET()
 do_HEAD=do_GET
 def do_POST(self):
  if self.headers.get('Host') not in [f'127.0.0.1:{PORT}',f'localhost:{PORT}']:return self.respond({'error':'无效本机访问地址'},403)
  origin=self.headers.get('Origin');
  if origin and origin not in [f'http://127.0.0.1:{PORT}',f'http://localhost:{PORT}']:return self.respond({'error':'仅允许本机同源操作'},403)
  path=urllib.parse.urlsplit(self.path).path
  if path.endswith('/cancel'):
   j=jobs.get(path.split('/')[-2]);
   if j:j['cancel_requested']=True;save(j)
   return self.respond({'ok':bool(j)})
  if path!='/api/portraits':return self.respond({'error':'接口不存在'},404)
  try:
   n=int(self.headers.get('Content-Length',0));
   if not 0<n<=32768:return self.respond({'error':'请求超过资源保护上限或正文为空'},413)
   a=json.loads(self.rfile.read(n));person=a.get('person');desc=a.get('prompt','').strip()
   if person not in PEOPLE or not desc:return self.respond({'error':'请选择已收录人物并填写画面描述'},400)
   if len(desc)>6000:return self.respond({'error':'画面描述最多6000字符（请求资源保护）'},400)
   with lock:
    if any(j['state'] in ['queued','running'] for j in jobs.values()):return self.respond({'error':'已有本页画像任务进行中，请等待或取消后再试'},409)
    j={'id':uuid.uuid4().hex,'person':person,'description':desc,'state':'queued','message':'正在提交本机模型','started_at':time.time(),'model':'Qwen-Image-2.1 Base BF16 / local MPS'};jobs[j['id']]=j;save(j)
   threading.Thread(target=run,args=(j,),daemon=True).start();return self.respond({'id':j['id']},202)
  except Exception:return self.respond({'error':'请求格式不正确，请检查人物与画面描述'},400)
if __name__=='__main__':
 server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
 print(f'江山人物志本机工作台：http://127.0.0.1:{PORT}/ （Ctrl+C停止）',flush=True)
 try:server.serve_forever()
 except KeyboardInterrupt:
  for j in list(jobs.values()):
   if j.get('prompt_id') and j['state'] in ('queued','running'):
    j['cancel_requested']=True
    try:request('/queue',{'delete':[j['prompt_id']]});request('/interrupt',{'prompt_id':j['prompt_id']})
    except Exception:pass
 finally:server.server_close()

