"""Which piece of which recording becomes which sound; read by build-sfx.py."""

# ---- what is what: name -> (takes, {rate, loop}); a text means "the same as that one" ----

def bat(n: int, m: int) -> np.ndarray:
    """A cork ball on willow, with the weight of a full stroke under it."""
    ball = hit("93620411", n, 0.16, gap=0.25, high=220, fall=0.12)
    wood = hit(1389, m, 0.2, high=110, low=2600, fall=0.16)
    crack = hit(1488, m % 4, 0.05, high=900, low=5200, fall=0.045, rate=0.62)
    return bent(mix((ball, 1), (wood, 0.75), (crack, 0.4)))


def wicket(seed: int) -> np.ndarray:
    """Three stumps and two bails: sticks that knock together and fall."""
    r = np.random.default_rng(seed)
    parts = [(hit(1389, 8 + seed % 4, 0.16, high=140, low=3600, fall=0.13), 0.9)]
    t = 0.012
    for i in range(9):
        stick = hit([1488, 1489][i % 2], int(r.integers(4)), 0.12, high=260, low=6500, fall=0.1,
                    rate=float(r.uniform(0.5, 0.82)))
        parts.append((stick, float(r.uniform(0.35, 0.75)) * 0.86**i, t))
        t += float(r.uniform(0.02, 0.075)) * (1 + 0.16 * i)
    return bent(mix(*parts))


def post(name: int, rate: float) -> np.ndarray:
    """A hollow steel tube with a ball on it."""
    # A bar on the ground is higher than a goal: slower, and without its shrill top.
    ring = hit(name, 0, 0.9, high=180, low=2400, rate=rate, fall=0.75)
    ball = hit(1044, 1, 0.12, high=70, low=900, fall=0.1)
    return bent(mix((ring, 1), (ball, 0.8)), 0.6)


def netting(k: int) -> np.ndarray:
    """The ball pulls the net tight, and the cords run through the rings."""
    cords = at(1818 + k, 0.1, 0.62, high=350, low=5200, rise=0.03, fall=0.45)
    bag = hit(576, k, 0.3, high=60, low=1300, fall=0.25)
    return mix((bag, 1), (cords, 0.55, 0.02))


def bounce(name, n: int, long=0.22, **how) -> np.ndarray:
    return bent(hit(name, n, long, **{"fall": long * 0.8, **how}))


def crowd(name, second, long, fall, rise=0.02, low=0):
    x = at(name, second, long, high=110, low=low, rise=rise, fall=fall, channels=2)
    return tilt(calmed(x, 700, 3), 3400, -4)


