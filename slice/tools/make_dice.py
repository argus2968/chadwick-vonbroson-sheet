# Headless Blender (bpy) script: models the six dice with bevelled edges and
# inlaid numerals, then exports each as compact JSON for the web stage.
#   python3 make_dice.py <out_dir> <font.ttf>
import bpy, bmesh, math, json, sys, base64, struct
from mathutils import Vector, Matrix

OUT = sys.argv[1]
FONT = sys.argv[2]

PHI = (1 + 5 ** 0.5) / 2


def tetra():
    return [Vector(v) for v in [(1, 1, 1), (1, -1, -1), (-1, 1, -1), (-1, -1, 1)]]


def cube():
    return [Vector((x, y, z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]


def octa():
    return [Vector(v) for v in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]]


def icosa():
    vs = []
    for a in (-1, 1):
        for b in (-PHI, PHI):
            vs += [Vector((0, a, b)), Vector((a, b, 0)), Vector((b, 0, a))]
    return vs


def dodeca():
    vs = [Vector((x, y, z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for a in (-1 / PHI, 1 / PHI):
        for b in (-PHI, PHI):
            vs += [Vector((0, a, b)), Vector((a, b, 0)), Vector((b, 0, a))]
    return vs


def d10():
    # pentagonal trapezohedron
    vs = []
    h = 0.105  # zig-zag height of the equator ring
    for i in range(10):
        ang = math.radians(36 * i)
        vs.append(Vector((math.cos(ang), math.sin(ang), h if i % 2 == 0 else -h)))
    # poles placed so each kite is planar
    c36 = math.cos(math.radians(36))
    pole = h * (1 + c36) / (1 - c36)
    vs += [Vector((0, 0, pole)), Vector((0, 0, -pole))]
    return vs


SPECS = {
    'd4': dict(verts=tetra, values=[1, 2, 3, 4], bevel=0.07, text=0.62),
    'd6': dict(verts=cube, values=[1, 2, 3, 4, 5, 6], bevel=0.085, text=0.80),
    'd8': dict(verts=octa, values=list(range(1, 9)), bevel=0.06, text=0.62),
    'd10': dict(verts=d10, values=list(range(0, 10)), bevel=0.05, text=0.50),
    'd12': dict(verts=dodeca, values=list(range(1, 13)), bevel=0.05, text=0.62),
    'd20': dict(verts=icosa, values=list(range(1, 21)), bevel=0.045, text=0.46),
}


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hull_mesh(name, verts):
    r = max(v.length for v in verts)
    verts = [v / r for v in verts]
    bm = bmesh.new()
    for v in verts:
        bm.verts.new(v)
    bm.verts.ensure_lookup_table()
    res = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.0), verts=bm.verts, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def face_table(bm, kind, values):
    faces = []
    for f in bm.faces:
        c = f.calc_center_median()
        n = f.normal.copy()
        # inradius: smallest distance from centre to an edge
        inr = min(((e.verts[0].co + e.verts[1].co) / 2 - c).length for e in f.edges)
        if kind == 'd6':
            e = f.edges[0]
            up = ((e.verts[0].co + e.verts[1].co) / 2 - c)
        elif kind == 'd10':
            # kite: point the numeral at the pole (the vertex farthest along |z|)
            v = max(f.verts, key=lambda q: abs(q.co.z))
            up = v.co - c
        else:
            v = max(f.verts, key=lambda q: (q.co - c).length)
            up = v.co - c
        up = (up - n * up.dot(n)).normalized()
        faces.append(dict(center=c, normal=n, up=up, inr=inr))
    # numbering: opposite faces add up to N+1 (0..9 on the d10 add up to 9)
    n = len(faces)
    if kind == 'd4':
        for i, f in enumerate(faces):
            f['value'] = values[i]
        return faces
    used = [False] * n
    order = sorted(range(n), key=lambda i: (-faces[i]['normal'].z, math.atan2(faces[i]['normal'].y, faces[i]['normal'].x)))
    lo, hi = 0, len(values) - 1
    # spread high and low numbers around the die instead of stacking them
    seq = []
    for k, i in enumerate(order):
        if used[i]:
            continue
        j = min((q for q in range(n) if not used[q] and q != i), key=lambda q: (faces[q]['normal'] + faces[i]['normal']).length)
        used[i] = used[j] = True
        seq.append((i, j))
    pairs = [(values[k], values[len(values) - 1 - k]) for k in range(len(values) // 2)]
    # interleave so neighbours differ: 1,20 / 19,2 / 3,18 ...
    for k, (i, j) in enumerate(seq):
        a, b = pairs[k]
        if k % 2:
            a, b = b, a
        faces[i]['value'] = a
        faces[j]['value'] = b
    return faces


def numeral(value, f, size, font, kind):
    txt = str(value)
    if kind in ('d10', 'd12', 'd20') and txt in ('6', '9'):
        txt += '.'
    cu = bpy.data.curves.new('n', 'FONT')
    cu.body = txt
    cu.font = font
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.extrude = 0.018
    cu.resolution_u = 3
    ob = bpy.data.objects.new('n', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    me = ob.data
    # centre on its own bounds (fonts sit off-centre) and scale to the face
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
    cx = (min(xs) + max(xs)) / 2; cy = (min(ys) + max(ys)) / 2
    hgt = max(ys) - min(ys); wid = max(xs) - min(xs)
    s = size * f['inr'] * 2 / max(hgt, wid * (0.72 if len(txt) > 1 else 0.5), 1e-6)
    s = min(s, size * f['inr'] * 2 / max(hgt, 1e-6))
    n = f['normal']; up = f['up']; right = up.cross(n).normalized()
    M = Matrix((right, up, n)).transposed().to_4x4()
    for v in me.vertices:
        p = Vector(((v.co.x - cx) * s, (v.co.y - cy) * s, v.co.z))
        v.co = (M @ p) + f['center'] + n * 0.0015
    ob.select_set(False)
    return ob


def pack(arr):
    return base64.b64encode(struct.pack('<%df' % len(arr), *arr)).decode()


def tris_of(ob, flat_from_face_area=None):
    me = ob.data
    me.calc_loop_triangles()
    try:
        cn = me.corner_normals
        getn = lambda li: cn[li].vector
    except Exception:
        getn = lambda li: me.loops[li].normal
    pos = []; nor = []
    for t in me.loop_triangles:
        for li in t.loops:
            v = me.vertices[me.loops[li].vertex_index].co
            n = getn(li)
            pos += [round(v.x, 4), round(v.y, 4), round(v.z, 4)]
            nor += [round(n.x, 3), round(n.y, 3), round(n.z, 3)]
    return pos, nor


def build(kind):
    clear()
    spec = SPECS[kind]
    font = bpy.data.fonts.load(FONT)
    bm = hull_mesh(kind, spec['verts']())
    faces = face_table(bm, kind, spec['values'])
    # bevel every edge for soft, light-catching rims
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=spec['bevel'], segments=3, profile=0.6, affect='EDGES', clamp_overlap=True)
    me = bpy.data.meshes.new(kind)
    bm.to_mesh(me); bm.free()
    body = bpy.data.objects.new(kind, me)
    bpy.context.scene.collection.objects.link(body)
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(40))
    except Exception:
        pass
    # the bevel shrinks each face: recompute inradius from the bevelled mesh
    for f in faces:
        best = None
        for p in me.polygons:
            if p.normal.dot(f['normal']) > 0.999 and (best is None or p.area > best.area):
                best = p
        if best is not None:
            c = Vector(best.center)
            vs = [me.vertices[i].co for i in best.vertices]
            inr = min(((vs[i] + vs[(i + 1) % len(vs)]) / 2 - c).length for i in range(len(vs)))
            f['inr'] = inr; f['center'] = c
    nums = [numeral(f['value'], f, spec['text'], font, kind) for f in faces]
    bpos, bnor = tris_of(body)
    npos = []; nnor = []
    for ob in nums:
        for p in ob.data.polygons:
            p.use_smooth = False
        a, b = tris_of(ob)
        npos += a; nnor += b
    out = dict(
        kind=kind,
        body=dict(count=len(bpos) // 3, pos=pack(bpos), nor=pack(bnor)),
        nums=dict(count=len(npos) // 3, pos=pack(npos), nor=pack(nnor)),
        faces=[dict(value=f['value'], normal=[round(x, 4) for x in f['normal']], up=[round(x, 4) for x in f['up']]) for f in faces],
    )
    with open(f'{OUT}/{kind}.json', 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))
    print(kind, 'body tris', len(bpos) // 9, 'numeral tris', len(npos) // 9, 'faces', len(faces))
    # keep a .blend of the d20 as the source model
    if kind == 'd20':
        bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/d20.blend')


for k in ['d4', 'd6', 'd8', 'd10', 'd12', 'd20']:
    build(k)
