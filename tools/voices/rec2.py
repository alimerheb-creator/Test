# rec2.py [plan]: records the plan's lines, eight of one voice at a time, each checked by Whisper; stops and starts anywhere
import sys,json,os,re,time,warnings,logging; warnings.filterwarnings('ignore'); logging.disable(50); os.environ['TQDM_DISABLE']='1'
import numpy as np,torch,soundfile as sf,librosa,difflib,itertools
TH=int(os.environ.get('TH','2')); torch.set_num_threads(TH); import fast; from faster_whisper import WhisperModel
plan=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'plan.json')); os.makedirs('raw',exist_ok=True)
fast.C.DEC_COND_LEN=int(5.5*24000); m=fast.load('turbo'); W=WhisperModel('whb',device='cpu',compute_type='int8',cpu_threads=TH); sr=m.sr
def ref(v):
    p=f'kok/ref_{v}.wav'
    if not os.path.exists(p): n,f=v.split('@'); a,r=sf.read(f'kok/{n}.wav',dtype='float32'); f=float(f); sf.write(p,a if f==1 else librosa.resample(a,orig_sr=int(r*f),target_sr=r),r)
    return p
N='zero one two three four five six seven eight nine ten eleven twelve'.split()
def nw(t): t=t.lower().replace("o'clock",'oclock').replace('flack','flak'); t=re.sub(r'\d+',lambda q:' '.join(N[int(c)] for c in q.group()) if int(q.group())>12 else N[int(q.group())],t); return ''.join(re.sub(r"[^a-z]",'',t))
def score(a,say): s,_=W.transcribe(librosa.resample(a,orig_sr=sr,target_sr=16000),beam_size=1,language='en',condition_on_previous_text=False); h=' '.join(q.text for q in s); return difflib.SequenceMatcher(None,nw(say),nw(h),autojunk=False).ratio(),h
def trim(a): i=librosa.effects.split(a,top_db=38); return a[max(0,i[0][0]-600):i[-1][1]+1800] if len(i) else a
log=open('rec.log','a'); todo=[o for o in plan if not os.path.exists(f"raw/{o['id']}.wav")]; todo.sort(key=lambda o:(o['voice'],len(o['say']))); n=0; t0=time.time(); sec=0
for v,G in itertools.groupby(todo,key=lambda o:o['voice']):
    G=list(G); m.prepare_conditionals(ref(v)); best={o['id']:(-1,None,'') for o in G}
    for i in range(0,len(G),8):
        B=G[i:i+8]
        for k in range(3):
            K=fast.tokens(m,[('[fear] ' if o['urgent'] and k<2 else '')+o['say'] for o in B],temp=.8 if k<2 else .65,seed=i*7+k,maxn=max(len(o['say'].split()) for o in B)*15+50)
            for o,t in zip(B,K):
                if len(t)<6: continue
                a=trim(fast.voice(m,t)); s,h=score(a,o['say']); d=len(a)/sr; w=len(o['say'].split())
                if d>w*.62+2.2 or d<w*.17: s-=.25
                if s>best[o['id']][0]: best[o['id']]=(s,a,h)
            B=[o for o in B if best[o['id']][0]<(.92 if k==0 else .86)]
            if not B: break
        for o in G[i:i+8]:
            s,a,h=best[o['id']]; best[o['id']]=(s,None,''); n+=1
            if a is None: print('NONE',o['say'],file=log,flush=True); continue
            sf.write(f"raw/{o['id']}.wav",a,sr,subtype='PCM_16'); sec+=len(a)/sr; print('%.2f %.1fs | %s | %s'%(s,len(a)/sr,o['say'],h if s<.92 else ''),file=log)
        print('-- %d/%d, %.0f min, %.0f min of speech'%(n,len(todo),(time.time()-t0)/60,sec/60),file=log,flush=True)
print('ALL DONE',file=log,flush=True)