# A crowd holds little above 12 kHz: unpacked at half the rate it needs half the memory.
FAR = {"rate": 88, "half": True}
KICKS = [(1044, n) for n in range(5)]
# The referee's whistle: recording, second, length
SHORT = [("b56a3101", 0.025, 0.3), (1141, 0.535, 0.32), (1142, 1.855, 0.35), (1142, 4.915, 0.2)]
LONG = [(1141, 2.565, 0.86), (1141, 11.615, 1.22), (1142, 3.355, 0.73)]
RECIPES["sports"] = {
    # Football
    "ball-kick": lambda: [bounce(k, n, 0.24, high=45) for k, n in KICKS]
    + [bounce("58196449", 0, 0.24, high=45), bounce("edf69533", 0, 0.2, high=45)],
    "ball-catch": lambda: [bounce("04191959", n, 0.16, high=90, low=5200) for n in (12, 17, 20, 21, 25)],
    "goal-post": lambda: [post(234, 0.45), post(235, 0.5), post(1773, 0.62)],
    "goal-net": lambda: [netting(k) for k in range(4)],
    "bounce-futsal-turf": lambda: [bounce(1045, n, 0.2, high=50, low=2600) for n in (0, 2, 4)],
    "bounce-futsal-grass": "bounce-futsal-turf",
    "bounce-football-turf": "bounce-futsal-turf",
    "bounce-football-grass": "bounce-futsal-turf",
    "bounce-futsal-clay": "bounce-futsal-turf",
    "bounce-football-clay": "bounce-futsal-turf",
    "bounce-futsal-concrete": lambda: [bounce(1045, n, 0.24, high=60) for n in (0, 2, 4)],
    "bounce-football-concrete": "bounce-futsal-concrete",
    "bounce-futsal-tile": "bounce-futsal-concrete",
    "bounce-football-tile": "bounce-futsal-concrete",
    "bounce-futsal-wood": lambda: [
        bent(at(1825, 0.055, 0.36, high=60, fall=0.28)),
        bent(at(1826, 0.0, 0.28, high=60, fall=0.22)),
        bent(at(1825, 0.055, 0.34, high=60, low=3800, fall=0.26, rate=0.9)),
    ],
    "bounce-football-wood": "bounce-futsal-wood",
    # Cricket
    "cricket-bat": lambda: [bat(n, m) for n, m in ((5, 1), (20, 11), (6, 8), (23, 12), (2, 10))],
    "cricket-edge": lambda: [
        bent(hit("93620411", n, 0.09, gap=0.25, high=900, fall=0.075)) for n in (7, 8, 12, 19)
    ],
    "cricket-stumps": lambda: [wicket(s) for s in range(4)],
    "bounce-cricket-turf": lambda: [
        bounce(1389, n, 0.14, high=80, low=1000) for n in (0, 5, 6, 7)
    ],
    "bounce-cricket-grass": "bounce-cricket-turf",
    "bounce-cricket-clay": "bounce-cricket-turf",
    "bounce-tape-concrete": lambda: [bounce(584, n, 0.16, high=90) for n in (0, 2, 6, 16)],
    "bounce-tape-turf": lambda: [bounce(584, n, 0.14, high=80, low=1900) for n in (1, 4, 8, 17)],
    "bounce-tape-grass": "bounce-tape-turf",
    "bounce-tape-clay": "bounce-tape-turf",
    "bounce-tape-tile": "bounce-tape-concrete",
    # Basketball and rackets: the same moment, a real ball
    "bounce-basketball-concrete": lambda: [
        bounce("d6fb1060", n, 0.3, high=45) for n in range(1, 5)
    ] + [bounce("d9e9f12c", n, 0.3, high=45) for n in (8, 9)],
    "bounce-basketball-tile": "bounce-basketball-concrete",
    "bounce-basketball-wood": "bounce-basketball-concrete",
    "basket-board": lambda: [
        bent(at("61b91ac0", 0.078, 0.5, high=60, fall=0.4, rate=r)) for r in (1.0, 0.95, 1.06)
    ],
    "racket-hit": lambda: [bounce(537, n, 0.16, high=250) for n in range(4)],
    # The referee
    "whistle": lambda: [at(k, s, long, high=900, low=9000, rise=0.004, fall=0.05)
                        for k, s, long in SHORT],
    "whistle-long": lambda: [at(k, s, long, high=900, low=9000, rise=0.004, fall=0.09)
                             for k, s, long in LONG],
    # People
    "crowd-ooh": (lambda: [
        crowd("5fff65d5", 0.62, 3.2, 1.6), crowd("f8308282", 4.35, 4.0, 2.2),
        crowd("46ac5444", 5.95, 4.0, 2.2), crowd("1d134b41", 0.75, 3.6, 2.2),
    ], FAR),
    "crowd-roar": (lambda: [
        crowd("323419b8", 3.72, 6.0, 3.4), crowd("6b7c55b5", 3.8, 6.0, 3.4),
        crowd("cfa6e491", 0.3, 5.0, 2.6), crowd("35ad127e", 26.85, 5.2, 2.8),
    ], FAR),
    "crowd-hum": (lambda: [
        slot(crowd("89113ba8", s, 6.0, 0.1, low=5200)) for s in (0.5, 5.5, 9.5)
    ] + [slot(crowd("5661f73b", s, 6.0, 0.1, low=5200)) for s in (8.5,)], {"rate": 80}),
    "applause": (lambda: [
        crowd(3517, 1.7, 5.6, 2.6), crowd(3518, 1.9, 5.0, 2.4), crowd(3522, 1.9, 6.0, 2.8),
        crowd(814, 0.6, 5.4, 2.4),
    ], FAR),
    "cricket-appeal": (lambda: [
        crowd("bdebc4f6", 0.48, 1.7, 0.6), crowd("bdebc4f6", 2.4, 1.5, 0.6),
    ], FAR),
}


