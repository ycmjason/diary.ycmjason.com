interface RecognitionOptions {
  language?: 'en';
  numOfWords?: number;
  numOfReturn?: number;
  width?: number;
  height?: number;
}

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  points: Point[];
}

type GoogleHandwritingApiResult =
  | [statusMessage: 'SUCCESS', result: [id: string, matches: string[]][]]
  | [statusMessage: string];

const GOOGLE_HANDWRITING_API =
  'https://www.google.com/inputtools/request?ime=handwriting&app=mobilesearch&cs=1&oe=UTF-8';

export type HandwritingRecognizerCanvasControllerOptions = {
  /** the nib itself */
  strokeStyle?: string;
  /** the halo that wicks out into the fibre around it */
  bleedStyle?: string;
  lineWidth?: number;
  onDrawStart?: () => void;
  onDrawEnd?: () => void;
};

const DEFAULT_LINE_WIDTH = 2.6;
const DEFAULT_STROKE_STYLE = 'black';

/** how far the nib travels between samples before the line starts to starve */
const STARVE_DISTANCE = 26;
/** two passes: a wide faint halo, and a tighter darker one hugging the line */
const BLEED_PASSES = [
  { ratio: 4.2, alpha: 0.038 },
  { ratio: 2.3, alpha: 0.1 },
];

/** how long the paper takes to drink a page of ink */
const ABSORB_DURATION = 1150;
/** how far the ink sinks, in CSS pixels, as it goes */
const ABSORB_SINK = 7;

/** the recognition service can accept the request and then never answer */
const RECOGNISE_TIMEOUT = 12_000;

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

export class HandwritingRecognizerCanvasController {
  canvas: HTMLCanvasElement;
  #destroyed = false;
  #canvasContext: CanvasRenderingContext2D;
  #currentStroke: Point[] = [];
  #strokes: Stroke[] = [];
  #_isDrawing = false;
  /** CSS pixels; the backing store is this times the device pixel ratio */
  #width = 0;
  #height = 0;
  #dpr = 1;
  /** mottled alpha mask: paper does not drink evenly */
  #blotter: HTMLCanvasElement | null = null;
  /** the page is mid-swallow: it takes no new ink and must not be resized */
  #absorbing = false;
  #frame: number | null = null;
  #resizePending = false;

  readonly = false;

  readonly destroy: () => void;

  get hasInk(): boolean {
    return this.#strokes.length > 0 || this.#currentStroke.length > 0;
  }

