# Writes line.bin for src/hwr/net.ts: "HWR1", then per tensor [nOut][nIn] int32, nOut float32 scales, nOut float32
# biases, int8 weights (row-major, per-row scale), padded to 4 bytes. Batch norm is folded into the convolutions.
import struct, sys, numpy as np, torch
sys.path.insert(0, '/tmp/hf')
from train_line import Net
sd = torch.load(sys.argv[1] if len(sys.argv) > 1 else '/tmp/hf/line.pt', map_location='cpu')
net = Net(); net.load_state_dict(sd); net.eval()
out = [b'HWR1']
def put(w, b):
    w = w.detach().double().reshape(w.shape[0], -1).numpy(); b = b.detach().double().numpy()
    sc = np.abs(w).max(1) / 127; sc[sc == 0] = 1
    q = np.clip(np.round(w / sc[:, None]), -127, 127).astype(np.int8)
    raw = q.tobytes(); raw += b'\0' * (-len(raw) % 4)
    out.append(struct.pack('<ii', *w.shape) + sc.astype('<f4').tobytes() + b.astype('<f4').tobytes() + raw)
for c in [net.c1, net.c2, net.c3, net.c4, net.c5]:
    conv, bn = c[0], c[1]
    g = bn.weight / torch.sqrt(bn.running_var + bn.eps)
    put(conv.weight * g[:, None, None, None], bn.bias - bn.running_mean * g)
put(net.proj.weight, net.proj.bias)
for l in range(2):
    for sfx in ['', '_reverse']:
        r = net.rnn
        put(getattr(r, f'weight_ih_l{l}{sfx}'), getattr(r, f'bias_ih_l{l}{sfx}') + getattr(r, f'bias_hh_l{l}{sfx}'))
        whh = getattr(r, f'weight_hh_l{l}{sfx}'); put(whh, torch.zeros(whh.shape[0]))
put(net.out.weight, net.out.bias)
data = b''.join(out); open(sys.argv[2] if len(sys.argv) > 2 else '/tmp/hf/line.bin', 'wb').write(data)
print('bytes', len(data))
