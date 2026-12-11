"""Real-ESRGAN RRDBNet (x4plus) forward pass in plain NumPy, reading the .pth weights without PyTorch."""
import sys, zipfile, pickle, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

def load_pth(path):
    zf = zipfile.ZipFile(path); names = zf.namelist(); root = names[0].split('/')[0]
    class U(pickle.Unpickler):
        def find_class(self, mod, name):
            if mod == 'torch._utils' and name == '_rebuild_tensor_v2':
                def rb(storage, offset, size, stride, *a):
                    arr = storage
                    return np.lib.stride_tricks.as_strided(arr[offset:], shape=size, strides=[s*arr.itemsize for s in stride]).copy()
                return rb
            if mod == 'collections' and name == 'OrderedDict':
                import collections; return collections.OrderedDict
            if mod == 'torch' and name.endswith('Storage'):
                return name
            return super().find_class(mod, name)
        def persistent_load(self, pid):
            _, stype, key, loc, n = pid
            dt = {'FloatStorage': np.float32, 'HalfStorage': np.float16}[stype if isinstance(stype,str) else stype.__name__]
            return np.frombuffer(zf.read(f'{root}/data/{key}'), dtype=dt)
    d = U(zf.open(f'{root}/data.pkl')).load()
    return d.get('params_ema', d.get('params', d))

W = {}

def init(path):
    W.update({k: v.astype(np.float32) for k, v in load_pth(path).items()})

def conv(x, name):
    w = W[name + '.weight']; b = W[name + '.bias']
    C, H, Wd = x.shape
    xp = np.pad(x, ((0,0),(1,1),(1,1)))
    cols = np.empty((C, 3, 3, H, Wd), np.float32)
    for i in range(3):
        for j in range(3):
            cols[:, i, j] = xp[:, i:i+H, j:j+Wd]
    out = w.reshape(w.shape[0], -1) @ cols.reshape(C*9, H*Wd)
    return (out + b[:, None]).reshape(-1, H, Wd)

lrelu = lambda x: np.where(x > 0, x, 0.2*x)
up = lambda x: x.repeat(2, 1).repeat(2, 2)

def rdb(x, p):
    x1 = lrelu(conv(x, p+'.conv1')); x2 = lrelu(conv(np.concatenate([x,x1]), p+'.conv2'))
    x3 = lrelu(conv(np.concatenate([x,x1,x2]), p+'.conv3')); x4 = lrelu(conv(np.concatenate([x,x1,x2,x3]), p+'.conv4'))
    return conv(np.concatenate([x,x1,x2,x3,x4]), p+'.conv5')*0.2 + x

def net(img):  # img HxWx3 float 0..1
    x = img.transpose(2,0,1).astype(np.float32)
    f = conv(x, 'conv_first'); b = f
    for i in range(23):
        o = b
        for r in (1,2,3): o = rdb(o, f'body.{i}.rdb{r}')
        b = o*0.2 + b
    f = f + conv(b, 'conv_body')
    f = lrelu(conv(up(f), 'conv_up1')); f = lrelu(conv(up(f), 'conv_up2'))
    return np.clip(conv(lrelu(conv(f, 'conv_hr')), 'conv_last'), 0, 1).transpose(1,2,0)