def spots(name, seconds, long, **how):
    return [hit(name, n, long, **how) for n in seconds]


def shut(k: int, door: int) -> np.ndarray:
    """The handle, the leaf that swings, and it shuts: when the picture shows it (0.575 s)."""
    handle = hit(2418 + k % 3, 0, 0.2, high=200, low=4000, fall=0.15)
    air = level(at(1795, 0.0, 0.5, high=60, low=420, rise=0.4, fall=0.06))
    return mix((handle, 0.09), (air, 0.08, 0.07), (hit(door, 1 if door == 2423 else 0, 0.8, high=50, low=6500, fall=0.5), 1, 0.5735))


# Soft, short clicks of real switches and pens
RECIPES["start"] = {
    "ui-click": lambda: [hit(n, 0, 0.09, high=300, low=5200, fall=0.07) for n in (1735, 1738, 1742)],
    "ui-toggle": lambda: spots(540, (0, 6, 8), 0.1, high=250, low=4800, fall=0.08),
    "door-open": lambda: [hit(n, 0, 0.9, high=70, low=6500, fall=0.4) for n in (2418, 2419, 2420)],
    "door-close": lambda: [shut(n, k) for n, k in enumerate((2421, 2422, 2423, 2424))],
    "air": (lambda: [bed(904, 100, 30, high=70, low=900)], {"loop": 1.5, "rate": 40}),
    "leaves": (lambda: [bed(904, 40, 30, high=250, low=7000)], {"loop": 1.5, "rate": 56}),
}
RECIPES["ui"] = {
    "ui-confirm": lambda: spots(810, (0, 5, 8), 0.12, high=250, low=5200, fall=0.09),
    "ui-back": lambda: spots(613, (2, 9, 13), 0.12, high=200, low=3000, fall=0.09, rate=0.8),
}


def passing(name, second, long, **how):
    return at(name, second, long, high=60, rise=long * 0.35, fall=long * 0.4, **how)


LONG_BED = 23  # s


def traffic(seed: int) -> np.ndarray:
    """A road far away: real cars and motorbikes that pass, one over the other."""
    r = np.random.default_rng(seed)
    cars = [passing(2986, 3, 13, low=1100), passing(2987, 2, 12, low=1100),
            passing(2988, 1, 12, low=1100), passing(2989, 4, 12, low=1100),
            passing(2990, 6, 13, low=1100)]
    bikes = [passing(533, 0.5, 4, low=1300), passing(906, 1, 7, low=1300)]
    pieces = []
    for i in range(26):
        x = bikes[i % 2] if i % 6 == 5 else cars[int(r.integers(5))]
        pieces.append((pitch(x, float(r.uniform(0.82, 1.12))), float(r.uniform(0.25, 0.75)),
                       i * LONG_BED / 26 + float(r.uniform(-0.4, 0.4)) + LONG_BED, float(r.uniform(-0.8, 0.8))))
    # Even as it is a ring already, the player lays a tail over the beginning.
    # Heard from one side, where the road is: one channel is enough.
    ring = np.atleast_2d(calmed(around(LONG_BED, pieces, 1), 1500, 5))
    return np.concatenate([ring, ring[:, : int(1.5 * SR)]], 1)


RECIPES["street"] = {
    "traffic": (lambda: [traffic(1), traffic(2)], {"loop": 1.5, "rate": 40}),
    "car": lambda: [passing(2987, 3.4, 7, low=5000), passing(2989, 7, 7, low=5000),
                    passing(2990, 8.7, 7, low=5000), passing(2986, 5.5, 7, low=5000)],
    "bike": lambda: [passing(533, 0.8, 4, low=5000), passing(906, 1.2, 6.5, low=5000)],
}

# A house crow in Nasik: its single calls, put together in twos and threes
CAWS = (1.66, 17.48, 30.88, 35.48, 41.58, 78.8)


def caw(first: int, second: int, third: int | None, gap: float) -> np.ndarray:
    def one(k):
        return at("1cd0826e", CAWS[k], 0.5, high=900, low=4600, rise=0.03, fall=0.12)

    parts = [(one(first), 1), (one(second), 0.85, gap)]
    if third is not None:
        parts.append((one(third), 0.7, 2 * gap + 0.07))
    return mix(*parts)


