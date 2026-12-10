# Contact sheet from filmed frames: python3 scripts/sheet.py <scene> <first> <last> <step> [cols] [crop x,y,w,h]
import sys, glob, os
from PIL import Image, ImageDraw
scene=sys.argv[1]; a=int(sys.argv[2]); b=int(sys.argv[3]); step=int(sys.argv[4]); cols=int(sys.argv[5]) if len(sys.argv)>5 else 6
crop=[int(v) for v in sys.argv[6].split(',')] if len(sys.argv)>6 else None
fs=[f'shots/film/{scene}/f{i:04d}.jpg' for i in range(a,b+1,step) if os.path.exists(f'shots/film/{scene}/f{i:04d}.jpg')]
ims=[]
for f in fs:
    im=Image.open(f)
    if crop: im=im.crop((crop[0],crop[1],crop[0]+crop[2],crop[1]+crop[3]))
    ims.append(im)
if not ims: print('no frames'); sys.exit()
tw=int(1500/cols); th=int(tw*ims[0].height/ims[0].width)
rows=(len(ims)+cols-1)//cols
sheet=Image.new('RGB',(tw*cols,th*rows),'#000'); d=ImageDraw.Draw(sheet)
for i,im in enumerate(ims):
    x,y=(i%cols)*tw,(i//cols)*th
    sheet.paste(im.resize((tw,th)),(x,y)); d.text((x+4,y+3),str(a+i*step),fill='#ff0')
o=f'shots/film/{scene}-{a}-{b}.jpg'; sheet.save(o,quality=80); print(o, sheet.size)
