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
import { shape, type ShapeName } from './shapes';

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
  /** Which way the stream flows in: the leaders come from this side. */
  flow?: 'down' | 'up' | 'left' | 'right' | 'out';
  /** Camera offset for a different point of view. */
  view?: [number, number, number];
}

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
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec3 aColFrom;
  attribute vec3 aColTo;
  attribute float aDelay;
  attribute float aSeed;
  varying vec3 vColor;
  varying float vAlpha;

  float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5; }

  void main() {
    float t = clamp(uMix * (1.0 + uSpread) - aDelay * uSpread, 0.0, 1.0);
    // Retro moves in frames, not curves.
    if (uStyle > 1.5) t = floor(t * 7.0) / 7.0;
    float e = ease(t);

    // Each particle takes its own curved road, so the cloud streams rather than slides.
    vec3 mid = mix(aFrom, aTo, 0.5);
    float reach = length(aTo - aFrom);
    vec3 bend = vec3(sin(aSeed * 6.283), cos(aSeed * 4.1) * 0.6 + 0.4, sin(aSeed * 3.3 + 1.0));
    vec3 ctrl = mid + bend * (reach * 0.32 + 0.2);
    vec3 p = mix(mix(aFrom, ctrl, e), mix(ctrl, aTo, e), e);

    float d = uTime * 0.55 + aSeed * 40.0;
    p += vec3(sin(d), cos(d * 1.3), sin(d * 0.7)) * 0.022 * uDrift;
    p *= 1.0 + uBurst * (0.4 + fract(aSeed * 3.7) * 0.9);

    vec4 world = modelMatrix * vec4(p, 1.0);
    vec2 away = world.xy - uPointer.xy;
    float dist = length(away);
    world.xy += normalize(away + 1e-5) * uPush * smoothstep(1.3, 0.0, dist) * 0.38;

    vec4 mv = viewMatrix * world;
    gl_Position = projectionMatrix * mv;
    float size = uSize * (0.55 + fract(aSeed * 13.7) * 0.9);
    gl_PointSize = size * uPixel / -mv.z;

    vec3 c = mix(aColFrom, aColTo, e);
    float teal = clamp((c.g - c.r) * 1.4, 0.0, 1.0);
    float crimson = clamp((c.r - c.g) * 1.4, 0.0, 1.0);
    float light = dot(c, vec3(0.3, 0.5, 0.2));
    vAlpha = (0.5 + 0.5 * fract(aSeed * 7.3)) * (1.0 + 1.1 * sin(3.14159 * t));

    if (uStyle > 1.5) {
      // Retro: snap to a pixel grid and pick from a four-colour palette.
      vec2 px = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uRes;
      px = floor(px / uGrid) * uGrid + uGrid * 0.5;
      gl_Position.xy = (px / uRes * 2.0 - 1.0) * gl_Position.w;
      gl_PointSize = uGrid * (fract(aSeed * 5.1) > 0.82 ? 2.0 : 1.0);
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
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  uniform float uStyle;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (uStyle > 1.5) {
      // Square pixels, hard edges.
      if (vAlpha < 0.5) discard;
      gl_FragColor = vec4(vColor, uOpacity);
      return;
    }
    float r = length(gl_PointCoord - 0.5);
    float a = uStyle > 0.5 ? smoothstep(0.5, 0.3, r) : smoothstep(0.5, 0.0, r);
    if (uStyle < 0.5) a *= a;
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
  private current: ShapeName = 'dust';
  private pose: Required<Omit<Pose, 'scrollStretch' | 'view'>> & Pick<Pose, 'scrollStretch' | 'view'>;
  private progressValue = 0;
  private progressShown = 0;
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

    this.geometry.setAttribute('position', new BufferAttribute(this.to, 3));
    this.geometry.setAttribute('aFrom', new BufferAttribute(this.from, 3));
    this.geometry.setAttribute('aTo', new BufferAttribute(this.to, 3));
    this.geometry.setAttribute('aColFrom', new BufferAttribute(this.colFrom, 3));
    this.geometry.setAttribute('aColTo', new BufferAttribute(this.colTo, 3));
    this.geometry.setAttribute('aDelay', new BufferAttribute(this.delay, 1));
    this.geometry.setAttribute('aSeed', new BufferAttribute(this.seeds, 1));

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
        uSize: { value: 0.05 },
        uPixel: { value: 400 },
        uOpacity: { value: 0 },
        uBurst: { value: 0 },
        uPointer: { value: this.pointerWorld },
        uPush: { value: 0 },
        uStyle: { value: 0 },
        uRes: { value: new Vector2(1, 1) },
        uGrid: { value: 6 },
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
    const target = { ...this.pose, scrollTurn: 0, spin: 0.05, rotX: 0, rotY: 0, rotZ: 0, x: 0, y: 0, z: 0, scale: 1, dim: 1, flow: 'down' as const, scrollStretch: undefined, view: undefined, ...next };

    if (next.shape !== this.current) {
      this.morph(next.shape, next.flow ?? 'down', reduced ? 0 : duration);
    }
    this.pose = target;
    this.progressValue = 0;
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

  private morph(name: ShapeName, flow: NonNullable<Pose['flow']>, duration: number) {
    const u = this.material.uniforms;
    const mixNow = u.uMix.value as number;
    const spread = u.uSpread.value as number;
    const n = this.count;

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

    for (const name of ['aFrom', 'aTo', 'aColFrom', 'aColTo', 'aDelay']) {
      (this.geometry.getAttribute(name) as BufferAttribute).needsUpdate = true;
    }
    this.current = name;

    if (duration <= 0) {
      u.uMix.value = 1;
      return;
    }
    this.fade('mix', 0, 1, duration, (v) => (u.uMix.value = v));
  }

  private layout(duration: number) {
    const p = this.pose;
    const g = this.group;
    // On phones the shape sits centred behind the text, smaller and dimmer.
    const x = this.narrow ? 0 : p.x;
    const y = this.narrow ? (p.y ?? 0) * 0.5 + 0.4 : p.y;
    const scale = this.narrow ? p.scale * 0.72 : p.scale;
    const dim = this.narrow ? p.dim * 0.55 : p.dim;
    const ease = (key: string, from: number, to: number, apply: (v: number) => void) =>
      duration <= 0 ? apply(to) : this.fade(key, from, to, duration, apply);

    ease('x', g.position.x, x, (v) => (g.position.x = v));
    ease('y', g.position.y, y, (v) => (g.position.y = v));
    ease('z', g.position.z, p.z, (v) => (g.position.z = v));
    ease('s', g.scale.x, scale, (v) => g.scale.set(v, v * this.stretch(), v));
    ease('rx', g.rotation.x, p.rotX, (v) => (g.rotation.x = v));
    ease('rz', g.rotation.z, p.rotZ, (v) => (g.rotation.z = v));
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
    g.rotation.y = this.pose.rotY + this.spinAngle + this.pose.scrollTurn * this.progressShown;
    if (this.pose.scrollStretch && !this.tweens.has('s')) g.scale.y = g.scale.x * this.stretch();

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
  };

  private resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the shapes the same size on tall and wide screens alike.
    this.camera.position.z = this.camBase.z = w / h < 1 ? 12.5 : 10;
    this.camera.updateProjectionMatrix();
    this.material.uniforms.uPixel.value = h * ratio * 0.9;
    this.material.uniforms.uRes.value.set(w * ratio, h * ratio);
    this.material.uniforms.uGrid.value = Math.round((w < 760 ? 4 : 6) * ratio);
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
