"""Bake centre lines for the two glTF noodle sweeps using Blender's Python.
Run with blender --background --factory-startup --python tools/bake_pasta.py.
Positions in this file are in glTF coordinates, with +Y up.
"""
import json
from pathlib import Path
import numpy as np
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[1] / 'src/landing/models'
RADII = [.1156, .109, .118, .112]
BRIDGE = 19
SAMPLES = 304

def read_paths(name, sides):
    binary = (ROOT / name).read_bytes()
    n = int.from_bytes(binary[12:16], 'little')
    j = json.loads(binary[20:20+n])
    out = []
    group = next(g for g in j['nodes'] if g.get('name') == '01_Spaghetti')
    for i in group['children']:
        node = j['nodes'][i]
        attr = j['meshes'][node['mesh']]['primitives'][0]['attributes']['POSITION']
        a = j['accessors'][attr]
        view = j['bufferViews'][a['bufferView']]
        assert a['componentType'] == 5126 and a['type'] == 'VEC3'
        start = 28+n+view.get('byteOffset', 0)+a.get('byteOffset', 0)
        vertices = np.frombuffer(binary, '<f4', count=3*a['count'], offset=start).reshape((-1, 3))
        rings = vertices[:-2].reshape((-1,sides,3))[4:-4]
        centre = rings.mean(axis=1)
        assert np.abs(np.linalg.norm(rings-centre[:,None],axis=2)-RADII[len(out)]).max()<.0001
        t = np.r_[0,np.cumsum(np.linalg.norm(np.diff(centre,axis=0),axis=1))]
        line = np.column_stack([np.interp(np.linspace(0,t[-1],SAMPLES),t,col) for col in centre.T])
        out.append(line+group.get('translation',[0,0,0]))
    return np.array(out)

def route(first, last):
    # Feed each strand through one continuous path rather than blending its
    # position through another coil. The start and end windows reproduce the GLBs.
    n = SAMPLES
    start = first[:,::-1].copy()
    finish = last[:,::-1].copy()
    a,b = start[:,-1],finish[:,0]
    def unit(v):
        return v/np.linalg.norm(v,axis=1,keepdims=True)
    u = unit(a-start[:,-2])
    v = unit(finish[:,1]-b)
    t = np.linspace(0,1,BRIDGE+2)[1:-1,None]
    join = (1-t)**3*a[:,None]+3*(1-t)**2*t*(a+u*.36)[:,None]+3*(1-t)*t**2*(b-v*.31)[:,None]+t**3*b[:,None]
    path = np.concatenate([start,join,finish],axis=1)
    original = path.copy()
    count = path.shape[1]
    radii = np.repeat(RADII,count)
    target = np.ones((4,count-1))*.067
    target[:,:n-1] = np.linalg.norm(np.diff(start,axis=1),axis=2)
    target[:,-n+1:] = np.linalg.norm(np.diff(finish,axis=1),axis=2)
    # Resolve contact once along the entire route, including the section which
    # will become the bottom coil. The topology is then constant even in reverse.
    flat = path.reshape(-1,3)
    weight = np.full((1,count,1),.039)
    weight[:,n-16:n+BRIDGE+16]=.001
    for it in range(490):
        if it%10==0:
            tree=KDTree(len(flat))
            for i,v in enumerate(flat):tree.insert(v,i)
            tree.balance()
            pairs=[(i,j) for i,v in enumerate(flat) for _,j,_ in tree.find_range(v,.37)
                   if j>i and (j//count!=i//count or j-i>10)]
            a,b=np.asarray(pairs).T
        diff=flat[a]-flat[b]
        dist=np.maximum(np.linalg.norm(diff,axis=1),1.e-6)
        mask=dist<radii[a]+radii[b]+.022
        i,j=a[mask],b[mask]
        step=.105*diff[mask]*(((radii[i]+radii[j]+.022)/dist[mask]-1)[:,None])
        move=np.stack([np.bincount(i,w,minlength=len(flat))-np.bincount(j,w,minlength=len(flat)) for w in step.T],axis=1).reshape(path.shape)
        relax=min(1.,(490-it)/118)
        line=np.diff(path,axis=1)
        length=np.maximum(np.linalg.norm(line,axis=2),1e-7)
        adjust=.21*line*(1-target/length)[:,:,None]*relax
        move[:,:-1]+=adjust
        move[:,1:]-=adjust
        move[:,1:-1]+=.184*relax*(path[:,:-2]+path[:,2:]-2*path[:,1:-1])
        move+=weight*relax*(original-path)
        path+=np.clip(move,-.018,.018)
        floor=.205+np.asarray(RADII)[:,None]
        path[:,:,1]=np.maximum(path[:,:,1],floor)
    print('Minimum centre clearance',np.min(dist-radii[a]-radii[b]), 'max step',length.max())
    print('Endpoint changes', np.abs(original-path).max(),np.abs(original-path).mean())
    return path

if __name__=='__main__':
    first=read_paths('Dinner-Web.glb',16)
    last=read_paths('Dinner-plated-Web.glb',10)
    animation=route(first,last)
    assert np.max(np.abs(animation))<8.19
    payload=np.rint(animation*4000).astype('<i2')
    with (ROOT/'pasta.bin').open('wb') as file:
        file.write(np.array([BRIDGE,len(RADII),SAMPLES],dtype='<u2').tobytes())
        file.write(payload.tobytes())
    print('Baked',payload.shape,'at a resolution of 1/4000 scene unit')
