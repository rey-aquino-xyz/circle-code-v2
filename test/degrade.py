# Simulates a camera looking at a phone screen. Same random settings for every code type.
# Default: circle and QR codes in test/out. Options pick other code types, conditions and folders.
import argparse, os, numpy as np, cv2
ap = argparse.ArgumentParser()
ap.add_argument('--dir', default='test/out', help='folder holding src/; results go in c0, c1, ...')
ap.add_argument('--kinds', default='circle,qr', help='image name prefixes in src/')
ap.add_argument('--only', default='', help='comma-separated condition numbers, as in c0, c1, ... (default: all)')
ap.add_argument('--count', type=int, default=0, help='at most this many images per condition')
args = ap.parse_args()

def shot(img, seed, size=(420, 600), tilt=(0, 30), blur=(0, 1.2), noise=(0, 6), glare=0.0, cover=0.0, contrast=(0.8, 1.0)):
    r = np.random.default_rng(seed)
    W, H = 1280, 720
    s = r.uniform(*size)
    img = cv2.resize(img, (int(s), int(s)), interpolation=cv2.INTER_AREA)
    if cover:                                     # a grey blob over part of the code (finger, reflection)
        side = int(s * np.sqrt(cover))
        x, y = int(r.uniform(.2, .8) * s - side / 2), int(r.uniform(.2, .8) * s - side / 2)
        cv2.rectangle(img, (x, y), (x + side, y + side), 150, -1)
    n = img.shape[0]
    th, ph, axis = r.uniform(0, 2 * np.pi), np.radians(r.uniform(*tilt)), r.uniform(0, 2 * np.pi)
    c = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], float) * s / 2
    Rz = np.array([[np.cos(th), -np.sin(th), 0], [np.sin(th), np.cos(th), 0], [0, 0, 1]])
    k = np.array([np.cos(axis), np.sin(axis), 0])
    Rt = cv2.Rodrigues(k * ph)[0]
    p = c @ Rz.T @ Rt.T
    f = 1100.0
    dst = p[:, :2] * (f / (f + p[:, 2:3])) + [W / 2 + r.uniform(-60, 60), H / 2 + r.uniform(-30, 30)]
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [n, 0], [n, n], [0, n]]), np.float32(dst))
    bg = int(r.uniform(40, 190))
    out = cv2.warpPerspective(img, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=bg).astype(np.float32)
    lo = r.uniform(*contrast)
    out = 128 + (out - 128) * lo
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    a = r.uniform(0, 2 * np.pi)
    out += ((xx - W / 2) * np.cos(a) + (yy - H / 2) * np.sin(a)) / W * r.uniform(0, 60)
    if glare:
        gx, gy = dst.mean(0) + r.uniform(-.25, .25, 2) * s
        out += glare * np.exp(-(((xx - gx) ** 2 + (yy - gy) ** 2) / (2 * (s * .13) ** 2)))
    sig = r.uniform(*blur)
    if sig > 0.05: out = cv2.GaussianBlur(out, (0, 0), sig)
    out += r.normal(0, r.uniform(*noise), out.shape)
    out = np.clip(out, 0, 255).astype(np.uint8)
    ok, buf = cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, int(r.uniform(65, 90))])
    return cv2.imdecode(buf, 0)

CONDITIONS = {
    'everyday (all 500)': (500, {}),
    'tilted 45 deg':      (100, dict(tilt=(45, 45))),
    'tilted 55 deg':      (100, dict(tilt=(55, 55))),
    'small, 300 px':      (100, dict(size=(300, 300))),
    'small, 220 px':      (100, dict(size=(220, 220))),
    'blurry, sigma 2.5':  (100, dict(blur=(2.5, 2.5))),
    'blurry, sigma 3.5':  (100, dict(blur=(3.5, 3.5))),
    'strong glare':       (100, dict(glare=170)),
    '5% covered':         (100, dict(cover=.05)),
    '12% covered':        (100, dict(cover=.12)),
    'low contrast':       (100, dict(contrast=(.3, .3))),
}
only = [int(n) for n in args.only.split(',') if n]
for c, (name, (count, kw)) in enumerate(CONDITIONS.items()):
    if only and c not in only: continue
    count = min(count, args.count) if args.count else count
    d = f'{args.dir}/c{c}'
    os.makedirs(d, exist_ok=True)
    open(f'{d}/name', 'w').write(f'{count}\t{name}')
    for kind in args.kinds.split(','):
        for i in range(count):
            src = cv2.imread(f'{args.dir}/src/{kind}_{i}.png', 0)
            cv2.imwrite(f'{d}/{kind}_{i}.png', shot(src, 1000 * c + i, **kw), [cv2.IMWRITE_PNG_COMPRESSION, 1])
print('images ready')
