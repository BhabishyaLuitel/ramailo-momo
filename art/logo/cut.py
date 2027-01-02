import numpy as np, cv2, os, json
im=cv2.imread('src.jpg'); H,W=im.shape[:2]; Y,X=np.mgrid[:H,:W]
mx=im.max(2).astype(int); B,G,R=[im[...,k].astype(int) for k in range(3)]
def poly(p):
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(np.array(p,float)*16).astype(np.int32)],1,shift=4); return m>0
ban=poly([(114,716),(200,744),(250,755),(310,763),(380,768),(440,775),(520,780),(625,783),(720,780),(790,776),(870,768),(930,762),(985,752),(1040,740),(1138,717),(1146,764),(1170,790),(1185,820),(1188,848),(1182,880),(1165,908),(1150,922),(1150,955),(1142,999),(1000,1004),(870,1013),(760,1016),(625,1018),(490,1016),(380,1012),(250,1006),(106,1000),(101,955),(98,925),(80,905),(65,880),(59,848),(62,822),(72,797),(95,770),(106,763)])
M={
'A':[(795,298),(792,304),(783,309),(772,317),(762,327),(756,338),(757,352),(759,361),(838,361),(842,345),(842,335),(838,325),(829,318),(818,311),(807,306),(801,300),(798,295)],
'D':[(904,299),(900,305),(888,312),(878,320),(870,330),(867,341),(868,352),(870,362),(944,362),(946,352),(947,341),(944,330),(936,320),(926,312),(914,305),(910,299),(907,297)],
'C':[(945,302),(943,308),(933,315),(921,321),(912,331),(908,342),(909,352),(910,363),(986,364),(988,350),(986,341),(979,331),(969,322),(959,315),(953,307),(951,302),(948,300)],
'F':[(1044,308),(1047,306),(1051,307),(1054,314),(1061,321),(1072,330),(1080,340),(1085,352),(1084,365),(1001,364),(1001,346),(1004,337),(1012,327),(1022,321),(1034,317),(1042,313)],
'B':[(850,296),(854,294),(857,298),(861,304),(872,309),(882,316),(890,340),(890,361),(820,361),(820,325),(830,312),(840,307),(849,301)],
'E':[(985,303),(989,301),(993,305),(999,311),(1009,317),(1016,324),(1020,350),(1020,364),(960,363),(960,320),(965,317),(972,313),(982,308)]}
M={k:poly(v) for k,v in M.items()}
allm=np.any(list(M.values()),0)
def flood(t):
    free=(~((mx<t)|ban|allm)).astype(np.uint8); n,lab=cv2.connectedComponents(free,connectivity=4)
    bg=np.zeros((H,W),bool)
    for s in [(300,120),(700,200),(400,500),(800,450),(400,745),(850,745),(284,455),(1000,600),(900,410),(5,5)]:
        l=lab[s[1],s[0]]; bg|=(lab==l)&(l>0)
    return bg
for t in (72,85,100,115):
    bg=flood(t); print(t,[bool(bg[p[1],p[0]]) for p in [(260,500),(600,650),(700,740),(600,400)]], bg.sum())
bg=flood(100)
fg=~bg&~ban&~allm; n,lab,st,_=cv2.connectedComponentsWithStats(fg.astype(np.uint8)); chef=lab==(1+st[1:,4].argmax())
tray=chef&poly([(726,354),(768,359.5),(880,360.5),(1010,363),(1124,365),(1124,392),(1075,410),(772,404),(726,378)])
body=chef&~tray
head=body&poly([(380,90),(700,90),(720,450),(690,478),(662,492),(640,494),(600,497),(560,494),(530,486),(524,494),(505,498),(480,490),(380,470)])
hand=body&poly([(180,360),(330,360),(332,500),(302,528),(299,540),(304,553),(297,571),(280,586),(258,596),(248,596),(238,545),(180,500)])
def soft(m,s=.7): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
out={}
def save(name,rgb,a,pad=3):
    ys,xs=np.where(a>.01); x0,x1,y0,y1=max(0,xs.min()-pad),min(W,xs.max()+pad+1),max(0,ys.min()-pad),min(H,ys.max()+pad+1)
    o=np.dstack([rgb,np.clip(a*255,0,255)]).astype(np.uint8)[y0:y1,x0:x1]
    cv2.imwrite(f'L/{name}.png',o); out[name]=[int(x0),int(y0),int(x1-x0),int(y1-y0)]
os.makedirs('L',exist_ok=True)
# ---- momos, hidden parts finished from their neighbours
def sh(a,dx,dy): return np.roll(np.roll(a,dy,0),dx,1)
S={k:(im.copy(),M[k].copy()) for k in 'ACF'}
b=sh(im,55,-1); bm=sh(M['A'],55,-1)&(Y<361); v=M['B']&~M['A']&~M['D']; b[v]=im[v]; S['B']=(b,bm|v)
e=sh(im,-59,-2); em=sh(M['F'],-59,-2); em&=Y<364; v=M['E']&~M['C']&~M['F']; e[v]=im[v]; S['E']=(e,em|v)
d=im.copy(); mir=np.clip(2*907-X,0,W-1); d2=im[Y,mir]; v=M['D']&~M['C']; d[~v]=d2[~v]; S['D']=(d,M['D'])
for k,(c,m) in S.items():
    lim={"A":360,"B":360,"D":360.5,"C":362,"E":362.5,"F":363}[k]; m=m&(Y<lim)
    save('m'+k,c,soft(m))
# ---- tray, head, hand, body
save('tray',im,soft(tray)); save('head',im,soft(head)); save('hand',im,soft(hand))
bd=im.copy(); bm=body.copy(); 
bm&=~(hand&(Y<560))
nk=poly([(524,436),(658,436),(656,500),(528,500)])&head; bd[nk]=(88,150,232); bm=(bm&~head)|nk
for a,b_ in ((522,529),(652,659)):
    z=nk&(X>=a)&(X<b_); bd[z]=(12,12,14)
up=(Y>=388)&(Y<412)&(X>846)&(X<1010); src=np.repeat(bd[412:413],H,0); sm=np.repeat(bm[412:413],H,0); bd[up]=src[up]; bm=np.where(up,sm,bm)
save('body',bd,soft(bm))
save('banner',im,soft(ban))
np.savez('m.npz',ban=ban,chef=chef,allm=allm,tray=tray)
json.dump(out,open('L/pos.json','w')); print(out)
# contact sheet on blue
sheet=np.full((1500,1500,3),(200,120,40),np.uint8); x=y=10; rh=0
for k,(a,b_,w,h) in out.items():
    p=cv2.imread(f'L/{k}.png',-1); 
    if x+w>1490: x=10;y+=rh+10;rh=0
    if y+h>1500: break
    al=p[...,3:]/255.; sheet[y:y+h,x:x+w]=p[...,:3]*al+sheet[y:y+h,x:x+w]*(1-al); x+=w+10; rh=max(rh,h)
cv2.imwrite('sheet.png',sheet)