  /**
   * How far the nib has travelled across every stroke on the page, in CSS pixels.
   *
   * A tap is a stroke with nowhere to go, and it reads zero. `hasInk` cannot tell the
   * two apart — it counts a single point as ink — which is how a stray click used to
   * reach the recogniser and come back as "I could not make out your hand."
   */
  get inkTravel(): number {
    const strokes = [...this.#strokes.map(({ points }) => points), this.#currentStroke];
    return strokes.reduce(
      (total, points) =>
        total +
        points.reduce((run, { x, y }, i) => {
          const previous = points[i - 1];
          return previous === undefined ? run : run + Math.hypot(x - previous.x, y - previous.y);
        }, 0),
      0,
    );
  }

  get #isDrawing(): boolean {
    return this.#_isDrawing;
  }
  set #isDrawing(isDrawing: boolean) {
    if (this.#destroyed) return;
    if (isDrawing === this.#_isDrawing) return;
    this.#_isDrawing = isDrawing;
    this.#options[isDrawing ? 'onDrawStart' : 'onDrawEnd']?.();
  }

  #options: HandwritingRecognizerCanvasControllerOptions;

  constructor(
    canvas: HTMLCanvasElement,
    options: HandwritingRecognizerCanvasControllerOptions = {},
  ) {
    this.#options = options;
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get canvas context');
    this.#canvasContext = ctx;

    this.resize();
    const detachEventListener = this.#attachEventListeners();
    this.destroy = () => {
      detachEventListener();
      if (this.#frame !== null) cancelAnimationFrame(this.#frame);
      this.#destroyed = true;
    };
  }

  /**
   * Sizes the backing store to the element's real pixels. Anything already drawn is
   * lost, which is why this only runs when the element's box actually changed.
   *
   * The layout box, not `getBoundingClientRect()`. This canvas lives inside a book that
   * is rotated in three dimensions, and a client rect is the *projection* of that — so
   * measuring it while the diary was still shut and turned towards the cursor sized the
   * store to 601px for a 564px page. The browser then stretched one across the other and
   * every stroke landed 6% high. Nothing corrected it either, because opening the book
   * changes no layout box, so the ResizeObserver had nothing to report; it took a whole
   * turn, and the remount that comes with it, before the page drew where you pointed.
   * `clientWidth` and `clientHeight` are the untransformed box, which is what a backing
   * store is measured in.
   */
  resize(): void {
    // resizing reallocates the backing store, which would leave the absorption
    // animation blitting an old snapshot onto a new canvas
    if (this.#absorbing) {
      this.#resizePending = true;
      return;
    }
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === this.#width && height === this.#height && dpr === this.#dpr) return;

    this.#width = width;
    this.#height = height;
    this.#dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.#blotter = null;

    const ctx = this.#canvasContext;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  #attachEventListeners(): () => void {
    const startStroke = this.#startStroke.bind(this);
    const continueStroke = this.#continueStroke.bind(this);
    const endStroke = this.#endStroke.bind(this);
    const handleTouchStart = this.#handleTouchStart.bind(this);
    const handleTouchMove = this.#handleTouchMove.bind(this);
    const handleTouchEnd = this.#handleTouchEnd.bind(this);

    // Mouse events
    this.canvas.addEventListener('mousedown', startStroke);
    this.canvas.addEventListener('mousemove', continueStroke);
    this.canvas.addEventListener('mouseup', endStroke);
    this.canvas.addEventListener('mouseout', endStroke);
    this.canvas.addEventListener('mouseleave', endStroke);

    // Touch events
    this.canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
    this.canvas.addEventListener('touchmove', handleTouchMove, { passive: true });
    this.canvas.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      // Mouse events
      this.canvas.removeEventListener('mousedown', startStroke);
      this.canvas.removeEventListener('mousemove', continueStroke);
      this.canvas.removeEventListener('mouseup', endStroke);
      this.canvas.removeEventListener('mouseout', endStroke);
      this.canvas.removeEventListener('mouseleave', endStroke);

      // Touch events
      this.canvas.removeEventListener('touchstart', handleTouchStart);
      this.canvas.removeEventListener('touchmove', handleTouchMove);
      this.canvas.removeEventListener('touchend', handleTouchEnd);
    };
  }

  #getPointFromEvent({ clientX, clientY }: Pick<MouseEvent, 'clientX' | 'clientY'>): Point {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  /**
   * One segment, drawn twice: a wide faint halo for the ink wicking sideways through
   * the fibre, then the nib on top. A fast hand starves the line thinner.
   */
  #drawSegment(from: Point, to: Point): void {
    const ctx = this.#canvasContext;
    const base = this.#options.lineWidth ?? DEFAULT_LINE_WIDTH;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const width = clamp(base * (1.25 - distance / STARVE_DISTANCE), base * 0.5, base * 1.25);

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);