RECIPES["birds"] = {
    "crow": lambda: [caw(0, 1, None, 0.72), caw(3, 2, 0, 0.66)],
    "crow-2": lambda: [caw(2, 4, 5, 0.78), caw(5, 3, None, 0.64)],
    "crow-3": lambda: [caw(4, 0, None, 0.81), caw(1, 5, 2, 0.7)],
    "flutter": lambda: [hit(k, 0, 1.3, high=120, low=6000, rise=0.02, fall=0.7) for k in (840, 2891, 2892, 2894)],
}
RECIPES["night"] = {
    "crickets": (lambda: [bed(1469, 20, 32, high=300, low=7500)], {"loop": 2, "rate": 64}),
}
def drops(x: np.ndarray) -> np.ndarray:
    """Single drops right on the microphone are brought back among the others."""
    most = 5 * np.sqrt((x * x).mean())
    return most * np.tanh(x / most)


RECIPES["rain"] = {
    "rain": (lambda: [drops(bed(1289, 20, 30, high=90, low=8000))], {"loop": 2, "rate": 64}),
    "room-rain": (lambda: [bed(1019, 30, 30, high=60, low=1300, channels=1)], {"loop": 2, "rate": 40}),
    "thunder": (lambda: [
        at(2718, 0.35, 10, high=25, low=2600, rise=0.25, fall=6),
        at(3182, 0.4, 10, high=25, low=2600, rise=0.2, fall=7),
        at(3184, 10.4, 11, high=25, low=2600, rise=0.4, fall=6),
    ], {"rate": 40}),
}
RECIPES["water"] = {
    "fountain": (lambda: [bed(913, 5, 30, high=120, low=7000, channels=1)], {"loop": 1.5, "rate": 64}),
}
RECIPES["indoor"] = {
    "ac": (lambda: [bed(1471, 8, 24, high=50, low=2600, channels=1)], {"loop": 1.5, "rate": 40}),
    "page": lambda: [hit(2210 + k, 0, 0.7, high=200, low=7000, rise=0.02, fall=0.3) for k in range(6)],
    "keys": lambda: spots(1733, (1, 3, 9, 11, 17, 19), 0.16, high=150, low=6500, fall=0.12),
    "chair": lambda: spots(666, (8, 13, 16, 19), 0.6, high=70, low=5000, rise=0.004, fall=0.35),
}


def voices(seed: int) -> np.ndarray:
    """Many people at once: six pieces over each other, so that nobody is understood."""
    r = np.random.default_rng(seed)
    pieces = []
    for name, start in ((3376, 5), (3376, 70), (684, 3), (684, 60), (3515, 10), (3515, 62)):
        x = bed(name, start + float(r.uniform(0, 6)), 21, over=1, high=160, low=2600, channels=1)
        pieces.append((fades(level(x), 1, 1), 0.5, float(r.uniform(0, 22))))
    ring = np.atleast_2d(calmed(around(21, pieces, 1), 900, 5))
    return np.concatenate([ring, ring[:, : int(1.5 * SR)]], 1)


