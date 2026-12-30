"""X11 pointer and an explicit allowlist of navigation keys and shortcuts."""
import ctypes as c
import json
import sys
import time

try:
    x = c.CDLL('libX11.so.6')
except OSError:
    sys.exit('未找到 libX11.so.6，Debian / Ubuntu 请安装 libx11-6')
x.XOpenDisplay.restype = c.c_void_p
display = c.c_void_p(x.XOpenDisplay(None))
if not display:
    sys.exit('无法连接 X11，请检查 DISPLAY 和会话权限')
root = x.XDefaultRootWindow(display)
win = c.c_ulong()
ref = c.byref

class ClassHint(c.Structure):
    _fields_ = [('name', c.c_void_p), ('cls', c.c_void_p)]

def app_name(handle):
    hint = ClassHint()
    if not x.XGetClassHint(display, handle, ref(hint)):
        return ''
    try:
        return c.string_at(hint.cls).decode(errors='replace') if hint.cls else ''
    finally:
        for field in (hint.name, hint.cls):
            if field:
                x.XFree(c.c_void_p(field))

def send(**action):
    print(json.dumps(action), flush=True)

if sys.argv[1]:
    target = json.loads(sys.argv[1])
    handle = int(target['windowId'])
    if app_name(handle) != target['app']:
        raise RuntimeError('Recorded window is no longer available')
    x.XRaiseWindow(display, handle)
    x.XSetInputFocus(display, handle, 2, 0)
    x.XSync(display, 0)
    time.sleep(.25)
    sys.exit()

def key(name):
    return x.XKeysymToKeycode(display, x.XStringToKeysym(name.encode()))

keys = {key(k):v for k,v in zip(('Return','Tab','Escape','Left','Up','Right','Down'),
                                 ('enter','tab','escape','left','up','right','down'))}
shortcuts = {key(k):k for k in 'acvxzsf'}
state = (c.c_ubyte*32)()
def down(code):
    return state[code//8] & (1 << (code%8))

last, previous, skip = 0, set(), True
import os
parent = os.getppid()
while parent > 1 and os.getppid() == parent:
    revert = c.c_int()
    x.XGetInputFocus(display, ref(win), ref(revert))
    if last != win.value:
        last = win.value
        app = app_name(last) if last>1 else ''
        skip = not app or 'utools' in app.lower()
        if not skip:
            send(kind='focus',app=app,windowId=last)
    a,b = c.c_ulong(), c.c_ulong()
    px,py,rx,ry,mask = (c.c_int() for _ in range(5))
    x.XQueryPointer(display,root,ref(a),ref(b),ref(px),ref(py),ref(rx),ref(ry),ref(mask))
    x.XQueryKeymap(display,state)
    mods = [m for bit,m in [(1,'shift'),(4,'control'),(8,'alt')] if mask.value & bit]
    allowed = {**keys,**shortcuts} if 'control' in mods else keys
    current = {v for k,v in allowed.items() if down(k)}
    for bit,name in [(256,'Click'),(1024,'RightClick')]:
        if mask.value & bit:
            current.add(name)
    if not skip:
        for name in current-previous:
            if name.endswith('Click'):
                send(kind='mouse',button=name,x=px.value,y=py.value)
            else:
                send(kind='key',key=name,mods=mods)
    previous=current
    time.sleep(.018)
