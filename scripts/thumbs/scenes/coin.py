from kit import *
import bpy, math, random, os
D = bpy.data
FONT = os.path.join(os.path.dirname(os.path.abspath(__import__('kit').__file__)), 'Anton.ttf')
# Lettering of a coin: its name, at the size that fits the face.
SIZES = {1: 1.62, 2: 1.5, 3: 1.36, 4: 1.06, 5: .86, 6: .70}

def make(out, prev, tall, label='XRP', mood='break'):
    start(5); sc = bpy.context.scene; size = SIZES[len(label)]; broken = mood == 'break'
    def mat(n):
        m=D.materials.new(n);m.use_nodes=True;return m,m.node_tree,m.node_tree.nodes.get('Principled BSDF')
    def link(t,a,b):t.links.new(a,b)
    def silver(n,base,rough,worn=True):
        m,t,p=mat(n);p.inputs['Metallic'].default_value=1;p.inputs['Base Color'].default_value=(*base,1)
        tc=t.nodes.new('ShaderNodeTexCoord')
        n1=t.nodes.new('ShaderNodeTexNoise');n1.inputs['Scale'].default_value=5;n1.inputs['Detail'].default_value=12;n1.inputs['Roughness'].default_value=.7
        link(t,tc.outputs['Object'],n1.inputs['Vector'])
        r=t.nodes.new('ShaderNodeMapRange');r.inputs['From Min'].default_value=.3;r.inputs['From Max'].default_value=.75;r.inputs['To Min'].default_value=rough*.6;r.inputs['To Max'].default_value=rough*1.9
        link(t,n1.outputs[0],r.inputs['Value']);link(t,r.outputs[0],p.inputs['Roughness'])
        # fine scratches + dents
        mp=t.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(3,90,3);mp.inputs['Rotation'].default_value=(0,0,.7)
        link(t,tc.outputs['Object'],mp.inputs['Vector'])
        n2=t.nodes.new('ShaderNodeTexNoise');n2.inputs['Scale'].default_value=4;n2.inputs['Detail'].default_value=6;link(t,mp.outputs[0],n2.inputs['Vector'])
        n3=t.nodes.new('ShaderNodeTexNoise');n3.inputs['Scale'].default_value=26;n3.inputs['Detail'].default_value=8;link(t,tc.outputs['Object'],n3.inputs['Vector'])
        b1=t.nodes.new('ShaderNodeBump');b1.inputs['Strength'].default_value=.10;b1.inputs['Distance'].default_value=.01;link(t,n2.outputs[0],b1.inputs['Height'])
        b2=t.nodes.new('ShaderNodeBump');b2.inputs['Strength'].default_value=.22;b2.inputs['Distance'].default_value=.012;link(t,n3.outputs[0],b2.inputs['Height']);link(t,b1.outputs[0],b2.inputs['Normal']);link(t,b2.outputs[0],p.inputs['Normal'])
        # dark tarnish in the creases
        ao=t.nodes.new('ShaderNodeAmbientOcclusion');ao.inputs['Distance'].default_value=.10
        cr=t.nodes.new('ShaderNodeValToRGB');cr.color_ramp.elements[0].position=.35;cr.color_ramp.elements[0].color=(.13,.12,.115,1);cr.color_ramp.elements[1].position=.8;cr.color_ramp.elements[1].color=(*base,1)
        link(t,ao.outputs['AO'],cr.inputs['Fac']);link(t,cr.outputs[0],p.inputs['Base Color']);return m
    if broken: field=silver('field',(.17,.185,.215),.34);high=silver('high',(.86,.88,.92),.15);gold=silver('gold',(1.0,.93,.80),.10)
    else: field=silver('field',(.30,.155,.035),.30);high=silver('high',(1.0,.70,.25),.13);gold=silver('gold',(1.0,.90,.62),.10)
    def emis(n,c,s):
        m,t,p=mat(n);p.inputs['Base Color'].default_value=(0,0,0,1);p.inputs['Emission Color'].default_value=(*c,1);p.inputs['Emission Strength'].default_value=s;return m
    def obj(name,verts,faces,m):
        me=D.meshes.new(name);me.from_pydata(verts,[],faces);me.update();o=D.objects.new(name,me);sc.collection.objects.link(o);o.data.materials.append(m);return o
    def lathe(name,prof,m,N=720,reed=False):
        v=[];f=[];P=len(prof)
        for i in range(N):
            a=2*math.pi*i/N
            for r,z,e in prof:
                rr=r-(.014 if (reed and e and (i//3)%2) else 0);v.append((rr*math.cos(a),rr*math.sin(a),z))
        for i in range(N):
            for j in range(P):
                f.append((i*P+j,((i+1)%N)*P+j,((i+1)%N)*P+(j+1)%P,i*P+(j+1)%P))
        return obj(name,v,f,m)
    # coin lies in the xy plane, face toward +z. Solid ring profiles.
    T=.10
    rim=lathe('rim',[(.86,-T-.02,0),(.98,-T-.02,0),(1.0,-T,1),(1.0,T,1),(.985,T+.022,0),(.965,T+.03,0),(.90,T+.03,0),(.875,T+.018,0),(.86,T-.01,0)],high,reed=True)
    bpy.ops.mesh.primitive_cylinder_add(vertices=360,radius=.868,depth=2*T-.02,location=(0,0,0));body=bpy.context.object;body.data.materials.append(field)
    parts=[rim,body]
    ring=lathe('ring',[(.832,T-.03,0),(.846,T-.03,0),(.846,T+.004,0),(.839,T+.010,0),(.832,T+.004,0)],high,N=360);parts.append(ring)
    f=D.fonts.load(FONT)
    def text(s,size,y,ext,m,fo=f,z=T-.02):
        c=D.curves.new('t','FONT');c.body=s;c.font=fo;c.size=size;c.align_x='CENTER';c.align_y='CENTER';c.extrude=ext;c.bevel_depth=.008;c.bevel_resolution=3
        o=D.objects.new('t',c);sc.collection.objects.link(o);o.location=(0,y,z);bpy.context.view_layer.update()
        me=D.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));p=D.objects.new('txt',me);p.matrix_world=o.matrix_world.copy();sc.collection.objects.link(p);D.objects.remove(o);me.materials.clear();me.materials.append(m);return p
    parts.append(text(label,size,-.04,.12,gold))
    for i in range(60):
        a=2*math.pi*i/60;bpy.ops.mesh.primitive_uv_sphere_add(segments=14,ring_count=8,radius=.013,location=(.80*math.cos(a),.80*math.sin(a),T-.008));o=bpy.context.object;o.data.materials.append(high);parts.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    dots=parts[4:];
    for o in dots:o.select_set(True)
    bpy.context.view_layer.objects.active=dots[0];bpy.ops.object.join();parts=parts[:4]+[bpy.context.object]
    for o in parts:
        o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True);o.select_set(False)
        if o.name.startswith(('rim','ring')):
            bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent();bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False)
    if broken:
        # jagged crack line, top to bottom
        line=[];y=1.25;i=0
        while y>-1.25:
            line.append(((1 if i%2 else -1)*random.uniform(.0,.075)+y*.10+.05*math.sin(y*4)+random.uniform(-.03,.03)+.215*math.exp(-(y/.55)**2),y));y-=random.uniform(.06,.14);i+=1
        line.append((-.12,-1.3))
        def cutter(side):
            off=.0;pts=[(x+side*off,y) for x,y in line];poly=pts+[(side*2,-1.3),(side*2,1.3)];n=len(poly)
            v=[(x,y,-.5) for x,y in poly]+[(x+side*.0,y,.5) for x,y in poly]
            fs=[tuple(range(n)),tuple(range(n,2*n))]+[(k,(k+1)%n,n+(k+1)%n,n+k) for k in range(n)]
            o=obj('cut',v,fs,rough);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent();bpy.ops.object.mode_set(mode='OBJECT');o.select_set(False);return o
        rough,t,p=mat('rough');p.inputs['Metallic'].default_value=1;p.inputs['Roughness'].default_value=.55;p.inputs['Base Color'].default_value=(.55,.42,.32,1)
        nn=t.nodes.new('ShaderNodeTexNoise');nn.inputs['Scale'].default_value=30;nn.inputs['Detail'].default_value=10;bb=t.nodes.new('ShaderNodeBump');bb.inputs['Strength'].default_value=1;bb.inputs['Distance'].default_value=.03;link(t,nn.outputs[0],bb.inputs['Height']);link(t,bb.outputs[0],p.inputs['Normal'])
        p.inputs['Emission Color'].default_value=(1,.18,.02,1);p.inputs['Emission Strength'].default_value=2.2
        root=D.objects.new('root',None);sc.collection.objects.link(root)
        for side,(dx,dy,rot,yaw) in {-1:(-.075,-.02,.10,-.20),1:(.08,.05,-.12,.24)}.items():
            c=cutter(side);h=D.objects.new('half',None);sc.collection.objects.link(h);h.parent=root;h.location=(dx,dy,0);h.rotation_euler=(0,yaw,rot)
            for o in parts:
                n=o.copy();n.data=o.data.copy();sc.collection.objects.link(n);m=n.modifiers.new('b','BOOLEAN');m.operation='INTERSECT';m.object=c;m.solver='EXACT'
                bpy.context.view_layer.objects.active=n;n.select_set(True);bpy.ops.object.modifier_apply(modifier='b');n.select_set(False);n.parent=h
                print(side,o.name,len(n.data.polygons))
                for pl in n.data.polygons:pl.use_smooth=False
                bv=n.modifiers.new('bv','BEVEL');bv.width=.004;bv.segments=2;bv.limit_method='ANGLE';bv.angle_limit=.6
                bv.harden_normals=False
                bpy.context.view_layer.objects.active=n;n.select_set(True)
                try:bpy.ops.object.shade_auto_smooth(angle=.5)
                except Exception as e:print('smooth',e)
                n.select_set(False)
            c.hide_render=True;c.hide_viewport=True
        for o in parts:D.objects.remove(o)
        # molten core inside the gap
        lava,t,p=mat('lava');p.inputs['Base Color'].default_value=(.02,.005,.002,1);p.inputs['Roughness'].default_value=.6
        nz=t.nodes.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=13;nz.inputs['Detail'].default_value=9;rp=t.nodes.new('ShaderNodeValToRGB');e=rp.color_ramp.elements;e[0].position=.42;e[0].color=(.10,.004,.0,1);e[1].position=.60;e[1].color=(1,.24,.015,1);link(t,nz.outputs[0],rp.inputs['Fac']);link(t,rp.outputs[0],p.inputs['Emission Color']);p.inputs['Emission Strength'].default_value=11
        w=.17;L=[(x-w,y) for x,y in line if abs(y)<.93];Rr=[(x+w,y) for x,y in line if abs(y)<.93];n=len(L)
        core=obj('core',[(x,y,-.05) for x,y in L]+[(x,y,-.05) for x,y in Rr],[(k,k+1,n+k+1,n+k) for k in range(n-1)],lava);core.parent=root
        for yy in (-.6,-.2,.2,.6):
            l=D.lights.new('c','POINT');l.energy=7;l.color=(1,.32,.07);l.shadow_soft_size=.05;o=D.objects.new('c',l);sc.collection.objects.link(o);o.parent=root;o.location=(yy*.1,yy,.12)
    else:
        root=D.objects.new('root',None);sc.collection.objects.link(root)
        for o in parts: o.parent=root;smooth(o,.5)
    # stand it up
    root.rotation_euler=(math.radians(84),math.radians(6),math.radians(-17));root.location=(.0,0,1.0)
    # chunks and embers
    def chunk(loc,s,m):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=s,location=loc);o=bpy.context.object
        for v in o.data.vertices:v.co*=random.uniform(.45,1.25)
        o.scale=(1,random.uniform(.4,.9),random.uniform(.3,.8));o.rotation_euler=[random.uniform(0,6) for _ in range(3)];o.data.materials.append(m)
    for k in range(46 if broken else 0):
        a=random.uniform(0,6.28);d=random.uniform(.2,1.55);chunk((d*math.cos(a)*1.0,random.uniform(-1.3,.2),1+d*math.sin(a)*.95),random.choice([.012,.018,.022,.03,.045]),high)
    for k in range(38 if broken else 14):chunk((random.uniform(-1.3,1.3),random.uniform(-1.1,.5),.02),random.uniform(.012,.05),high)
    em=emis('ember',(1,.20,.02) if broken else (.25,1,.35),22)
    for k in range(150):
        o=chunk((random.uniform(-2.2,1.9),random.uniform(-2.2,1.6),random.uniform(0,2.6)),random.uniform(.003,.008),em)
    # floor
    fl,t,p=mat('floor');p.inputs['Base Color'].default_value=(.012,.010,.011,1);p.inputs['Roughness'].default_value=.22
    n1=t.nodes.new('ShaderNodeTexNoise');n1.inputs['Scale'].default_value=2.2;n1.inputs['Detail'].default_value=12;tc=t.nodes.new('ShaderNodeTexCoord');link(t,tc.outputs['Object'],n1.inputs['Vector']);mr=t.nodes.new('ShaderNodeMapRange');mr.inputs['From Min'].default_value=.35;mr.inputs['From Max'].default_value=.65;mr.inputs['To Min'].default_value=.06;mr.inputs['To Max'].default_value=.5;link(t,n1.outputs[0],mr.inputs['Value']);link(t,mr.outputs[0],p.inputs['Roughness'])
    b=t.nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=.25;b.inputs['Distance'].default_value=.03;link(t,n1.outputs[0],b.inputs['Height']);link(t,b.outputs[0],p.inputs['Normal'])
    bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,0));bpy.context.object.data.materials.append(fl)
    # back wall, faint red
    bk,t,p=mat('back');p.inputs['Base Color'].default_value=(.05,.02,.02,1) if broken else (.012,.05,.026,1);p.inputs['Roughness'].default_value=.9
    bpy.ops.mesh.primitive_plane_add(size=30,location=(0,5,0),rotation=(math.radians(90),0,0));bpy.context.object.data.materials.append(bk)
    def area(loc,to,size,en,col,sy=None):
        l=D.lights.new('a','AREA');l.energy=en;l.color=col;l.size=size
        if sy:l.shape='RECTANGLE';l.size_y=sy
        o=D.objects.new('a',l);sc.collection.objects.link(o);o.visible_camera=False;o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
    area((-3.2,-3.0,3.6),(0,0,1),1.6,190,(.80,.90,1),3)
    area((2.9,-2.4,2.2),(0,0,1),.5,70,(1,.93,.85),3)
    area((3.0,1.8,2.0),(0,0,1),1.2,260,(1,.16,.06) if broken else (.12,1,.35),3)
    area((-3.0,1.8,1.4),(0,0,1),1.0,170,(1,.12,.05) if broken else (.10,1,.30),3).visible_glossy=False
    area((.4,2.2,3.6),(.2,5,1.3),1.2,190,(1,.09,.03) if broken else (.06,1,.25)).visible_glossy=False
    area((-1.4,-5.2,3.0),(0,0,1.1),2.6,235,(.93,.96,1),1.2)
    area((1.4,-5.5,.6),(0,0,1.0),1.2,60,(1,.85,.75),1)
    shoot(out, prev, tall=tall, to=(-.80, 0, 1.06), world=(.02, .022, .03))
