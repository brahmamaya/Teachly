# Trains the line reader (CRNN + CTC) for Physica Notes' handwriting to text. Input: a line 32 px high, white ink on
# black. Output per 4 px column: a character or blank. Exported to int8 by export_line.py for src/hwr/net.ts.
import glob, math, random, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F

torch.set_num_threads(4); torch.manual_seed(0); random.seed(0)
CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 =+-/().,?!:'"
IDX = {c: i + 1 for i, c in enumerate(CHARS)}

def load(paths):
    ims, labs = [], []
    for p in paths:
        z = np.load(p); d, w = z['data'], z['widths']; o = 0
        for i, wi in enumerate(w):
            ims.append(d[o:o + wi * 32].reshape(wi, 32).T); o += wi * 32
        labs += list(z['labels'])
    keep = [i for i in range(len(ims)) if ims[i].shape[1] // 4 >= len(labs[i]) * 1.3 + 2]
    return [ims[i] for i in keep], [str(labs[i]) for i in keep]

class Net(nn.Module):
    def __init__(s, n=len(CHARS) + 1):
        super().__init__()
        def blk(i, o): return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU())
        s.c1, s.c2, s.c3, s.c4, s.c5 = blk(1, 32), blk(32, 64), blk(64, 128), blk(128, 128), blk(128, 160)
        s.proj = nn.Linear(320, 192)
        s.rnn = nn.LSTM(192, 160, num_layers=2, bidirectional=True, batch_first=True, dropout=0.2)
        s.out = nn.Linear(320, n)
    def forward(s, x):
        x = F.max_pool2d(s.c1(x), 2); x = F.max_pool2d(s.c2(x), 2)
        x = F.max_pool2d(s.c4(s.c3(x)), (2, 1)); x = F.max_pool2d(s.c5(x), (2, 1))  # B,160,2,T
        b, c, h, t = x.shape
        x = F.relu(s.proj(x.permute(0, 3, 1, 2).reshape(b, t, c * h)))
        return s.out(s.rnn(x)[0])  # B,T,n

def batches(ims, labs, bs, shuffle=True):
    order = sorted(range(len(ims)), key=lambda i: ims[i].shape[1] + (random.random() * 40 if shuffle else 0))
    bl = [order[i:i + bs] for i in range(0, len(order), bs)]
    if shuffle: random.shuffle(bl)
    for b in bl:
        W = max(ims[i].shape[1] for i in b); W = (W + 3) // 4 * 4
        x = np.zeros((len(b), 1, 32, W), np.float32)
        for k, i in enumerate(b): x[k, 0, :, :ims[i].shape[1]] = ims[i] / 255.0
        yield torch.tensor(x), [labs[i] for i in b], torch.tensor([ims[i].shape[1] // 4 for i in b])

def augment(x):
    # thicker / thinner ink, a little blur and noise
    r = random.random()
    if r < 0.2: x = F.max_pool2d(x, 3, 1, 1)
    if random.random() < 0.3: x = F.avg_pool2d(x, 3, 1, 1) * 1.3
    return (x + torch.randn_like(x) * 0.03).clamp(0, 1)

def greedy(lp):
    out = []
    for seq in lp.argmax(-1).tolist():
        s, prev = [], 0
        for k in seq:
            if k != prev and k: s.append(CHARS[k - 1])
            prev = k
        out.append(''.join(s))
    return out

def cer(a, b):
    d = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, cb in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (ca != cb))
    return d[len(b)]

def evaluate(net, ims, labs):
    net.eval(); e = n = ok = 0
    with torch.no_grad():
        for x, l, _ in batches(ims, labs, 64, False):
            for p, t in zip(greedy(net(x)), l): e += cer(p, t); n += len(t); ok += p == t
    net.train(); return e / n, ok / len(ims)

if __name__ == '__main__':
    E = int(sys.argv[1]); t0 = time.time()
    tr = load(sorted(glob.glob('/tmp/hf/data/tr*.npz'))[:8] + sorted(glob.glob('/tmp/hf/data/tf*.npz'))); te = load(sorted(glob.glob('/tmp/hf/data/te*.npz')))
    print('train', len(tr[0]), 'test', len(te[0]), flush=True)
    net = Net(); ctc = nn.CTCLoss(zero_infinity=True)
    if len(sys.argv) > 2: net.load_state_dict(torch.load(sys.argv[2]))
    steps = E * (len(tr[0]) // 48 + 1)
    opt = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=1e-4)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3 if len(sys.argv) <= 2 else 4e-4, total_steps=steps, pct_start=0.15)
    step = 0
    for ep in range(E):
        for x, l, tl in batches(*tr, 48):
            lp = net(augment(x)).log_softmax(-1).permute(1, 0, 2)
            tgt = torch.tensor([IDX[c] for s in l for c in s]); ll = torch.tensor([len(s) for s in l])
            loss = ctc(lp, tgt, tl.clamp(max=lp.shape[0]), ll)
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 5); opt.step(); sch.step(); step += 1
            if step % 500 == 0: print(f'step {step}/{steps} loss {loss.item():.3f} {round(time.time() - t0)}s', flush=True)
        c, a = evaluate(net, *te)
        print(f'epoch {ep} test CER {c:.4f} lines exact {a:.3f} {round(time.time() - t0)}s', flush=True)
        torch.save(net.state_dict(), f'/tmp/hf/line{"ft" if len(sys.argv) > 2 else ""}{ep}.pt')
