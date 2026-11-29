"""Local ComfyUI only. Reuses installed BF16 Qwen Image 2.1; no weight downloads."""
from pathlib import Path
import json,urllib.request,urllib.parse,time,hashlib,sys,datetime
ROOT=Path(__file__).resolve().parents[2];API='http://127.0.0.1:8188'
def request(path,data=None,timeout=20):
 raw=None if data is None else json.dumps(data).encode()
 req=urllib.request.Request(API+path,data=raw,headers={'Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=timeout) as r:
  body=r.read()
  return json.loads(body) if body.strip() else {}
def workflow(prompt,seed,modern=False):
 return {'1':{'class_type':'UNETLoader','inputs':{'unet_name':'qwen_image_2.1_bf16.safetensors','weight_dtype':'default'}},'2':{'class_type':'CLIPLoader','inputs':{'clip_name':'qwen3vl_8b_bf16.safetensors','type':'qwen_image','device':'default'}},'3':{'class_type':'VAELoader','inputs':{'vae_name':'qwen_image_2.1_vae_bf16.safetensors'}},'4':{'class_type':'TextEncodeQwenImage21','inputs':{'clip':['2',0],'vae':['3',0],'prompt':prompt,'negative_prompt':'text, letters, signature, watermark, photograph, fantasy costume, extra fingers, distorted face'+('' if modern else ', modern clothes'),'resolution':1024}},'5':{'class_type':'KSampler','inputs':{'model':['1',0],'positive':['4',0],'negative':['4',1],'latent_image':['4',2],'seed':seed,'steps':25,'cfg':1.0,'sampler_name':'euler','scheduler':'simple','denoise':1.0}},'6':{'class_type':'VAEDecode','inputs':{'samples':['5',0],'vae':['3',0]}},'7':{'class_type':'SaveImage','inputs':{'images':['6',0],'filename_prefix':'JiangshanPeople/portrait'}}}