    ctx.strokeStyle = this.#options.bleedStyle ?? this.#options.strokeStyle ?? DEFAULT_STROKE_STYLE;
    for (const { ratio, alpha } of BLEED_PASSES) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width * ratio;
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.lineWidth = width;
    ctx.strokeStyle = this.#options.strokeStyle ?? DEFAULT_STROKE_STYLE;
    ctx.stroke();
  }

  #startStroke(e: Pick<MouseEvent, 'clientX' | 'clientY'>) {
    if (this.readonly || this.#absorbing) return;
    this.#isDrawing = true;
    const point = this.#getPointFromEvent(e);
    this.#currentStroke = [point];
    // a nib set down leaves a dot even if the hand never moves
    this.#drawSegment(point, point);
  }

  #continueStroke(e: Pick<MouseEvent, 'clientX' | 'clientY'>) {
    if (this.readonly || this.#absorbing) return;
    if (!this.#isDrawing) return;
    const previous = this.#currentStroke[this.#currentStroke.length - 1];
    if (!previous) return;
    const point = this.#getPointFromEvent(e);
    this.#currentStroke.push(point);
    this.#drawSegment(previous, point);
  }

  #endStroke() {
    if (!this.#isDrawing) return;
    if (this.#currentStroke.length > 0) {
      this.#strokes.push({ points: [...this.#currentStroke] });
    }
    this.#currentStroke = [];
    this.#isDrawing = false;
  }

  #handleTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    const [touch] = e.touches;
    if (touch) {
      this.#startStroke(touch);
    }
  }

  #handleTouchMove(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    const [touch] = e.touches;
    if (touch) {
      this.#continueStroke(touch);
    }
  }

  #handleTouchEnd(_e: TouchEvent) {
    this.#endStroke();
  }

  /** Soft overlapping blots. Drawn once per size and reused for every absorption. */
  #getBlotter(): HTMLCanvasElement {
    if (this.#blotter) return this.#blotter;
    const { width, height } = this.canvas;
    const blotter = document.createElement('canvas');
    blotter.width = width;
    blotter.height = height;
    const ctx = blotter.getContext('2d');
    if (ctx) {
      const count = Math.round((width * height) / 9000);
      for (let i = 0; i < count; i++) {
        const x = Math.random() * width;
        const y = Math.random() * height;
        const radius = (12 + Math.random() * 46) * this.#dpr;
        const alpha = 0.25 + Math.random() * 0.75;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(0,0,0,${alpha})`);
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.#blotter = blotter;
    return blotter;
  }

  /**
   * The page drinks whatever is on it: the ink sinks a few pixels, spreads, and is
   * eaten away in patches rather than fading out uniformly. Resolves once the paper
   * is blank again. The strokes are kept, so recognition can still run afterwards.
   */
  absorb(): Promise<void> {
    const { width, height } = this.canvas;
    if (!this.hasInk || width === 0) return Promise.resolve();

    // CSS cannot switch off a requestAnimationFrame loop, so honour the preference here
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.#canvasContext.save();
      this.#canvasContext.setTransform(1, 0, 0, 1, 0, 0);
      this.#canvasContext.clearRect(0, 0, width, height);
      this.#canvasContext.restore();
      return Promise.resolve();
    }

    const snapshot = document.createElement('canvas');
    snapshot.width = width;
    snapshot.height = height;
    snapshot.getContext('2d')?.drawImage(this.canvas, 0, 0);

    const blotter = this.#getBlotter();
    const ctx = this.#canvasContext;
    const sink = ABSORB_SINK * this.#dpr;
    this.#absorbing = true;

    return new Promise(resolve => {
      const start = performance.now();

      const done = () => {
        this.#frame = null;
        this.#absorbing = false;
        // a viewport change during the swallow was deferred; it is safe now
        if (this.#resizePending) {
          this.#resizePending = false;
          this.resize();
        }
        resolve();
      };

      const frame = (now: number) => {
        if (this.#destroyed) return done();
        const progress = clamp((now - start) / ABSORB_DURATION, 0, 1);
        // fast at first, then the last of it lingers in the fibre
        const eased = 1 - (1 - progress) ** 2;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, width, height);

        ctx.filter = `blur(${(eased * 1.1).toFixed(2)}px)`;
        ctx.drawImage(snapshot, 0, eased * sink);
        ctx.filter = 'none';

        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = clamp(eased * 1.9, 0, 1);
        ctx.drawImage(blotter, 0, 0);

        // nothing may linger: the last third takes whatever the blots missed
        ctx.globalAlpha = clamp((eased - 0.7) / 0.3, 0, 1);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        if (progress < 1) {
          requestAnimationFrame(frame);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        resolve();
      };

      requestAnimationFrame(frame);
    });
  }

  clear() {
    const ctx = this.#canvasContext;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    this.#strokes = [];
    this.#currentStroke = [];
    // straight to the field: the setter would fire onDrawEnd and queue another read
    this.#_isDrawing = false;
  }

  #formatTracesForAPI(): [number[], number[], number[]][] {
    return this.#strokes.map(stroke => {
      const xPoints = stroke.points.map(p => p.x);
      const yPoints = stroke.points.map(p => p.y);
      return [xPoints, yPoints, []];
    });
  }

  async recognize(options: RecognitionOptions = {}): Promise<string> {
    if (this.#strokes.length === 0) {
      return '';
    }

    const response = await fetch(GOOGLE_HANDWRITING_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(RECOGNISE_TIMEOUT),
      body: JSON.stringify({
        options: 'enable_pre_space',
        requests: [
          {
            writing_guide: {
              // strokes are recorded in CSS pixels, so the guide must be too
              writing_area_width: options.width || this.#width,
              writing_area_height: options.height || this.#height,
            },
            ink: this.#formatTracesForAPI(),
            language: options.language ?? 'en',
          },
        ],
      }),
    });

    if (!response.ok) {
      switch (response.status) {
        case 403:
          throw new Error('Access denied');
        case 503:
          throw new Error('Cannot connect to recognition server');
        default:
          throw new Error(`HTTP error: ${response.status}`);
      }
    }

    const [statusMessage, result] = (await response.json()) as GoogleHandwritingApiResult;
    if (!result) {
      throw new Error(statusMessage);
    }

    return result[0]?.[1]?.[0] ?? '';
  }
}