RECIPES["cafe"] = {
    "murmur": (lambda: [voices(3), voices(4)], {"loop": 1.5, "rate": 48}),
    "cup": lambda: [hit(627, 0, 0.5, high=150, fall=0.35)] + spots(1190, (1, 5, 13), 0.5, high=150, fall=0.35)
    + spots(1189, (1, 3), 0.5, high=150, fall=0.35),
    "spoon": lambda: spots(1196, (3, 6, 8, 12), 0.45, high=300, low=7000, fall=0.35),
    "plates": lambda: spots(1200, (1, 2, 5, 13), 0.8, high=100, low=7000, fall=0.5),
    "sizzle": (lambda: [bed(2505, 38.2, 18, high=300, low=7000, channels=1)], {"loop": 1.5, "rate": 48, "half": True}),
}
RECIPES["counter"] = {
    "tea-pour": lambda: [at(1155, s, 1.9, high=150, low=6500, rise=0.05, fall=0.5) for s in (0.6, 1.8, 3.0)],
    "tea-boil": lambda: [at(149, s, 2.6, high=80, low=5000, rise=0.3, fall=0.8) for s in (0.5, 5.6, 9)],
    "tea-fry": lambda: [at(144, s, 2.6, high=250, low=7000, rise=0.1, fall=0.8) for s in (1, 5, 8.5)],
    "tea-coins": lambda: spots(193, (0, 2, 10, 12), 0.9, high=300, low=7000, fall=0.5),
}
RECIPES["classroom"] = {
    "cough-low": lambda: spots(488, (2, 3, 4), 0.42, high=90, low=5500, rise=0.004, fall=0.2)
    + [hit(1657, 0, 0.5, high=90, low=5500, rise=0.004, fall=0.25)],
    "paper-crumple": lambda: [at(1220 + k, 0.3, 1.3, high=200, low=7000, rise=0.03, fall=0.4) for k in range(4)],
}
RECIPES["world"] = {
    "puddle": lambda: [hit(1529 + k, 0, 0.8, high=80, low=7000, fall=0.5) for k in range(6)],
    "meow": lambda: [at(1889, 0.02, 1.0, high=250, low=5000, rise=0.02, fall=0.2),
                     at(1890, 0.93, 1.2, high=250, low=5000, rise=0.02, fall=0.3),
                     at(1892, 0.76, 1.2, high=250, low=5000, rise=0.02, fall=0.3),
                     at(1889, 1.31, 1.4, high=250, low=5000, rise=0.02, fall=0.3)],
    "bin": lambda: spots(1266, (1, 2, 5), 1.1, high=80, low=6000, fall=0.7),
}


# ---- vehicles ----

