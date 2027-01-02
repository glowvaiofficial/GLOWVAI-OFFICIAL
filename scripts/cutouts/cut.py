"""Cut product photos out of their background and add a white outline. Needs rembg and a feed.json (the rows of /api/shop/catalog/feed) beside it.

Usage: cut.py ids.json outdir. Look at every result before publishing it: drop any that kept background or loose text."""
import sys,json,io,os,time,urllib.request,concurrent.futures as cf
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from rembg import remove,new_session
ids=json.load(open(sys.argv[1]));out=sys.argv[2];os.makedirs(out,exist_ok=True)
rows={r['id']:r for r in json.load(open('feed.json'))}
def get(i):
    try:
        q=urllib.request.Request(rows[i]['pics'][0],headers={'User-Agent':'Mozilla/5.0'})
        return i,Image.open(io.BytesIO(urllib.request.urlopen(q,timeout=20).read())).convert('RGB')
    except Exception as e: return i,str(e)
S=new_session(os.environ.get('M','isnet-general-use'))
def make(im):
    im.thumbnail((900,900))
    a=np.asarray(remove(im,session=S,only_mask=True,post_process_mask=False)).astype(float)/255
    solid=a>.5
    lab,n=nd.label(solid)
    if not n:return None,'empty'
    sz=np.asarray(nd.sum(solid,lab,range(1,n+1)));o=np.sort(sz)[::-1]
    second=float(o[1]/o[0]) if n>1 else 0.
    keep=nd.binary_fill_holes(nd.binary_opening(lab==int(sz.argmax())+1,iterations=1))
    a=np.where(keep,np.maximum(a,nd.binary_erosion(keep,iterations=2)),0)
    ys,xs=np.where(keep);h,w=keep.shape
    bh,bw=ys.max()-ys.min()+1,xs.max()-xs.min()+1
    cover=keep.mean();edge=sum([ys.min()<2,xs.min()<2,ys.max()>h-3,xs.max()>w-3])
    fill=keep.sum()/(bh*bw);unsure=((a>.15)&(a<.85)).sum()/keep.sum()
    info=dict(second=round(second,2),cover=round(float(cover),2),edge=int(edge),fill=round(float(fill),2),unsure=round(float(unsure),3),ar=round(bw/bh,2))
    rgba=np.dstack([np.asarray(im),(a*255).astype('uint8')])[ys.min():ys.max()+1,xs.min():xs.max()+1]
    p=Image.fromarray(rgba.astype('uint8'));k=360/max(p.size);p=p.resize((max(1,round(p.width*k)),max(1,round(p.height*k))),Image.LANCZOS)
    R=9;c=Image.new('RGBA',(p.width+2*R+4,p.height+2*R+4),(255,255,255,0));c.paste(p,(R+2,R+2))
    al=np.asarray(c)[...,3]/255
    d=nd.distance_transform_edt(al<.5);ring=np.clip(R+.5-d,0,1)
    base=np.dstack([np.full(al.shape,255,'uint8')]*3+[(ring*255).astype('uint8')])
    return Image.alpha_composite(Image.fromarray(base),c),info
t=time.time();rep={}
with cf.ThreadPoolExecutor(8) as ex:
    for i,im in ex.map(get,[i for i in ids if not os.path.exists(f'{out}/{i}.webp')]):
        if isinstance(im,str): rep[i]=dict(err=im);continue
        o,info=make(im);rep[i]=info if isinstance(info,dict) else dict(err=info)
        if o:o.save(f'{out}/{i}.webp',quality=86,method=6)
json.dump(rep,open(f'{out}/report-{int(t)}.json','w'),indent=0)
print(len(rep),'done',round(time.time()-t),'s')
