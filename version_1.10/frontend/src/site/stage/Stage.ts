/**
 * The particle stage: one fixed canvas behind every page. Each particle has a
 * place in the current shape and a place in the next one; a transition flies
 * every particle along its own curve, the leaders first, so the cloud streams
 * from one form into the next instead of fading. Pages ask for a shape and a
 * pose with go(); scroll position inside a section turns and opens it.
 */

import {
  AdditiveBlending,
  NormalBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  PerspectiveCamera,
  Plane,
  Points,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { animator, shape, type Marker, type ShapeName } from './shapes';

export interface Pose {
  shape: ShapeName;
  /** Where the shape sits on wide screens (world units; ±3 is the edge of the text column). */
  x?: number;
  y?: number;
  z?: number;
  scale?: number;
  /** Resting turn, radians. */
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  /** Idle spin, radians per second around y. */
  spin?: number;
  /** Extra turn across the section as it scrolls past. */
  scrollTurn?: number;
  /** Vertical stretch at the start and end of the section (the exploded stack). */
  scrollStretch?: [number, number];
  /** 0..1 brightness. */
  dim?: number;
  /**
   * Which way the stream flows in: the leaders come from this side. 'sweep' draws
   * the shape like a pen stroke, counter-clockwise from the top.
   */
  flow?: 'down' | 'up' | 'left' | 'right' | 'out' | 'sweep';
  /** Camera offset for a different point of view. */
  view?: [number, number, number];
  /**
   * Forms the shape with the scroll instead of on a timer: the particles wait in
   * a wide halo around the screen, then gather across this part of the section
   * (0..1). Scrolling back takes it apart again.
   */
  assemble?: [number, number];
  /** A turn in the screen plane, radians, across this part of the section (0..1). */
  scrollSpin?: { turn: number; range: [number, number] };
  /** Scale on phones, as a share of `scale` (default 0.72). */
  narrowScale?: number;
  /**
   * Turns the shape's twisting particles (Cloud.twist) about `axis`: slowly on
   * their own (`idle`, radians a second) and by `scroll` radians across the
   * section. A helix turning on its axis seems to stream along it.
   */
  twist?: { axis: [number, number, number]; idle: number; scroll: number };
  /**
   * For a shape that moves (an Animator in shapes.ts): it moves only with the
   * scroll. With `perScreen`, by that many units per screen height scrolled,
   * measured from the top of the page, so poses that share the shape continue
   * one motion between them (the staircase: steps climbed). With `perSection`,
   * by the section's own progress (0..1) times that. `evolve` (0..1) is how far
   * along the story this section is; the stage eases towards it.
   */
  animate?: { perScreen?: number; perSection?: number; evolve: number };
}

/** What a watcher hears every frame (see Stage.watch). */
export interface StageFrame {
  /**
   * Screen position, CSS px from the viewport's top left, of each watched point,
   * and its depth in the shape's own units (positive: towards the viewer).
   */
  points: { x: number; y: number; z: number }[];
  /** 0..1, how far the shape being assembled has gathered; 1 when not assembling. */
  form: number;
  /** The shape the particles are in, or heading for. */
  shape: ShapeName;
  /** A moving shape's markers (e.g. the agents' heads), placed like `points`. */
  markers: { x: number; y: number; z: number }[];
}

type Optional = 'scrollStretch' | 'view' | 'assemble' | 'scrollSpin' | 'narrowScale' | 'twist' | 'animate';
type PoseState = Required<Omit<Pose, Optional>> & Pick<Pose, Optional>;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const VERTEX = /* glsl */ `
  uniform float uMix;
  uniform float uSpread;
  uniform float uTime;
  uniform float uDrift;
  uniform float uSize;
  uniform float uPixel;
  uniform float uBurst;
  uniform vec3 uPointer;
  uniform float uPush;
  uniform float uStyle;
  uniform vec2 uRes;
  uniform float uGrid;
  uniform float uSkin;
  uniform vec3 uInk;
  uniform vec3 uLight;
  uniform vec3 uHot;
  uniform vec3 uCold;
  uniform float uGlow;
  uniform float uLeaf;
  uniform float uTwist;
  uniform vec3 uTwistAxis;
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec3 aColFrom;
  attribute vec3 aColTo;
  attribute float aDelay;
  attribute float aSeed;
  attribute float aTwist;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpin;
  varying float vPx;

  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5; }

  void main() {
    float t = clamp(uMix * (1.0 + uSpread) - aDelay * uSpread, 0.0, 1.0);
    float e = ease(t);

    // Twisting particles turn about the twist axis (Rodrigues' rotation).
    float ang = uTwist * aTwist;
    float cs = cos(ang);
    float sn = sin(ang);
    vec3 to = aTo * cs + cross(uTwistAxis, aTo) * sn + uTwistAxis * dot(uTwistAxis, aTo) * (1.0 - cs);

    // Each particle takes its own curved road, so the cloud streams rather than slides.
    vec3 mid = mix(aFrom, to, 0.5);
    float reach = length(to - aFrom);
    vec3 bend = vec3(sin(aSeed * 6.283), cos(aSeed * 4.1) * 0.6 + 0.4, sin(aSeed * 3.3 + 1.0));
    vec3 ctrl = mid + bend * (reach * 0.32 + 0.2);
    vec3 p = mix(mix(aFrom, ctrl, e), mix(ctrl, to, e), e);

    float d = uTime * 0.55 + aSeed * 40.0;
    // A breath of drift, small enough that lines stay lines.
    p += vec3(sin(d), cos(d * 1.3), sin(d * 0.7)) * 0.008 * uDrift;
    p *= 1.0 + uBurst * (0.4 + fract(aSeed * 3.7) * 0.9);

    vec4 world = modelMatrix * vec4(p, 1.0);
    vec2 away = world.xy - uPointer.xy;
    float dist = length(away);
    world.xy += normalize(away + 1e-5) * uPush * smoothstep(1.3, 0.0, dist) * 0.38;

    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;
    // Even sizes: a drawing made of dots reads cleaner than a cloud of mixed blobs.
    float size = uSize * (0.8 + fract(aSeed * 13.7) * 0.4);
    gl_PointSize = size * uPixel / -mv.z;

    vec3 c = mix(aColFrom, aColTo, e);
    float teal = clamp((c.g - c.r) * 1.4, 0.0, 1.0);
    float crimson = clamp((c.r - c.g) * 1.4, 0.0, 1.0);
    float light = dot(c, vec3(0.3, 0.5, 0.2));
    vAlpha = (0.8 + 0.2 * fract(aSeed * 7.3)) * (1.0 + 0.8 * sin(3.14159 * t));

    if (uStyle > 1.5) {
      // Retro: snap to a pixel grid and pick from a four-colour palette.
      vec2 px = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uRes;
      px = floor(px / uGrid) * uGrid + uGrid * 0.5;
      gl_Position.xy = (px / uRes * 2.0 - 1.0) * gl_Position.w;
      gl_PointSize = uGrid;
      // cyan, gold, white, periwinkle: no red, no green
      vColor = crimson > 0.35 ? vec3(1.0, 0.804, 0.459)
        : teal > 0.35 ? vec3(0.451, 0.937, 0.969)
        : light > 0.72 ? vec3(0.957, 0.957, 0.957)
        : vec3(0.416, 0.49, 0.78);
      // Faint halo particles would be solid blocks here: leave them out.
      vAlpha = fract(aSeed * 9.7) > 0.12 && light > 0.32 ? 1.0 : 0.0;
    } else if (uStyle > 0.5) {
      // Classic: ink on paper.
      vec3 ink = vec3(0.1, 0.09, 0.08);
      vColor = mix(mix(ink, vec3(0.05, 0.38, 0.35), teal * 0.8), vec3(0.6, 0.12, 0.18), crimson * 0.85);
      gl_PointSize *= 0.85;
      vAlpha = (0.45 + 0.4 * fract(aSeed * 7.3)) * (1.0 + 0.5 * sin(3.14159 * t));
    } else {
      // Dark: in flight a particle glows; the stream is what leads the eye.
      vColor = c;
    }

    // A skin's own palette (styles/skins.css, theme.ts): teal parts take its
    // hot colour, crimson parts its cold one, the rest its ink, the brightest
    // its light colour.
    if (uSkin > 0.5 && uStyle < 1.5) {
      vec3 base = mix(uInk, uLight, smoothstep(0.45, 0.85, light));
      vColor = mix(mix(base, uHot, teal), uCold, crimson);
      if (uGlow > 0.5) gl_PointSize *= 1.7;
      if (uLeaf > 0.5) {
        // A leaf has less area than a round dot: drawn a little larger. A third of them
        // turn orange, so they read red, orange and yellow like the look's branch.
        gl_PointSize *= 1.55;
        vColor = mix(vColor, vec3(1.0, 0.48, 0.1), step(0.66, fract(aSeed * 17.3)) * 0.85);
      }
    }
    // Each leaf lies at its own angle and turns slowly, one way or the other.
    vSpin = aSeed * 40.0 + uTime * uDrift * (0.25 + fract(aSeed * 5.3) * 0.5) * (fract(aSeed * 2.1) > 0.5 ? 1.0 : -1.0);
    vPx = gl_PointSize;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uStyle;
  uniform float uSkin;
  uniform float uSquare;
  uniform float uGlow;
  uniform float uLeaf;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpin;
  varying float vPx;
  void main() {
    if (uSkin > 0.5 && uStyle < 1.5) {
      if (uLeaf > 0.5) {
        // A small leaf: the shape of the Anime look's branch (ui/AnimeScene.tsx).
        vec2 q = (gl_PointCoord - 0.5) * 2.0;
        float cs = cos(vSpin);
        float sn = sin(vSpin);
        q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
        float hw = 0.38;
        float hl = 0.92;
        // Two arcs that meet in points: their circles' centres and radius.
        float c = (hl * hl - hw * hw) / (2.0 * hw);
        float d = max(length(q - vec2(c, 0.0)), length(q + vec2(c, 0.0))) - (c + hw);
        float aa = 2.0 / max(vPx, 1.0);
        float a = smoothstep(aa, -aa, d);
        if (a <= 0.0) discard;
        // Folded along its midrib, as the scene's leaves: one half a shade darker.
        float shade = (q.x > 0.0 ? 0.8 : 1.0) * mix(0.75, 1.0, smoothstep(0.02, 0.1, abs(q.x)));
        gl_FragColor = vec4(vColor * shade, a * vAlpha * uOpacity);
        return;
      }
      if (uSquare > 0.5) {
        // Square points with hard edges.
        vec2 q = abs(gl_PointCoord - 0.5);
        if (max(q.x, q.y) > 0.36) discard;
        gl_FragColor = vec4(vColor, vAlpha * uOpacity);
        return;
      }
      if (uGlow > 0.5) {
        // A soft orb: bright in the middle, fading wide.
        float g = length(gl_PointCoord - 0.5);
        float glow = smoothstep(0.5, 0.0, g);
        gl_FragColor = vec4(vColor, glow * glow * vAlpha * uOpacity);
        return;
      }
    }
    if (uStyle > 1.5) {
      // Square pixels, hard edges.
      if (vAlpha < 0.5) discard;
      gl_FragColor = vec4(vColor, uOpacity);
      return;
    }
    float r = length(gl_PointCoord - 0.5);
    // A crisp dot with a short soft edge (it used to be an all-glow smudge).
    float a = smoothstep(0.5, 0.3, r);
    gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
  }
`;

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface Tween {
  from: number;
  to: number;
  start: number;
  duration: number;
  apply: (value: number) => void;
  done?: () => void;
}

export interface StageOptions {
  reduced: boolean;
}

export type StageStyle = 'dark' | 'classic' | 'retro';
/** A skin's particle palette (theme.ts ParticleSkin): rgb 0..1. */
export interface StageSkin {
  ink: [number, number, number];
  light: [number, number, number];
  hot: [number, number, number];
  cold: [number, number, number];
  square?: boolean;
  glow?: boolean;
  leaf?: boolean;
}
const STYLE_INDEX: Record<StageStyle, number> = { dark: 0, classic: 1, retro: 2 };

export class Stage {
  readonly count: number;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(35, 1, 0.1, 100);
  private group = new Group();
  private geometry = new BufferGeometry();
  private material: ShaderMaterial;
  private seeds: Float32Array;
  private from: Float32Array;
  private to: Float32Array;
  private colFrom: Float32Array;
  private colTo: Float32Array;
  private delay: Float32Array;
  /** Per particle: does it twist (Cloud.twist)? */
  private twistTo: Float32Array;
  /** The twist angle the shader is using now. */
  private twistAngle = 0;
  /** The idle part of the twist, accumulated while the pose is held. */
  private twistIdle = 0;
  /** An animated shape's evolve level, eased towards the pose's (Pose.animate). */
  private animEvolve = 0;
  /** The markers the moving shape reported this frame. */
  private animMarks: Marker[] = [];
  private twistAxis = new Vector3(0, 1, 0);
  private current: ShapeName = 'dust';
  private pose: PoseState;
  private progressValue = 0;
  private progressShown = 0;
  /** Set by go(): the section's first progress() is taken as-is, not eased into from the last one's. */
  private snapProgress = false;
  /** The pose's resting screen-plane turn; scrollSpin adds to it every frame. */
  private rzBase = 0;
  /**
   * The turn about y carried over from the last pose, fading to nothing. A new
   * pose's rotY and scrollTurn would otherwise apply in one frame: the old shape
   * visibly snapped round before it started to morph.
   */
  private ryCarry = 0;
  private ryCarryPending = false;
  private spinShown = 0;
  /** A shape waiting to gather out of the halo as the section scrolls. */
  private assembling: { shape: ShapeName; flow: NonNullable<Pose['flow']>; range: [number, number] } | null = null;
  /** True once that gathering has started: the morph then follows the scroll. */
  private scrubbing = false;
  private formShown = 1;
  /** Everyone listening for where things are on screen (the ring's words, the agents' names). */
  private watchers = new Set<{ points: Vector3[]; listener: (frame: StageFrame) => void; twist: boolean }>();
  private turned = new Vector3();
  private projected = new Vector3();
  private spinAngle = 0;
  private tweens = new Map<string, Tween>();
  private frame = 0;
  private last = 0;
  private narrow = false;
  private raycaster = new Raycaster();
  private plane = new Plane(new Vector3(0, 0, 1), 0);
  private pointer = new Vector2(9, 9);
  private pointerWorld = new Vector3(99, 99, 0);
  private pushTarget = 0;
  private camBase = new Vector3(0, 0, 10);
  private camTarget = new Vector3(0, 0, 10);
  private camLook = new Vector3();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, private options: StageOptions) {
    const cores = navigator.hardwareConcurrency || 4;
    const small = window.innerWidth < 760;
    this.count = small || cores <= 4 ? 3600 : 7200;

    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);

    const n = this.count;
    this.seeds = new Float32Array(n);
    for (let i = 0; i < n; i += 1) this.seeds[i] = Math.random();
    const start = shape('dust', n);
    this.from = new Float32Array(start.pos);
    this.to = new Float32Array(start.pos);
    this.colFrom = new Float32Array(start.col);
    this.colTo = new Float32Array(start.col);
    this.delay = new Float32Array(n);
    this.twistTo = new Float32Array(n);

    this.geometry.setAttribute('position', new BufferAttribute(this.to, 3));
    this.geometry.setAttribute('aFrom', new BufferAttribute(this.from, 3));
    this.geometry.setAttribute('aTo', new BufferAttribute(this.to, 3));
    this.geometry.setAttribute('aColFrom', new BufferAttribute(this.colFrom, 3));
    this.geometry.setAttribute('aColTo', new BufferAttribute(this.colTo, 3));
    this.geometry.setAttribute('aDelay', new BufferAttribute(this.delay, 1));
    this.geometry.setAttribute('aSeed', new BufferAttribute(this.seeds, 1));
    this.geometry.setAttribute('aTwist', new BufferAttribute(this.twistTo, 1));

    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uMix: { value: 1 },
        uSpread: { value: 0.7 },
        uTime: { value: 0 },
        uDrift: { value: options.reduced ? 0 : 1 },
        uSize: { value: 0.042 },
        uPixel: { value: 400 },
        uOpacity: { value: 0 },
        uBurst: { value: 0 },
        uPointer: { value: this.pointerWorld },
        uPush: { value: 0 },
        uStyle: { value: 0 },
        uSkin: { value: 0 },
        uInk: { value: new Vector3(1, 1, 1) },
        uLight: { value: new Vector3(1, 1, 1) },
        uHot: { value: new Vector3(1, 1, 1) },
        uCold: { value: new Vector3(1, 1, 1) },
        uSquare: { value: 0 },
        uGlow: { value: 0 },
        uLeaf: { value: 0 },
        uRes: { value: new Vector2(1, 1) },
        uGrid: { value: 6 },
        uTwist: { value: 0 },
        uTwistAxis: { value: this.twistAxis },
      },
    });

    const points = new Points(this.geometry, this.material);
    points.frustumCulled = false;
    this.group.add(points);
    this.scene.add(this.group);

    this.pose = {
      shape: 'dust',
      x: 0,
      y: 0,
      z: 0,
      scale: 1,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      spin: 0.05,
      scrollTurn: 0,
      dim: 1,
      flow: 'down',
      scrollStretch: undefined,
      view: undefined,
    };

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.fade('opacity', 0, 1, 1200, (v) => (this.material.uniforms.uOpacity.value = v));
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Moves to a shape and pose. Same shape: only the pose changes. */
  go(next: Pose, duration = 1900) {
    const reduced = this.options.reduced;
    const target: PoseState = { ...this.pose, scrollTurn: 0, spin: 0.05, rotX: 0, rotY: 0, rotZ: 0, x: 0, y: 0, z: 0, scale: 1, dim: 1, flow: 'down' as const, scrollStretch: undefined, view: undefined, assemble: undefined, scrollSpin: undefined, narrowScale: undefined, twist: undefined, animate: undefined, ...next };

    // Carry the current screen-plane turn over as the new base, folded into
    // ±half a turn, so leaving a spun pose eases back instead of snapping.
    const turn = Math.PI * 2;
    const rz = this.group.rotation.z;
    this.rzBase = rz - Math.round(rz / turn) * turn;
    this.spinShown = 0;

    if (next.assemble && !reduced) {
      if (this.assembling?.shape !== next.shape && this.current !== next.shape) {
        this.morph('halo', 'out', duration * 0.37);
        this.assembling = { shape: next.shape, flow: next.flow ?? 'out', range: next.assemble };
        this.scrubbing = false;
        this.formShown = 0;
      }
    } else {
      this.assembling = null;
      this.scrubbing = false;
      this.formShown = 1;
      if (next.shape !== this.current) {
        this.morph(next.shape, next.flow ?? 'down', reduced ? 0 : duration);
      }
    }
    this.pose = target;
    // Measured on the next frame, once this section's progress has come in.
    this.ryCarryPending = true;
    this.progressValue = 0;
    // Every section starts from where the visitor actually is; the turn they
    // would otherwise sweep through is carried over and faded instead (ryCarry).
    this.snapProgress = true;
    // A pose that doesn't spin should face the viewer: unwind to the nearest full turn.
    if (target.spin === 0) {
      const turn = Math.PI * 2;
      const facing = Math.round(this.spinAngle / turn) * turn;
      if (reduced) this.spinAngle = facing;
      else this.fade('spin', this.spinAngle, facing, duration * 0.9, (v) => (this.spinAngle = v));
    }
    this.layout(reduced ? 0 : duration * 0.9);
  }

  /** 0..1 position inside the current section. */
  progress(value: number) {
    this.progressValue = value;
    // A scroll-driven pose starts where the visitor actually is, not where the
    // last section left off; otherwise it would sweep through itself on entry.
    if (this.snapProgress) {
      this.progressShown = value;
      this.snapProgress = false;
    }
  }

  /**
   * Reports, every frame, where these points of the shape (in the shape's own
   * units, before the pose moves it) land on screen. With `twist`, the points
   * turn with the shape's twisting particles (Pose.twist). Any number may
   * listen at once; the returned function stops this one.
   */
  watch(points: [number, number, number][], listener: (frame: StageFrame) => void, twist = false): () => void {
    const watcher = { points: points.map(([x, y, z]) => new Vector3(x, y, z)), listener, twist };
    this.watchers.add(watcher);
    return () => {
      this.watchers.delete(watcher);
    };
  }

  /** A skin's palette over the current style, or none (null). */
  setSkin(skin: StageSkin | null) {
    const u = this.material.uniforms;
    u.uSkin.value = skin ? 1 : 0;
    if (!skin) return;
    (u.uInk.value as Vector3).set(...skin.ink);
    (u.uLight.value as Vector3).set(...skin.light);
    (u.uHot.value as Vector3).set(...skin.hot);
    (u.uCold.value as Vector3).set(...skin.cold);
    u.uSquare.value = skin.square ? 1 : 0;
    u.uGlow.value = skin.glow ? 1 : 0;
    u.uLeaf.value = skin.leaf ? 1 : 0;
  }

  /** Glow, ink or pixels. */
  setStyle(style: StageStyle) {
    this.material.uniforms.uStyle.value = STYLE_INDEX[style];
    // Light adds up on a dark sky; ink and pixels are painted over the page.
    this.material.blending = style === 'dark' ? AdditiveBlending : NormalBlending;
    this.material.needsUpdate = true;
  }

  /** One outward breath, e.g. when a message is sent. */
  burst() {
    if (this.options.reduced) return;
    this.fade('burst', 0, 1, 380, (v) => (this.material.uniforms.uBurst.value = v), () =>
      this.fade('burst', 1, 0, 1400, (v) => (this.material.uniforms.uBurst.value = v))
    );
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onPointer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
  }

  /* ---------------------------------------------------------------- inside */

  /** `scrub`: the mix is left at 0 for tick() to drive from the scroll. */
  private morph(name: ShapeName, flow: NonNullable<Pose['flow']>, duration: number, scrub = false) {
    const u = this.material.uniforms;
    const mixNow = u.uMix.value as number;
    const spread = u.uSpread.value as number;
    const n = this.count;

    // A twisted target is drawn turned: bake that turn in, so the hand-over is seamless.
    if (this.twistAngle !== 0) this.bakeTwist();

    // Freeze where every particle is right now, so a transition can start mid-flight.
    if (mixNow < 1) {
      for (let i = 0; i < n; i += 1) {
        const t = Math.min(1, Math.max(0, mixNow * (1 + spread) - this.delay[i] * spread));
        const e = easeInOutCubic(t);
        const s = this.seeds[i];
        const k = i * 3;
        const fx = this.from[k], fy = this.from[k + 1], fz = this.from[k + 2];
        const tx = this.to[k], ty = this.to[k + 1], tz = this.to[k + 2];
        const reach = Math.hypot(tx - fx, ty - fy, tz - fz) * 0.32 + 0.2;
        const cx = (fx + tx) / 2 + Math.sin(s * 6.283) * reach;
        const cy = (fy + ty) / 2 + (Math.cos(s * 4.1) * 0.6 + 0.4) * reach;
        const cz = (fz + tz) / 2 + Math.sin(s * 3.3 + 1) * reach;
        const ax = fx + (cx - fx) * e, ay = fy + (cy - fy) * e, az = fz + (cz - fz) * e;
        const bx = cx + (tx - cx) * e, by = cy + (ty - cy) * e, bz = cz + (tz - cz) * e;
        this.from[k] = ax + (bx - ax) * e;
        this.from[k + 1] = ay + (by - ay) * e;
        this.from[k + 2] = az + (bz - az) * e;
        for (let c = 0; c < 3; c += 1) this.colFrom[k + c] += (this.colTo[k + c] - this.colFrom[k + c]) * e;
      }
    } else {
      this.from.set(this.to);
      this.colFrom.set(this.colTo);
    }

    const cloud = shape(name, n);
    this.to.set(cloud.pos);
    this.colTo.set(cloud.col);
    if (cloud.twist) this.twistTo.set(cloud.twist);
    else this.twistTo.fill(0);

    // The leaders: whoever is nearest the side the stream comes from goes first.
    let lo = Infinity, hi = -Infinity;
    const key = (i: number) => {
      const k = i * 3;
      switch (flow) {
        case 'up':
          return this.to[k + 1];
        case 'left':
          return -this.to[k];
        case 'right':
          return this.to[k];
        case 'out':
          return Math.hypot(this.to[k], this.to[k + 1], this.to[k + 2]);
        case 'sweep': {
          const a = Math.atan2(-this.to[k], this.to[k + 1]);
          return a < 0 ? a + Math.PI * 2 : a;
        }
        default:
          // down: the top of the shape fills first
          return -this.to[k + 1];
      }
    };
    for (let i = 0; i < n; i += 1) {
      const v = key(i);
      this.delay[i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const span = hi - lo || 1;
    for (let i = 0; i < n; i += 1) {
      this.delay[i] = ((this.delay[i] - lo) / span) * 0.78 + this.seeds[i] * 0.22;
    }

    for (const name of ['aFrom', 'aTo', 'aColFrom', 'aColTo', 'aDelay', 'aTwist']) {
      (this.geometry.getAttribute(name) as BufferAttribute).needsUpdate = true;
    }
    this.current = name;

    if (scrub) {
      this.tweens.delete('mix');
      u.uMix.value = 0;
      return;
    }
    if (duration <= 0) {
      u.uMix.value = 1;
      return;
    }
    this.fade('mix', 0, 1, duration, (v) => (u.uMix.value = v));
  }

  /**
   * Turns the twisting particles' targets by the current twist for real, then
   * zeroes the twist: what the shader drew a moment ago is now plain positions.
   */
  private bakeTwist() {
    const a = this.twistAngle;
    const cs = Math.cos(a), sn = Math.sin(a);
    const { x: kx, y: ky, z: kz } = this.twistAxis;
    for (let i = 0; i < this.count; i += 1) {
      if (!this.twistTo[i]) continue;
      const k = i * 3;
      const vx = this.to[k], vy = this.to[k + 1], vz = this.to[k + 2];
      const dot = (kx * vx + ky * vy + kz * vz) * (1 - cs);
      this.to[k] = vx * cs + (ky * vz - kz * vy) * sn + kx * dot;
      this.to[k + 1] = vy * cs + (kz * vx - kx * vz) * sn + ky * dot;
      this.to[k + 2] = vz * cs + (kx * vy - ky * vx) * sn + kz * dot;
      this.twistTo[i] = 0;
    }
    this.twistAngle = 0;
    this.twistIdle = 0;
    this.material.uniforms.uTwist.value = 0;
  }

  private layout(duration: number) {
    const p = this.pose;
    const g = this.group;
    // On phones the shape sits centred behind the text, smaller and dimmer.
    const x = this.narrow ? 0 : p.x;
    const y = this.narrow ? (p.y ?? 0) * 0.5 + 0.4 : p.y;
    const scale = this.narrow ? p.scale * (p.narrowScale ?? 0.72) : p.scale;
    const dim = this.narrow ? p.dim * 0.55 : p.dim;
    const ease = (key: string, from: number, to: number, apply: (v: number) => void) =>
      duration <= 0 ? apply(to) : this.fade(key, from, to, duration, apply);

    ease('x', g.position.x, x, (v) => (g.position.x = v));
    ease('y', g.position.y, y, (v) => (g.position.y = v));
    ease('z', g.position.z, p.z, (v) => (g.position.z = v));
    ease('s', g.scale.x, scale, (v) => g.scale.set(v, v * this.stretch(), v));
    ease('rx', g.rotation.x, p.rotX, (v) => (g.rotation.x = v));
    ease('rz', this.rzBase, p.rotZ, (v) => (this.rzBase = v));
    ease('dim', this.material.uniforms.uOpacity.value as number, dim, (v) => (this.material.uniforms.uOpacity.value = v));
    const view = p.view ?? [0, 0, 0];
    this.camTarget.set(this.camBase.x + view[0], this.camBase.y + view[1], this.camBase.z + view[2]);
  }

  private stretch() {
    const s = this.pose.scrollStretch;
    if (!s) return 1;
    return s[0] + (s[1] - s[0]) * this.progressShown;
  }

  private fade(key: string, from: number, to: number, duration: number, apply: (v: number) => void, done?: () => void) {
    this.tweens.set(key, { from, to, start: performance.now(), duration, apply, done });
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const u = this.material.uniforms;
    u.uTime.value = now / 1000;

    for (const [key, tween] of this.tweens) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      // The morph's own easing lives in the shader; everything else eases here.
      const k = key === 'mix' ? t : easeInOutCubic(t);
      tween.apply(tween.from + (tween.to - tween.from) * k);
      if (t >= 1) {
        this.tweens.delete(key);
        tween.done?.();
      }
    }

    // Scroll inside a section turns the shape; smoothed so wheel steps don't jerk it.
    this.progressShown += (this.progressValue - this.progressShown) * Math.min(1, dt * 4);
    if (!this.options.reduced && !this.tweens.has('spin')) this.spinAngle += this.pose.spin * dt;
    const g = this.group;
    const ry = this.pose.rotY + this.spinAngle + this.pose.scrollTurn * this.progressShown;
    if (this.ryCarryPending) {
      this.ryCarry = g.rotation.y - ry;
      this.ryCarryPending = false;
    }
    this.ryCarry *= Math.exp(-dt * 2.6);
    if (Math.abs(this.ryCarry) < 1e-4) this.ryCarry = 0;
    g.rotation.y = ry + this.ryCarry;
    if (this.pose.scrollStretch && !this.tweens.has('s')) g.scale.y = g.scale.x * this.stretch();

    // Gathering with the scroll: once the halo has settled round the edges and the
    // section reaches the start of its range, the halo flows into the shape and
    // the scroll decides how far.
    // Capped in speed, so a fast fling or an entry from below still reads as a gathering.
    if (this.assembling) {
      const [a, b] = this.assembling.range;
      const goal = clamp01((this.progressShown - a) / (b - a));
      if (!this.scrubbing && goal > 0 && !this.tweens.has('mix')) {
        this.morph(this.assembling.shape, this.assembling.flow, 0, true);
        this.scrubbing = true;
        this.formShown = 0;
      }
      if (this.scrubbing) {
        const step = dt * 1.7;
        this.formShown += Math.max(-step, Math.min(step, goal - this.formShown));
        u.uMix.value = this.formShown;
      }
    }

    // The screen-plane turn, eased the same way so the whole shape rolls rather than jumps.
    const spin = this.pose.scrollSpin;
    const spinGoal = spin && !this.options.reduced ? spin.turn * easeInOutCubic(clamp01((this.progressShown - spin.range[0]) / (spin.range[1] - spin.range[0]))) : 0;
    this.spinShown += (spinGoal - this.spinShown) * Math.min(1, dt * 5);
    g.rotation.z = this.rzBase + this.spinShown;

    // Twist: a slow turn of its own, plus the scroll's share.
    const twist = this.pose.twist;
    if (twist && !this.options.reduced) {
      this.twistAxis.set(...twist.axis).normalize();
      this.twistIdle += twist.idle * dt;
      this.twistAngle = this.twistIdle + twist.scroll * this.progressShown;
      u.uTwist.value = this.twistAngle;
    }

    // A moving shape is redrawn every frame from how far down the page the visitor is.
    const anim = this.pose.animate;
    if (anim && !this.options.reduced && this.current === this.pose.shape) {
      const move = animator(this.current, this.count);
      if (move) {
        this.animEvolve += (anim.evolve - this.animEvolve) * Math.min(1, dt * 1.5);
        const at =
          anim.perSection !== undefined
            ? this.progressShown * anim.perSection
            : (window.scrollY / Math.max(window.innerHeight, 1)) * (anim.perScreen ?? 1);
        this.animMarks = move(this.to, this.colTo, at, this.animEvolve) ?? [];
        (this.geometry.getAttribute('aTo') as BufferAttribute).needsUpdate = true;
        (this.geometry.getAttribute('aColTo') as BufferAttribute).needsUpdate = true;
      }
    }

    // Pointer: particles near it lean away, then settle.
    this.pushTarget *= 0.96;
    u.uPush.value += (this.pushTarget - (u.uPush.value as number)) * Math.min(1, dt * 6);

    // Camera drifts toward its view and follows the pointer a touch.
    const px = this.options.reduced ? 0 : this.pointer.x;
    const py = this.options.reduced ? 0 : this.pointer.y;
    const cam = this.camera.position;
    const tx = this.camTarget.x + (Math.abs(px) < 2 ? px * 0.35 : 0);
    const ty = this.camTarget.y + (Math.abs(py) < 2 ? py * 0.22 : 0);
    cam.x += (tx - cam.x) * Math.min(1, dt * 1.8);
    cam.y += (ty - cam.y) * Math.min(1, dt * 1.8);
    cam.z += (this.camTarget.z - cam.z) * Math.min(1, dt * 1.8);
    this.camLook.set(g.position.x * 0.35, 0, 0);
    this.camera.lookAt(this.camLook);

    this.renderer.render(this.scene, this.camera);

    // After render, so the matrices are this frame's.
    if (this.watchers.size) {
      const [w, h] = this.size();
      const v = this.projected;
      const markers = (this.pose.animate && this.current === this.pose.shape ? this.animMarks : []).map(([x, y, z]) => {
        v.set(x, y, z).applyMatrix4(g.matrixWorld).project(this.camera);
        return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, z };
      });
      const form = this.assembling ? (this.scrubbing ? this.formShown : 0) : 1;
      const shape = this.assembling?.shape ?? this.current;
      for (const watcher of this.watchers) {
        const turn = watcher.twist ? this.twistAngle : 0;
        const points = watcher.points.map((point) => {
          const p = turn ? this.turned.copy(point).applyAxisAngle(this.twistAxis, turn) : point;
          const z = p.z;
          v.copy(p).applyMatrix4(g.matrixWorld).project(this.camera);
          return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, z };
        });
        watcher.listener({ points, markers, form, shape });
      }
    }
  };

  /**
   * The canvas's own box, in CSS pixels. On a phone it is the full screen
   * height (100vh, the height with the browser's toolbars hidden), which is
   * taller than innerHeight while the toolbars show. Drawing at innerHeight
   * stretched every shape tall, so it looked squeezed until the first scroll
   * hid the toolbar. Measured, the shapes keep their proportions and stay
   * still as the toolbars come and go.
   */
  private size(): [number, number] {
    const el = this.renderer.domElement;
    return [el.clientWidth || window.innerWidth, el.clientHeight || window.innerHeight];
  }

  private resize = () => {
    const [w, h] = this.size();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the shapes the same size on tall and wide screens alike.
    this.camera.position.z = this.camBase.z = w / h < 1 ? 12.5 : 10;
    this.camera.updateProjectionMatrix();
    this.material.uniforms.uPixel.value = h * ratio * 0.9;
    this.material.uniforms.uRes.value.set(w * ratio, h * ratio);
    this.material.uniforms.uGrid.value = Math.max(2, Math.round(3 * ratio));
    const wasNarrow = this.narrow;
    this.narrow = w < 900;
    if (wasNarrow !== this.narrow) this.layout(0);
    else this.camTarget.z = this.camBase.z + (this.pose.view?.[2] ?? 0);
  };

  private onPointer = (event: PointerEvent) => {
    if (this.options.reduced || event.pointerType === 'touch') return;
    this.pointer.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.ray.intersectPlane(this.plane, this.pointerWorld);
    this.pushTarget = 1;
  };

  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
    } else if (!this.disposed) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  };
}
