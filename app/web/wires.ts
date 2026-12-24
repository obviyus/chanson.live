/**
 * The headphone wires: ropes lying on a desk, seen from above.
 * Everything is a point that remembers where it was a moment ago (Verlet), held together by fixed lengths.
 */

interface Point { x: number; y: number; px: number; py: number; z: number }
/** A stiff thing with two ends: a plug (collar, tail) or the headphones (cable end, far side of the band). */
interface Stick { a: Point; b: Point; length: number }
interface Wire {
  who: string;
  color: number;
  plug: Stick;
  points: Point[];
  segment: number;
  /** The jack it sits in, or is flying to. */
  jack: number | null;
  flying: boolean;
  /** Where another listener's wire leaves the desk. */
  exit?: { x: number; y: number };
  leaving?: boolean;
}
type Grab = { x: number; y: number; wire?: Wire } & ({ stick: Stick; along: number; across: number } | { point: Point });

/** The outline of a beat: places on the wire, which way is sideways there, and how thick it is. */
type Bulge = { x: number; y: number; nx: number; ny: number; r: number }[];

interface Desk {
  canvas: HTMLCanvasElement;
  headphones: HTMLElement;
  /** Words that sit inside the headband and move with it. */
  note: HTMLElement;
  plugs: HTMLImageElement;
  /** Jack openings and the size of a centimetre, in pixels on the desk. */
  layout(): { jacks: { x: number; y: number }[]; cm: number; phones: { x: number; y: number; width: number }; /** The jack nearest the headphones. */ home: number };
  /** You pushed your plug in, or pulled it out. */
  onPlug(inserted: boolean): void;
  /** You pulled out someone else's plug. */
  onYank(): void;
  onClick(strength: number): void;
}

