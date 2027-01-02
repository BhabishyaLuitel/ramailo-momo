import numpy as np, cv2, json
im=cv2.imread('src.jpg'); H,W=im.shape[:2]; Y,X=np.mgrid[:H,:W].astype(np.float32)
z=np.load('m.npz'); ban,chef,allm=z['ban'],z['chef'],z['allm']
B,G,R=[im[...,k].astype(int) for k in range(3)]
dil=lambda m,k: cv2.dilate(m.astype(np.uint8),np.ones((k,k)))>0
cover=dil(ban|chef|allm,7)
c0=(625.,624.); rr=np.hypot(X-c0[0],Y-c0[1])
# outer ring radii
for a in (0,90,180,270,45,135): 
    t=np.deg2rad(a); s=[(int(r)) for r in range(560,635) if 0<=int(c0[0]+r*np.cos(t))<W and 0<=int(c0[1]+r*np.sin(t))<H and G[int(c0[1]+r*np.sin(t)),int(c0[0]+r*np.cos(t))]<60]; print(a,s[:1],s[-1:])
cream=(R>225)&(G>205)&(B>165)
inner=rr<582
# disc: coloured pixels near the middle
c1=(627.,640.); r1=np.hypot(X-c1[0],Y-c1[1])
discvis=~cover&(r1<425)&~cream&(R-B>90)&(Y<770)
n,lab,st,_=cv2.connectedComponentsWithStats(discvis.astype(np.uint8)); big=np.isin(lab,[i for i in range(1,n) if st[i,4]>400]); discvis&=big
# keep mountains, steam and temples out: brown lines, steam, and dark red outside the disc
for bx in [(840,150,990,290),(60,560,222,790),(1028,500,1200,790)]: discvis[bx[1]:bx[3],bx[0]:bx[2]]=False
def smooth(val,mask,lev=9):
    # pyramid fill
    v=val.astype(np.float32)*mask[...,None]; w=mask.astype(np.float32); P=[(v,w)]
    for _ in range(lev):
        v=cv2.pyrDown(v); w=cv2.pyrDown(w); P.append((v,w))
    o=P[-1][0]/np.maximum(P[-1][1],1e-4)[...,None]
    for v,w in P[-2::-1]:
        o=cv2.resize(o,(v.shape[1],v.shape[0]),interpolation=cv2.INTER_LINEAR); k=np.clip(w,0,1)[...,None]; o=np.where(k>1e-3,(v/np.maximum(w,1e-4)[...,None])*k+o*(1-k),o)
    return o
ri=np.clip(r1.astype(int),0,460); prof=np.zeros((461,3),np.float32); ok=np.zeros(461,bool)
red=discvis&(G<110)
for r in range(461):
    q=red&(ri==r)
    if q.sum()>15: prof[r]=np.median(im[q],0); ok[r]=True
idx=np.arange(461); 
for k in range(3): prof[:,k]=np.interp(idx,idx[ok],prof[ok,k])
prof=cv2.GaussianBlur(prof,(1,0+41),8); rad=prof[ri]
res=smooth(im.astype(np.float32)-rad,red&~cover)
disc=np.clip(rad+res,0,255)
solid=(r1<393)
dm=np.where(cover,solid,discvis|((r1<380)&(Y<765)))
hole=(X<306)&(Y<500); dm&=~(hole&~discvis&(r1>372)); solid&=(Y<1000)&~(hole&(r1>372)); dm&=Y<1000
# hide the join at the edge of the covered part
d=disc.copy(); d[~cover&dm]=im[~cover&dm]
da=cv2.GaussianBlur((dm|(solid&(Y>=755))).astype(np.float32),(0,0),.8)
def save(n,rgb,a):
    ys,xs=np.where(a>.01); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    cv2.imwrite(f'L/{n}.png',np.dstack([np.clip(rgb,0,255),np.clip(a*255,0,255)]).astype(np.uint8)[y0:y1,x0:x1]); return [int(x0),int(y0),int(x1-x0),int(y1-y0)]