def beats(x: np.ndarray, low: float, high: float) -> tuple[np.ndarray, int]:
    """How often an engine fires (Hz), fifty times a second, and those samples apart."""
    sr = 4000
    y = signal.resample_poly(x, 1, SR // sr)
    y = np.abs(signal.hilbert(band_at(y, 60, 1200, sr)))
    n, hop = int(0.24 * sr), sr // 50
    lags = np.arange(int(sr / high), int(sr / low) + 1)
    rows = []
    for i in range(0, len(y) - n, hop):
        w = (y[i : i + n] - y[i : i + n].mean()) * np.hanning(n)
        a = signal.correlate(w, w, "full")[n - 1 :]
        rows.append(a[lags] / (a[0] + 1e-12))
    # The best way through: an engine does not jump from one speed to another.
    step = 90 * np.abs(np.log(lags[:, None] / lags[None, :]))
    best, way = rows[0], []
    for row in rows[1:]:
        all_ = best[None, :] - step
        k = all_.argmax(1)
        way.append(k)
        best = all_[np.arange(len(lags)), k] + row
    path = [int(best.argmax())]
    for k in reversed(way):
        path.append(int(k[path[-1]]))
    f = sr / lags[np.array(path[::-1])]
    return ndimage.gaussian_filter1d(f, 3), hop * SR // sr


def band_at(x, a, b, sr):
    return signal.sosfilt(signal.butter(2, [a, b], "band", fs=sr, output="sos"), x)


def steady(name, second, long, low, high, to):
    """An engine at changing speed, brought to one speed: it fires `to` times a second."""
    x = read(name)[0][int(second * SR) : int((second + long) * SR)]
    f, hop = beats(x, low, high)
    speed = np.interp(np.arange(x.size), (np.arange(f.size) + 6) * hop, f) / to
    # Time runs so that every firing takes equally long.
    clock = np.cumsum(speed)
    y = np.interp(np.arange(0, clock[-1]), clock, x)
    return y


def evenness(x: np.ndarray, to: float) -> np.ndarray:
    """How alike one turn of an engine is to the next, for every quarter of a second."""
    sr = 4000
    y = np.abs(signal.hilbert(band_at(signal.resample_poly(x, 1, SR // sr), 60, 1200, sr)))
    lag, out = sr / to, []
    for i in range(0, len(y) - 2 * sr // 4 - int(lag), sr // 4):
        a = y[i : i + sr // 2] - y[i : i + sr // 2].mean()
        near = [y[i + k : i + k + sr // 2] for k in range(int(lag * 0.97), int(lag * 1.03) + 1)]
        out.append(max(float(np.corrcoef(a, b)[0, 1]) for b in near if b.size == a.size))
    return np.array(out)


def engine(name, second, long, low, high, to, over=0.6, hp=45, lp=7000, turns=1.0, most=13):
    y = steady(name, second, long, low, high, to)
    # The stretch where every turn is like the last one.
    even, n = evenness(y, to), int(most * 4)
    if even.size > n:
        i = int(np.convolve(even, np.ones(n), "valid").argmax())
        y = y[i * SR // 4 : (i + n) * SR // 4]
        print(f"    evenness {even[i : i + n].mean():.2f}, worst {even[i : i + n].min():.2f}")
    y = band(y, hp, lp)
    y = np.atleast_2d(calmed(y, 250, 9))
    # The tail meets the beginning on the same beat.
    n = y.shape[1] - int(over * SR)
    beat = int(round(SR / to * turns))
    a = y[0, : int(over * SR)]
    best = max(range(n - 2 * beat, n), key=lambda i: float(a[::4] @ y[0, i : i + a.size][::4]))
    return y[:, : best + a.size]


def idle(name, second, long, rate, lp, bass=0.0, over=0.6):
    x = np.atleast_2d(pitch(read(name)[0][int(second * SR) : int((second + (long + over) * rate) * SR)], rate))
    x = calmed(band(x, 40, lp), 300, 6)
    return np.atleast_2d(tilt(x, 90, bass) if bass else x)


ENGINE = {"loop": 0.6, "rate": 56}
MOVING = (676, 1, 33, 13, 21)  # recording, from, seconds, slowest and fastest full turn (four firings)

RECIPES["fx-drive"] = {
    # Rolling and under load: brought to one speed, then coloured for each vehicle
    "fx-drive-hatch": (lambda: [engine(*MOVING, 30 / 4, lp=4200, most=7)], ENGINE),
    "fx-drive-sedan": (lambda: [tilt(engine(*MOVING, 28 / 4, lp=1700, most=7), 80, 4)], ENGINE),
    "fx-drive-van": (lambda: [tilt(engine(*MOVING, 24 / 4, lp=4600, most=7), 420, 5)], ENGINE),
    "fx-drive-suv": (lambda: [tilt(engine(*MOVING, 26 / 4, lp=2300, most=7), 60, 7)], ENGINE),
    "fx-drive-bike": (lambda: [engine(884, 5, 20, 10.5, 16, 13, lp=1900)], ENGINE),
    # Standing: the engine turns over by itself
    "fx-drive-idle-hatch": (lambda: [idle(966, 12, 9, 1 / 0.72, 1500)], ENGINE),
    "fx-drive-idle-sedan": (lambda: [idle(896, 3, 8, 1 / 0.68, 1200, 3)], ENGINE),
    "fx-drive-idle-suv": (lambda: [idle(896, 3, 8, 0.85 / 0.62, 900, 6)], ENGINE),
    "fx-drive-idle-van": (lambda: [idle(966, 24, 9, 0.94 / 0.74, 1350)], ENGINE),
    "fx-drive-road": (lambda: [bed(505, 5, 16, high=50, low=700)], {"loop": 1, "rate": 40}),
    "fx-drive-starter": lambda: [
        hit(966, 0, 0.82, high=80, low=6000, fall=0.12), hit(189, 0, 0.75, high=80, low=6000, fall=0.12),
        hit(966, 0, 0.84, high=80, low=6000, fall=0.12, rate=0.93)],
    "fx-drive-door-shut": lambda: [
        near(971, s, 0.5) for s in (0.30, 4.41, 8.45)] + [near(1276, s, 0.5) for s in (2.97, 6.85)],
    "fx-drive-door-open": lambda: [near(971, s, 0.4) for s in (2.46, 6.51)]
    + [near(1276, s, 0.4) for s in (0.38, 4.66)],
    "fx-drive-window": lambda: [near(771, s, 1.3) for s in (0.2, 1.99, 3.90, 6.27)],
}


def near(name, second, long):
    """What happens close to that moment, from its first sample on."""
    k = int(np.argmin([abs(o / SR - second) for o in onsets(name)]))
    return bent(hit(name, k, long, high=45, low=7000, fall=long * 0.6))
