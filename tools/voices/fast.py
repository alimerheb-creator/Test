# Chatterbox Turbo, several lines of one voice at once on a processor (half precision, left-padded batch)
import torch,torch.nn.functional as F,numpy as np
from chatterbox.tts_turbo import ChatterboxTurboTTS as C, punc_norm, S3GEN_SIL
n0=C.norm_loudness; C.norm_loudness=lambda s,*a,**k: np.asarray(n0(s,*a,**k),np.float32)
def load(d): m=C.from_local(d,'cpu'); m.t3.tfmr.to(torch.bfloat16); return m
@torch.inference_mode()
def tokens(m,texts,temp=.8,top_p=.95,rep=1.2,maxn=420,seed=0):
    g=torch.Generator().manual_seed(seed); t=m.t3; E=[]; st=t.hp.start_speech_token; en=t.hp.stop_speech_token
    for x in texts:
        i=m.tokenizer(punc_norm(x),return_tensors='pt').input_ids; e,_=t.prepare_input_embeds(t3_cond=m.conds.t3,text_tokens=i,speech_tokens=torch.full((1,1),st),cfg_weight=0.0); E.append(e[0])
    B=len(E); L=max(len(e) for e in E); X=torch.zeros(B,L,E[0].shape[-1]); A=torch.zeros(B,L,dtype=torch.long)
    for b,e in enumerate(E): X[b,L-len(e):]=e; A[b,L-len(e):]=1
    P=(A.cumsum(1)-1).clamp(min=0); o=t.tfmr(inputs_embeds=X.bfloat16(),attention_mask=A,position_ids=P,use_cache=True); pkv=o.past_key_values; h=o[0][:,-1:].float()
    out=torch.zeros(B,0,dtype=torch.long); done=torch.zeros(B,dtype=torch.bool); pos=P[:,-1:]
    for k in range(maxn):
        z=t.speech_head(h)[:,-1]/temp; seen=torch.full((B,1),st) if k==0 else out
        q=torch.topk(z,min(1000,z.shape[-1])); mask=torch.full_like(z,-float('inf')).scatter(1,q.indices,q.values); s,ix=torch.sort(mask,descending=True); cp=F.softmax(s,-1).cumsum(-1); rm=cp-F.softmax(s,-1)>top_p; z=mask.masked_fill(torch.zeros_like(rm).scatter(1,ix,rm),-float('inf'))
        sc=z.gather(1,seen); z=z.scatter(1,seen,torch.where(sc<0,sc*rep,sc/rep)); n=torch.multinomial(F.softmax(z,-1),1,generator=g); n[done]=en; out=torch.cat([out,n],1); done|=n[:,0]==en
        if done.all(): break
        A=torch.cat([A,torch.ones(B,1,dtype=torch.long)],1); pos=pos+1; o=t.tfmr(inputs_embeds=t.speech_emb(n).bfloat16(),attention_mask=A,position_ids=pos,past_key_values=pkv,use_cache=True); pkv=o.past_key_values; h=o[0].float()
    return [r[r<6561] for r in out]
@torch.inference_mode()
def voice(m,tk):
    tk=torch.cat([tk,torch.full((3,),S3GEN_SIL)]); w,_=m.s3gen.inference(speech_tokens=tk,ref_dict=m.conds.gen,n_cfm_timesteps=2); return m.watermarker.apply_watermark(w.squeeze(0).float().numpy(),sample_rate=m.sr)