/** Sleeve, shine: you, then the other listeners. Same order as in plugs.webp. */
const COLORS = [["#e4500f", "#ff9a63"], ["#1a2643", "#5f74a8"], ["#7f2239", "#cf6d88"], ["#ddd3ba", "#ffffff"], ["#17706c", "#5cc0b8"], ["#4d3829", "#a08168"]] as const;
const blend = (a: string, b: string, t: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
const COATS = COLORS.map(([sleeve, shine]) => [blend(sleeve, "#000000", 0.38), sleeve, blend(sleeve, shine, 0.55), blend(blend(sleeve, shine, 0.55), "#ffffff", 0.7)]);
const POINTS = 26, STEP = 1000 / 120;
/** How long a beat takes from plug to headphones. */
const TRAVEL = 620;
/** Share of a tug that the wire gives in to, instead of the headphones. */
const HEAVY = 0.985;
// The picture of the headphones: its size, the two cushions and the band. Its cable comes out of the cushion nearer the player.
const PICTURE = { width: 1382, height: 1248, cups: [[211, 744], [1075, 744]], cup: 178, middle: [643, 545], band: 470 } as const;
/** Cable end and far side of the band, with the cable on the left or on the right. */
const LEFT = [[211, 946], [800, 250]] as const, RIGHT = [[1075, 946], [486, 250]] as const;

const point = (x: number, y: number): Point => ({ x, y, px: x, py: y, z: 0 });
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function wires(desk: Desk) {
  const { canvas, headphones } = desk;
  const paint = canvas.getContext("2d")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const grabs = new Map<number, Grab>();
  const pulses: number[] = [];
  let all: Wire[] = [];
  let place = desk.layout();
  let width = 0, height = 0;
  let phones: Stick = { a: point(0, 0), b: point(0, 0), length: 1 };
  let scale = 1; // picture pixels to desk pixels
  let inside: [along: number, across: number] = [0, 0]; // the middle of the headband, seen from the cable
  let [cable, far]: typeof LEFT | typeof RIGHT = LEFT;

  // ---------- putting things on the desk ----------

  const plugLength = () => place.cm * 2.42;
  const taken = (jack: number) => all.some((wire) => wire.jack === jack && !wire.leaving);
  /** The nearest empty jack within reach. */
  function freeJack(from: { x: number; y: number }, within: number): number | undefined {
    const distance = (i: number) => Math.hypot(place.jacks[i]!.x - from.x, place.jacks[i]!.y - from.y);
    const nearest = place.jacks.map((_, i) => i).filter((i) => !taken(i)).sort((a, b) => distance(a) - distance(b))[0];
    return nearest !== undefined && distance(nearest) < within ? nearest : undefined;
  }
  const mine = () => all.find((wire) => wire.who === "you")!;

  const long = (points: Point[]) => points.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) : 0), 0);

  /** A wire laid in a loose curve. It leaves both ends in the direction those ends point. */
  function lay(from: Point, to: Point, out: { x: number; y: number }, back: { x: number; y: number }): { points: Point[]; segment: number } {
    const points = Array.from({ length: POINTS }, (_, i) => {
      const t = i / (POINTS - 1), s = 1 - t, [a, b, c, d] = [s ** 3, 3 * s * s * t, 3 * s * t * t, t ** 3] as const;
      return point(a * from.x + b * (from.x + out.x) + c * (to.x + back.x) + d * to.x, a * from.y + b * (from.y + out.y) + c * (to.y + back.y) + d * to.y);
    });
    const segment = long(points) / (POINTS - 1);
    // The wire's ends are the plug's tail and the headphones' cable themselves, so a tug on one is a tug on the other.
    points[0] = from;
    points[POINTS - 1] = to;
    return { points, segment };
  }

  function arrange(): void {
    place = desk.layout();
    const box = canvas.getBoundingClientRect(), density = Math.min(2, devicePixelRatio);
    [width, height] = [box.width, box.height];
    canvas.width = width * density;
    canvas.height = height * density;
    paint.setTransform(density, 0, 0, density, 0, 0);

    scale = place.phones.width / PICTURE.width;
    [cable, far] = place.home === 0 ? RIGHT : LEFT;
    headphones.style.width = `${place.phones.width}px`;
    headphones.style.transformOrigin = `${cable[0] * scale}px ${cable[1] * scale}px`;
    desk.note.style.width = `${place.phones.width * 0.5}px`;
    const at = ([x, y]: readonly [number, number]) => point(place.phones.x + x * scale, place.phones.y + y * scale);
    phones = { a: at(cable), b: at(far), length: Math.hypot(far[0] - cable[0], far[1] - cable[1]) * scale };
    const [bx, by, mx, my] = [far[0] - cable[0], far[1] - cable[1], 643 - cable[0], 390 - cable[1]], square = bx * bx + by * by;
    inside = [(mx * bx + my * by) / square, ((my * bx - mx * by) / Math.sqrt(square)) * scale];

    const old = all;
    all = [];
    grabs.clear();
    const you = old.find((wire) => wire.who === "you");
    all.push(yours(you?.jack ?? null));
    for (const wire of old) if (wire.who !== "you" && !wire.leaving) all.push(theirs(wire.who, true));
    // Let the wires find their shape while the headphones stay put.
    const { a, b } = phones, rest = [a.x, a.y, b.x, b.y] as const;
    for (let i = 0; i < 300; i++) {
      step();
      [a.x, a.y, b.x, b.y] = [a.px, a.py, b.px, b.py] = rest;
    }
    wake();
  }

  function yours(jack: number | null): Wire {
    const home = place.jacks[jack ?? place.home]!, inward = Math.sign(phones.a.x - home.x) || 1, length = plugLength(), { cm } = place;
    const seat = jack !== null, narrow = inward < 0; // on a phone the loose plug lies flat, under the headphones
    const a = seat ? point(home.x, home.y) : narrow ? point(home.x - cm * 4.4, home.y - cm * 0.6) : point(home.x + cm * 1.75, home.y - cm * 1.05);
    const b = seat ? point(a.x, a.y - length) : narrow ? point(a.x + length * 0.985, a.y - length * 0.17) : point(a.x + length * 0.16, a.y + length * 0.987);
    const plug = { a, b, length }, ahead = cm * (seat ? 2.6 : narrow ? 1.4 : 2) / length;
    const laid = lay(b, phones.a, { x: (b.x - a.x) * ahead, y: (b.y - a.y) * ahead }, { x: narrow ? cm : 0, y: cm * (narrow ? 1.4 : 3.4) });
    // Long enough to reach the jack without dragging the headphones along.
    const enough = Math.max(cm * 5, 1.3 * Math.hypot(phones.a.x - home.x, phones.a.y - home.y + length));
    return { who: "you", color: 0, plug, points: laid.points, segment: Math.max(laid.segment, enough / (POINTS - 1)), jack, flying: false };
  }

  function theirs(who: string, settled: boolean): Wire {
    const free = place.jacks.map((_, i) => i).filter((i) => !taken(i) && i !== (mine().jack ?? place.home));
    const index = Number(who), jack = free[(index * 2) % free.length] ?? free[0]!, { x, y } = place.jacks[jack]!, length = plugLength();
    const reach = width * [0.34, 0.1, 0.52, 0.3, 0.62][index % 5]!;
    // On a wide desk every other wire wanders off to the left, across empty desk.
    const exit = width > 900 && index % 2 === 0 ? { x: -30, y: height * [0.04, 0, 0.17, 0, 0.3][index % 5]! } : { x: Math.max(20, x - reach), y: -30 };
    const plug = { a: point(x, settled ? y : -length), b: point(x, settled ? y - length : -length * 2), length };
    const laid = lay(settled ? plug.b : point(x, y - length), point(exit.x, exit.y), { x: 0, y: -place.cm * 3 }, exit.y < 0 ? { x: place.cm, y: height * 0.12 } : { x: x * 0.5, y: place.cm * [2, 0, -3, 0, 3][index % 5]! });
    if (!settled) for (const p of laid.points) p.y = p.py = p.y - y - length;
    laid.points[0] = plug.b;
    laid.segment *= 1.05; // nobody's wire is pulled tight
    return { who, color: 1 + (index % 5), plug, ...laid, jack, flying: !settled, exit };
  }

  // ---------- one hundred and twentieth of a second ----------

  /** The desk holds on to anything slow enough, so a wire keeps the shape you leave it in. */
  const drift = (p: Point, drag: number, grip = 0.02) => {
    const { x, y } = p;
    if (Math.abs(x - p.px) + Math.abs(y - p.py) > grip) {
      p.x += (x - p.px) * drag;
      p.y += (y - p.py) * drag;
    }
    p.px = x;
    p.py = y;
  };
  function hold(a: Point, b: Point, length: number, share = 0.5): void {
    const dx = b.x - a.x, dy = b.y - a.y, now = Math.hypot(dx, dy) || 1, off = (now - length) / now;
    a.x += dx * off * share;
    a.y += dy * off * share;
    b.x -= dx * off * (1 - share);
    b.y -= dy * off * (1 - share);
  }
  /** Keeps points two apart from folding onto each other: a rubber sleeve does not crease. */
  function unfold(a: Point, b: Point, least: number): void {
    if (Math.hypot(b.x - a.x, b.y - a.y) < least) hold(a, b, mix(Math.hypot(b.x - a.x, b.y - a.y), least, 0.2), b === phones.a ? HEAVY : 0.5);
  }
  /** How far the headphones have turned from the way they were drawn. */
  const angle = () => Math.atan2(phones.b.y - phones.a.y, phones.b.x - phones.a.x) - Math.atan2(far[1] - cable[1], far[0] - cable[0]);
  const spot = ({ a, b }: Stick, along: number, across: number) => {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    return { x: a.x + dx * along - (dy / length) * across, y: a.y + dy * along + (dx / length) * across };
  };

  function step(): void {
    for (const wire of all) {
      const { plug, points } = wire, jack = wire.jack === null ? null : place.jacks[wire.jack]!;
      for (let i = 1; i < POINTS - 1; i++) drift(points[i]!, 0.955);
      drift(plug.a, 0.93);
      drift(plug.b, 0.93);
      if (jack && wire.flying) {
        // First above the jack, then straight down into it.
        const { a, b } = plug, near = Math.abs(a.x - jack.x) < 5;
        const goal = { x: jack.x, y: near ? jack.y : jack.y - place.cm * 0.9 };
        const pull = near ? 0.16 : 0.07;
        for (const [p, y] of [[a, goal.y], [b, goal.y - plug.length]] as const) {
          p.x = p.px = mix(p.x, goal.x, pull);
          p.y = p.py = mix(p.y, y, pull);
        }
        if (near && Math.abs(a.y - jack.y) < 1.5) seat(wire);
      }
    }
    drift(phones.a, 0.92, 0.1);
    drift(phones.b, 0.92, 0.1);

    for (let round = 0; round < 10; round++) {
      for (const grab of grabs.values()) {
        if ("point" in grab) {
          grab.point.x = mix(grab.point.x, grab.x, 0.5);
          grab.point.y = mix(grab.point.y, grab.y, 0.5);
        } else {
          const { stick, along, across } = grab, now = spot(stick, along, across), t = Math.min(1, Math.max(0, along));
          const [dx, dy] = [(grab.x - now.x) * 0.5, (grab.y - now.y) * 0.5];
          stick.a.x += dx * (1 - t); stick.a.y += dy * (1 - t);
          stick.b.x += dx * t; stick.b.y += dy * t;
          // Near the jacks, your hand turns the plug the right way round.
          if (grab.wire?.jack === null && stick === grab.wire.plug && freeJack(grab, place.cm * 5) !== undefined) {
            stick.a.x = mix(stick.a.x, grab.x, 0.05); stick.a.y = mix(stick.a.y, grab.y + t * stick.length, 0.05);
            stick.b.x = mix(stick.b.x, grab.x, 0.05); stick.b.y = mix(stick.b.y, grab.y - (1 - t) * stick.length, 0.05);
          }
        }
      }
      hold(phones.a, phones.b, phones.length);
      for (const { plug, points, segment, jack, flying, exit, leaving } of all) {
        const next = points[1]!, last = points[POINTS - 1]!;
        for (let i = 1; i < POINTS - 1; i++) hold(points[i - 1]!, points[i]!, segment);
        for (let i = 2; i < POINTS; i++) unfold(points[i - 2]!, points[i]!, segment * 1.955);
        for (let i = 5; i < POINTS; i++) unfold(points[i - 5]!, points[i]!, segment * 4.05);
        const before = points[POINTS - 2]!;
        hold(before, last, segment, exit ? 0.5 : HEAVY);
        if (!exit) {
          // It leaves the cushion straight down, seen from the headphones.
          const turn = angle(), pushX = (last.x - Math.sin(turn) * segment - before.x) * 0.12, pushY = (last.y + Math.cos(turn) * segment - before.y) * 0.12;
          before.x += pushX; before.y += pushY;
          last.x -= pushX * (1 - HEAVY); last.y -= pushY * (1 - HEAVY);
        }
        hold(plug.a, plug.b, plug.length);
        // The wire leaves the plug along the plug's own line; the plug turns as much as the wire does.
        const bendX = (plug.b.x + ((plug.b.x - plug.a.x) / plug.length) * segment - next.x) * 0.16, bendY = (plug.b.y + ((plug.b.y - plug.a.y) / plug.length) * segment - next.y) * 0.16;
        next.x += bendX; next.y += bendY;
        plug.b.x -= bendX; plug.b.y -= bendY;
        if (jack !== null && !flying) {
          const { x, y } = place.jacks[jack]!;
          plug.a.x = x; plug.a.y = y;
          plug.b.x = mix(plug.b.x, x, 0.3); plug.b.y = mix(plug.b.y, y - plug.length, 0.3);
        }
        if (exit && !leaving) { last.x = exit.x; last.y = exit.y; }
      }
    }

    const edge = place.phones.width * 0.17;
    for (const p of [phones.a, phones.b]) {
      p.x = Math.min(width - edge, Math.max(edge, p.x));
      p.y = Math.min(height - edge, Math.max(edge * 0.8, p.y));
    }
    for (const p of [mine().plug.a, mine().plug.b, ...mine().points.slice(1, -1)]) {
      p.x = Math.min(width - 6, Math.max(6, p.x));
      p.y = Math.min(height - 6, Math.max(6, p.y));
    }
    for (const wire of all) {
      const { points, plug, segment } = wire, base = wire.jack === null ? 0 : place.cm * 0.75;
      points.forEach((p, i) => {
        let lift = base * Math.max(0, 1 - i / 6) ** 2;
        for (const grab of grabs.values()) {
          const held = "point" in grab ? grab.point : grab.wire === wire ? plug.b : null;
          if (held) lift = Math.max(lift, place.cm * 0.7 * Math.max(0, 1 - Math.hypot(p.x - held.x, p.y - held.y) / (segment * 7)));
        }
        p.z = mix(p.z, lift, 0.12);
      });
      if (wire.leaving) for (const p of [plug.a, ...points]) p.y -= 9;
    }
    all = all.filter((wire) => !wire.leaving || wire.points.some((p) => p.y > -20) || wire.plug.a.y > -20);
  }

  function seat(wire: Wire): void {
    wire.flying = false;
    if (wire.who === "you" ? !quiet : !document.hidden) desk.onClick(wire.who === "you" ? 1 : 0.35);
    if (wire.who === "you" && !quiet) desk.onPlug(true);
    quiet = false;
  }
  let quiet = false; // the Play key already did the talking

  function pop(wire: Wire): void {
    wire.jack = null;
    wire.flying = false;
    desk.onClick(0.8);
    if (wire.who === "you") desk.onPlug(false);
    else desk.onYank();
  }

  /** Pulled hard enough, a plug comes out, whether you hold the plug, the wire or the headphones. */
  function strain(): void {
    for (const wire of all) {
      if (wire.jack === null || wire.flying || wire.leaving) continue;
      const { plug, points, segment } = wire;
      let pull = 0;
      for (const grab of grabs.values()) {
        if (!("stick" in grab) || grab.stick !== plug) continue;
        const now = spot(plug, grab.along, grab.across);
        pull = Math.max(pull, Math.hypot(grab.x - now.x, grab.y - now.y) / 30);
      }
      if (grabs.size > 0) {
        pull = Math.max(pull, (long(points) / (segment * (POINTS - 1)) - 1) / 0.09);
      }
      if (pull > 1) pop(wire);
    }
  }

  // ---------- drawing ----------

  /** A soft black copy of every plug, for shadows. */
  let shade: HTMLCanvasElement | undefined;
  function shadow(): HTMLCanvasElement | undefined {
    if (shade || !desk.plugs.naturalWidth) return shade;
    shade = document.createElement("canvas");
    [shade.width, shade.height] = [16 * 6, 46];
    const soft = shade.getContext("2d")!;
    soft.drawImage(desk.plugs, 0, 0, shade.width, shade.height);
    soft.globalCompositeOperation = "source-in";
    soft.fillStyle = "#4a2800";
    soft.fillRect(0, 0, shade.width, shade.height);
    return shade;
  }

  function trace(points: Point[], dx: number, dy: number, lift = 0, from = 0, to = POINTS - 1): void {
    const at = (i: number) => { const p = points[i]!; return [p.x + dx + p.z * lift, p.y + dy + p.z * lift] as const; };
    paint.beginPath();
    paint.moveTo(...at(from));
    for (let i = from + 1; i < to; i++) {
      const [x, y] = at(i), [nx, ny] = at(i + 1);
      paint.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    paint.lineTo(...at(to));
  }
  function stroke(color: string, size: number, alpha = 1): void {
    paint.strokeStyle = color;
    paint.lineWidth = size;
    paint.globalAlpha = alpha;
    paint.stroke();
    paint.globalAlpha = 1;
  }

  /** A place on the curve that trace draws, counted in points from the plug. */
  function along(points: Point[], at: number): { x: number; y: number } {
    const last = POINTS - 1, i = Math.min(last - 1, Math.max(1, Math.round(at))), [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const start = i === 1 ? a : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, end = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    if (at > last - 0.5) return { x: mix(end.x, c.x, (at - last + 0.5) * 2), y: mix(end.y, c.y, (at - last + 0.5) * 2) };
    const t = i === 1 ? at / 1.5 : at - i + 0.5;
    return { x: mix(mix(start.x, b.x, t), mix(b.x, end.x, t), t), y: mix(mix(start.y, b.y, t), mix(b.y, end.y, t), t) };
  }

  /** A swelling in the wire, thickest at its middle, the way a snake swallows an egg. */
  function bulge(points: Point[], middle: number, radius: number): Bulge {
    const last = POINTS - 1, from = Math.max(0, middle - 2.6), to = Math.min(last, middle + 2.6), spots: Bulge = [];
    for (let n = 0; n <= 22 && from < to; n++) {
      const at = mix(from, to, n / 22), { x, y } = along(points, at), a = along(points, Math.max(0, at - 0.3)), b = along(points, Math.min(last, at + 0.3));
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1, ends = Math.min(1, at / 2, (last - at) / 2);
      spots.push({ x, y, nx: (a.y - b.y) / length, ny: (b.x - a.x) / length, r: radius * (1 + 0.62 * ends * Math.cos(((at - middle) / 2.6) * (Math.PI / 2)) ** 2) });
    }
    return spots;
  }

  function drawPlug({ plug: { a, b }, color, jack, flying, points }: Wire, dark: boolean): void {
    const picture = dark ? shadow() : desk.plugs;
    if (!picture || !desk.plugs.naturalWidth) return;
    const { cm } = place, w = cm * 1.604, h = cm * 4.604, seated = jack !== null, lift = seated ? cm * 0.75 : points[0]!.z;
    paint.save();
    if (seated && !dark) {
      // Whatever has gone into the jack is out of sight.
      const mouth = place.jacks[jack]!;
      if (!flying || Math.abs(a.x - mouth.x) < 6) { paint.beginPath(); paint.rect(0, -200, width, mouth.y + 200); paint.clip(); }
    }
    if (seated && dark) { paint.beginPath(); paint.rect(0, -200, width, place.jacks[jack]!.y + 200 + cm * 0.34); paint.clip(); }
    const off = dark ? 2 + lift * 0.75 : 0;
    paint.translate(a.x + off, a.y + off);
    paint.rotate(Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2);
    if (dark) paint.globalAlpha = 0.42;
    const sw = picture instanceof HTMLImageElement ? picture.naturalWidth / 6 : picture.width / 6, sh = picture instanceof HTMLImageElement ? picture.naturalHeight : picture.height;
    // The collar ends 61% of the way down the picture; a sliver of it goes into the jack.
    if (dark && seated) paint.drawImage(picture, color * sw, 0, sw, sh * 0.6, -w / 2, -h * 0.6, w, h * 0.6);
    else paint.drawImage(picture, color * sw, 0, sw, sh, -w / 2, -h * 0.59, w, h);
    paint.restore();
  }

  /** The headphones jump a little when a beat reaches them. */
  const nod = (now: number) => mine().jack === null ? 0 : pulses.reduce((sum, born) => {
    const since = (now - born - TRAVEL) / 170;
    return sum + (since > 0 && since < 1 ? 0.022 * Math.sin(since * Math.PI) : 0);
  }, 0);

  function draw(now: number): void {
    paint.clearRect(0, 0, width, height);
    paint.lineCap = paint.lineJoin = "round";
    const size = Math.max(4.5, place.cm * 0.21);
    for (const wire of all) {
      for (const [grow, alpha] of [[5, 0.07], [2.5, 0.1], [0, 0.17]] as const) { trace(wire.points, size * 0.35, size * 0.45, 0.8); stroke("#3d2000", size + grow, alpha); }
      drawPlug(wire, true);
    }
    for (const wire of all) {
      const { points } = wire, radius = size / 2;
      // The same beat runs down everyone's wire at the same moment.
      const beats = wire.jack === null || wire.flying ? [] : pulses.map((born) => bulge(points, ((now - born) / TRAVEL) * (POINTS + 5) - 3, radius));
      // Dark edge, sleeve, sheen, glint: each coat goes on the wire and its beats together, so there is no seam.
      COATS[wire.color]!.forEach((color, coat) => {
        const [aside, share] = [[0, 1], [0.14, 0.8], [0.26, 0.38], [0.34, 0.13]][coat] as [number, number];
        trace(points, -radius * aside, -radius * aside * 1.3); stroke(color, size * share);
        if (!beats.length) return;
        paint.fillStyle = color;
        paint.beginPath();
        for (const beat of beats) {
          beat.forEach(({ x, y, nx, ny, r }, i) => paint[i ? "lineTo" : "moveTo"](x - r * aside + nx * r * share, y - r * aside * 1.3 + ny * r * share));
          for (const { x, y, nx, ny, r } of [...beat].reverse()) paint.lineTo(x - r * aside - nx * r * share, y - r * aside * 1.3 - ny * r * share);
        }
        paint.fill();
      });
      drawPlug(wire, false);
    }

    const { a } = phones;
    const held = [...grabs.values()].some((grab) => "stick" in grab && grab.stick === phones);
    headphones.style.transform = `translate(${a.x - cable[0] * scale}px, ${a.y - cable[1] * scale}px) rotate(${angle()}rad) scale(${(held ? 1.025 : 1) + nod(now)})`;
    // The words follow the band but stay upright.
    const middle = spot(phones, ...inside);
    desk.note.style.transform = `translate(${middle.x}px, ${middle.y}px) translate(-50%, -50%)`;
  }

  // ---------- the clock: runs only while something moves ----------

  let frame = 0, before = 0, owed = 0, calm = 0;
  function wake(): void {
    calm = 0;
    if (frame || document.hidden) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(now: number): void {
    owed = Math.min(owed + now - before, STEP * 6);
    before = now;
    for (; owed >= STEP; owed -= STEP) { step(); strain(); }
    while (pulses.length && now - pulses[0]! > TRAVEL + 180) pulses.shift();
    draw(now);
    const moving = grabs.size > 0 || pulses.length > 0 || all.some(({ points, flying, leaving, plug }) =>
      flying || leaving || [plug.a, plug.b, ...points].some((p) => Math.abs(p.x - p.px) + Math.abs(p.y - p.py) > 0.03));
    calm = moving ? 0 : calm + 1;
    frame = calm < 20 ? requestAnimationFrame(tick) : 0;
  }

  // ---------- hands ----------

  const desktop = canvas.parentElement!;
  const locate = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  };

  function reach(at: { x: number; y: number }, slop: number): Grab | null {
    let best: Grab | null = null, nearest = slop;
    const measure = (distance: number, grab: Grab) => { if (distance < nearest) [nearest, best] = [distance, grab]; };
    const onto = (stick: Stick) => {
      const { a, b } = stick, dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy || 1;
      return { along: ((at.x - a.x) * dx + (at.y - a.y) * dy) / square, across: ((at.y - a.y) * dx - (at.x - a.x) * dy) / Math.sqrt(square) };
    };
    for (const wire of all) {
      if (wire.leaving) continue;
      for (const p of wire.points) measure(Math.hypot(p.x - at.x, p.y - at.y), { ...at, point: p, wire });
      const { along, across } = onto(wire.plug);
      if (along > (wire.jack === null ? -0.6 : 0) && along < 1.05) measure(Math.max(0, Math.abs(across) - place.cm * 0.4), { ...at, stick: wire.plug, along, across, wire });
    }
    if (best) return best;
    const { along, across } = onto(phones), base = [far[0] - cable[0], far[1] - cable[1]] as const, length = Math.hypot(...base);
    const u = along * length, v = across / scale;
    const x = cable[0] + (base[0] * u - base[1] * v) / length, y = cable[1] + (base[1] * u + base[0] * v) / length;
    const cushion = PICTURE.cups.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < PICTURE.cup);
    const band = y < 640 && Math.abs(Math.hypot(x - PICTURE.middle[0], y - PICTURE.middle[1]) - PICTURE.band) < 60;
    return cushion || band ? { ...at, stick: phones, along, across } : null;
  }

  const controls = "button, input, a, label";
  const grabAt = (event: { clientX: number; clientY: number; target: EventTarget | null }, slop: number) =>
    (event.target as Element).closest?.(controls) ? null : reach(locate(event), slop);

  desktop.addEventListener("pointerdown", (event) => {
    const grab = event.button === 0 && grabAt(event, event.pointerType === "mouse" ? 12 : 20);
    if (!grab) return;
    event.preventDefault();
    if (grab.wire && "stick" in grab && grab.wire.flying) { grab.wire.flying = false; grab.wire.jack = null; }
    grabs.set(event.pointerId, grab);
    desktop.setPointerCapture(event.pointerId);
    desktop.classList.add("holding");
    wake();
  });
  // A finger on a wire moves the wire. Anywhere else it scrolls the page.
  desktop.addEventListener("touchstart", (event) => { if (grabAt(event.changedTouches[0]!, 20)) event.preventDefault(); }, { passive: false });
  desktop.addEventListener("pointermove", (event) => {
    const grab = grabs.get(event.pointerId);
    if (!grab) {
      if (event.pointerType !== "mouse") return;
      desktop.classList.toggle("reachable", !!grabAt(event, 12));
      strum(event);
      return;
    }
    Object.assign(grab, locate(event));
    wake();
  });
  /** Brushing past a wire makes it swing. */
  function strum(event: PointerEvent): void {
    const { x, y } = locate(event), dx = event.movementX, dy = event.movementY, speed = Math.hypot(dx, dy);
    if (speed < 7 || still.matches) return;
    const push = Math.min(2.2, speed / 14) / speed;
    let touched = false;
    for (const { points, segment } of all) for (const p of points.slice(1, -1)) {
      const t = Math.min(1, Math.max(0, ((p.x - x) * -dx + (p.y - y) * -dy) / (speed * speed)));
      if (Math.hypot(p.x - (x - dx * t), p.y - (y - dy * t)) > segment) continue;
      p.px -= dx * push; p.py -= dy * push;
      touched = true;
    }
    if (touched) wake();
  }
  const release = (event: PointerEvent) => {
    const grab = grabs.get(event.pointerId);
    if (!grab) return;
    grabs.delete(event.pointerId);
    desktop.classList.toggle("holding", grabs.size > 0);
    wake();
    for (const wire of all) {
      if (wire.jack !== null || wire.leaving || [...grabs.values()].some((other) => other.wire === wire)) continue;
      if (wire.who !== "you") { home(wire); continue; }
      if (grab.wire !== wire) continue;
      const reach = Math.max(60, place.cm * 2.2), jack = freeJack(wire.plug.a, reach) ?? ("stick" in grab ? freeJack(grab, reach * 1.3) : undefined);
      if (jack !== undefined) insert(wire, jack);
    }
  };
  desktop.addEventListener("pointerup", release);
  desktop.addEventListener("pointercancel", release);

  function insert(wire: Wire, jack: number): void {
    wire.jack = jack;
    wire.flying = true;
    if (still.matches) {
      const { x, y } = place.jacks[jack]!;
      Object.assign(wire.plug.a, point(x, y));
      Object.assign(wire.plug.b, point(x, y - wire.plug.length));
      seat(wire);
    }
    wake();
  }
  /** Someone else's plug finds its own way back, once they have noticed. */
  function home(wire: Wire): void {
    setTimeout(() => {
      if (wire.jack !== null || wire.leaving || [...grabs.values()].some((grab) => grab.wire === wire)) return;
      const jack = place.jacks.findIndex((_, i) => !taken(i));
      if (jack >= 0) insert(wire, jack);
    }, 700);
  }

  let resized: ReturnType<typeof setTimeout> | undefined;
  new ResizeObserver(() => {
    if (Math.abs(canvas.clientWidth - width) < 1 && Math.abs(canvas.clientHeight - height) < 1) return;
    clearTimeout(resized);
    resized = setTimeout(arrange, width ? 120 : 0);
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  desk.plugs.addEventListener("load", wake);
  arrange();

  return {
    /** Play was pressed: the plug finds its own way in. */
    plugIn(): void {
      const you = mine();
      if (you.jack !== null) return;
      quiet = true;
      const jack = taken(place.home) ? place.jacks.findIndex((_, i) => !taken(i)) : place.home;
      insert(you, jack);
    },
    /** One wire for each other listener, up to the number of jacks left. */
    others(count: number): void {
      const wanted = Array.from({ length: Math.min(count, place.jacks.length - 1) }, (_, i) => String(i));
      for (const wire of all) if (wire.who !== "you" && !wanted.includes(wire.who) && !wire.leaving) { wire.leaving = true; wire.jack = null; wire.flying = false; }
      for (const who of wanted) if (!all.some((wire) => wire.who === who && !wire.leaving)) all.unshift(theirs(who, still.matches || !ready));
      ready = true;
      wake();
    },
    beat(): void {
      if (still.matches || document.hidden) return;
      pulses.push(performance.now());
      wake();
    },
  };
}
let ready = false; // the first wires are already there when you arrive
