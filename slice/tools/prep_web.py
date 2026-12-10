# Turns the raw generated pictures into web assets and writes art.json (sizes, feet anchor, head box).
import json, os, sys
from PIL import Image
import numpy as np
RAW='/home/user/slice-work/art/raw/'; CARDS='/home/user/slice-work/art/cards/'; OUT='/home/user/slice/public/art/'
figs={'hero':['ready','attack','cast','hurt'],'harker':['ready','attack','hurt'],'cutthroat':['ready','attack','hurt'],'goblin':['ready','attack','hurt'],'garrick':['ready','attack','hurt'],'melanie':['ready','attack','cast','hurt']}
MAXH={'hero':1500,'harker':1100,'cutthroat':1000,'goblin':820,'garrick':980,'melanie':1100}
meta={'fig':{},'card':[],'bg':{}}
for name,poses in figs.items():
    meta['fig'][name]={}
    for pose in poses:
        p=f'{RAW}{name}_{pose}.png'
        if not os.path.exists(p): print('missing',p); continue
        im=Image.open(p).convert('RGBA')
        a=np.array(im.split()[-1]); ys,xs=np.where(a>24)
        x0,x1,y0,y1=int(xs.min()),int(xs.max()),int(ys.min()),int(ys.max())
        pad=10; box=(max(0,x0-pad),max(0,y0-pad),min(im.width,x1+pad),min(im.height,y1+pad))
        im=im.crop(box); a=a[box[1]:box[3],box[0]:box[2]]
        r=min(1.0,MAXH[name]/im.height)
        if pose!='ready': r=min(1.0,MAXH[name]*1.05/max(im.height,im.width*0.8))
        im2=im.resize((max(1,round(im.width*r)),max(1,round(im.height*r))),Image.LANCZOS)
        # feet anchor: centre of the opaque pixels in the bottom 7% of the figure
        h=a.shape[0]; band=a[int(h*0.93):,:]; cols=np.where(band.max(axis=0)>24)[0]
        fx=float((cols.min()+cols.max())/2/a.shape[1]) if len(cols) else 0.5
        # head: the top-most blob; centre of opaque pixels in the top 9%
        top=a[:int(h*0.09),:]; tc=np.where(top.max(axis=0)>24)[0]
        hx=float(np.median(tc)/a.shape[1]) if len(tc) else 0.5
        im2.save(f'{OUT}fig/{name}_{pose}.webp','WEBP',quality=86,method=6)
        meta['fig'][name][pose]={'w':im2.width,'h':im2.height,'feetX':round(fx,3),'headX':round(hx,3),'srcH':int(box[3]-box[1]),'srcFull':im.height}
        print(name,pose,im2.size,'feetX',round(fx,3),'headX',round(hx,3),os.path.getsize(f'{OUT}fig/{name}_{pose}.webp')//1024,'KB')
for f in sorted(os.listdir(CARDS)):
    if not f.endswith('.png') or f.startswith('_'): continue
    im=Image.open(CARDS+f).convert('RGB')
    if im.width==im.height:
        w=int(im.height*2/3); x=(im.width-w)//2+40; im=im.crop((x,0,x+w,im.height))
    im=im.resize((400,600),Image.LANCZOS); n=f.replace('.png','').replace('_sq','')
    im.save(f'{OUT}card/{n}.webp','WEBP',quality=84,method=6); meta['card'].append(n)
for n,src in [('tavern','tavern.png'),('balcony','balcony.png')]:
    im=Image.open(RAW+src).convert('RGB'); im=im.resize((2400,round(2400*im.height/im.width)),Image.LANCZOS)
    im.save(f'{OUT}bg/{n}.jpg',quality=86); meta['bg'][n]={'w':im.width,'h':im.height}
    # small blurred copy for the table's reflected light
    im.resize((320,round(320*im.height/im.width))).save(f'{OUT}bg/{n}_s.jpg',quality=70)
for n in ['prop_lantern','prop_table']:
    im=Image.open(RAW+n+'.png').convert('RGBA'); a=np.array(im.split()[-1]); ys,xs=np.where(a>24)
    im=im.crop((int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max()))); im.save(f'{OUT}bg/{n}.webp','WEBP',quality=86); meta['bg'][n]={'w':im.width,'h':im.height}
json.dump(meta,open('/home/user/slice/src/art.json','w'),indent=1)
print('cards',len(meta['card']))