pos=json.load(open('L/pos.json')); pos['disc']=save('disc',d,da)
# temples
tm=np.zeros((H,W),bool)
tm[560:800,55:232]=True; tm[505:800,1020:1200]=True
tm&=(R-G>70)&(G<95)&~cover&(rr<578)&(~discvis)
tm|=(ban&(Y<800)&(((X<215)&(X>100))|((X>1040)&(X<1140))))
n,lab,st,_=cv2.connectedComponentsWithStats(dil(tm,3).astype(np.uint8)); tm&=np.isin(lab,[i for i in range(1,n) if st[i,4]>500])
for n,sel in (('templeL',X<400),('templeR',X>800)):
    t=im.astype(np.float32).copy(); t[ban]=(8,8,120); pos[n]=save(n,t,cv2.GaussianBlur((tm&sel).astype(np.float32),(0,0),.7)*1.15)
# tagline
tag=(rr<580)&(Y>1019)&(Y<1170)&(X>290)&(X<980); g=im.mean(2); ta=np.clip((225-G)/150.,0,1)*tag
pos['tag']=save('tag',im,ta)
# base: cream everywhere inside, mountains kept, ring kept and completed
bad=dil(cover|dm|(da>.02),7)|dil(tm,7)|dil(ta>.05,7)
bad|=dil(discvis,9)
steam=np.zeros((H,W),bool); steam[155:292,845:985]=(R-B)[155:292,845:985]>90; bad|=dil(steam,7)
bad|=(r1<432)&~cream
for bx in [(50,560,232,800),(1020,500,1200,800)]: bad[bx[1]:bx[3],bx[0]:bx[2]]|=dil(~cream,5)[bx[1]:bx[3],bx[0]:bx[2]]
ins=inner&~bad; fill=smooth(im,ins&cream)
b=im.astype(np.float32).copy(); b[inner&bad]=fill[inner&bad]
# ring under the banner
rok=~cover&(rr>=578)&(rr<626); p2=np.zeros((640,3),np.float32)
for r in range(570,640):
    q=~dil(ban,9)&(rr.astype(int)==r); p2[r]=np.median(im[q],0)
q=dil(ban,9)&(rr>=578); b[q]=p2[np.clip(rr[q].astype(int),0,639)]
ba=np.clip((621.5-rr)/1.5,0,1); pos['base']=save('base',b,ba)
n,lab,st,_=cv2.connectedComponentsWithStats(steam.astype(np.uint8)); L=sorted([i for i in range(1,n) if st[i,4]>300],key=lambda i:st[i,0])
for j,i in enumerate(L):
    a=np.clip(((R-B)-50)/110.,0,1)*dil(lab==i,5); t=np.zeros((H,W,3),np.float32); t[:]=(38,158,244); pos[f's{j+1}']=save(f's{j+1}',t,a)
json.dump(pos,open('L/pos.json','w')); print({k:pos[k] for k in('disc','templeL','templeR','tag','base')})
def comp(names,col=255):
    o=np.full((H,W,3),col,np.float32)
    for k in names:
        x,y,w,h=pos[k]; p=cv2.imread(f'L/{k}.png',-1).astype(np.float32); a=p[...,3:]/255; o[y:y+h,x:x+w]=p[...,:3]*a+o[y:y+h,x:x+w]*(1-a)
    return o.astype(np.uint8)
full=['base','disc','templeL','templeR','tag','body','head','hand','mB','mE','mD','mA','mF','mC','tray','s1','s2','s3','banner']
a=comp(['base','tag']);b=comp(['base','disc','templeL','templeR','tag']);c=comp(full); 
df=cv2.absdiff(c,im)
cv2.imwrite('p.png',cv2.resize(np.vstack([np.hstack([a,b]),np.hstack([c,255-df])]),(1800,1800),interpolation=cv2.INTER_AREA))
