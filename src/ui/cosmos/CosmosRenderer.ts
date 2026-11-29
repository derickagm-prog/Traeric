import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Frame } from '../../worker/protocol';
import { sim, hueOf } from '../sim';
import { cosmosApi, type ZoomLevel } from '../cosmosApi';
import { PALETTE, PULSE_COLORS } from './palette';
import {
  FLASH_FRAG,
  FLASH_VERT,
  HALO_FRAG,
  HALO_VERT,
  LATTICE_FRAG,
  LATTICE_VERT,
  LINE_FRAG,
  LINE_VERT,
  ORG_FRAG,
  ORG_VERT,
  PYLON_FRAG,
  PYLON_VERT,
} from './shaders';

/**
 * The universe seen from inside. Everything drawn here is read from the
 * latest Frame: the node lattice, its free energy, signals, processing cores,
 * organisms and the events (pulses) of the last half second.
 *
 * World space: one unit per node, the lattice on the y = 0 plane, node (x, y)
 * centred at (x + 0.5 - size / 2, 0, y + 0.5 - size / 2).
 */

const PULSE_LIFE = 0.5; // seconds
const MAX_LINES = 4096;
const MAX_FLASHES = 4096;
const TWEEN_MS = 340;
const CLOSE_DISTANCE = 13; // canonical camera distance for level 4
const FOV = 42;
const DEFAULT_ENERGY_CAP = 2000;
const DEFAULT_MAX_GENOME = 96;
const IDLE_DRIFT_AFTER_MS = 12000;

const additive = {
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
} as const;

export class CosmosRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 4000);
  private controls: OrbitControls;
  private raf = 0;
  private disposed = false;
  private unsubs: Array<() => void> = [];
  private resizeObserver: ResizeObserver;
  private t0 = performance.now();

  private size = 0;
  private fitDistance = 100;

  // lattice
  private latticeGeo: THREE.BufferGeometry | null = null;
  private latticeMesh: THREE.Mesh | null = null;
  private latticeMat: THREE.ShaderMaterial;
  private dataTex: THREE.DataTexture | null = null;
  private data = new Uint8Array(0);

  // organisms
  private orgCap = 0;
  private orgGeo: THREE.InstancedBufferGeometry;
  private haloGeo: THREE.InstancedBufferGeometry;
  private orgMat: THREE.ShaderMaterial;
  private haloMat: THREE.ShaderMaterial;
  private orgMesh: THREE.Mesh;
  private haloMesh: THREE.Mesh;
  private aPrev!: THREE.InstancedBufferAttribute;
  private aCur!: THREE.InstancedBufferAttribute;
  private aColor!: THREE.InstancedBufferAttribute;
  private aDims!: THREE.InstancedBufferAttribute;
  private lastPos = new Map<number, number>();
  private nextPos = new Map<number, number>();
  private frameAt = 0;
  private frameInterval = 85;
  private energyCap = DEFAULT_ENERGY_CAP;
  private maxGenome = DEFAULT_MAX_GENOME;
  /** hue (degrees, integer) → rgb, precomputed so colouring 16k organisms allocates nothing. */
  private hueLut = new Float32Array(360 * 3);

  // cores
  private pylonCap = 0;
  private pylonGeo: THREE.InstancedBufferGeometry;
  private pylonMat: THREE.ShaderMaterial;
  private pylonMesh: THREE.Mesh;
  private pylonPos!: THREE.InstancedBufferAttribute;

  // pulses
  private lineGeo = new THREE.BufferGeometry();
  private lineMat: THREE.ShaderMaterial;
  private lines: THREE.LineSegments;
  private linePos = new THREE.BufferAttribute(new Float32Array(MAX_LINES * 6), 3);
  private lineColor = new THREE.BufferAttribute(new Float32Array(MAX_LINES * 6), 3);
  private lineBirth = new THREE.BufferAttribute(new Float32Array(MAX_LINES * 2).fill(-1e3), 1);
  private lineHead = 0;
  private flashGeo: THREE.InstancedBufferGeometry;
  private flashMat: THREE.ShaderMaterial;
  private flashes: THREE.Mesh;
  private flashPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLASHES * 2), 2);
  private flashColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLASHES * 3), 3);
  private flashBirth = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLASHES).fill(-1e3), 1);
  private flashKind = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLASHES), 1);
  private flashHead = 0;
  private pulseRgb = PULSE_COLORS.map((c) => new THREE.Color(c));

  // selection and brush
  private selRing: THREE.Mesh;
  private selBeam: THREE.Line;
  private selPos = new THREE.Vector3();
  private selTarget = new THREE.Vector3();
  private selId = -1;
  private brush: THREE.LineLoop;
  private brushNode = { x: -1, y: -1, active: false };

  // camera animation and input
  private tween: {
    start: number;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromDist: number;
    toDist: number;
  } | null = null;
  private lastInteraction = performance.now();
  private down = { x: 0, y: 0, t: 0, id: -1, moved: false };
  private pointers = 0;
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private v2 = new THREE.Vector2();
  private v3a = new THREE.Vector3();
  private v3b = new THREE.Vector3();
  private tmpColor = new THREE.Color();

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(PALETTE.background, 1);
    const canvas = this.renderer.domElement;
    // Out of flow, so the canvas can never push its container's size around.
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.outline = 'none';
    container.appendChild(canvas);

    for (let h = 0; h < 360; h++) {
      this.tmpColor.setHSL(h / 360, 0.85, 0.6);
      this.hueLut[h * 3] = this.tmpColor.r;
      this.hueLut[h * 3 + 1] = this.tmpColor.g;
      this.hueLut[h * 3 + 2] = this.tmpColor.b;
    }

    // ---- controls: drag pans over the lattice, right-drag / two fingers rotate, wheel / pinch zooms
    this.controls = new OrbitControls(this.camera, canvas);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = false;
    c.zoomToCursor = true;
    c.rotateSpeed = 0.6;
    c.zoomSpeed = 1.1;
    c.minPolarAngle = 0;
    c.maxPolarAngle = Math.PI * 0.46;
    c.minDistance = 4;
    c.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    c.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    c.autoRotateSpeed = 0.12;
    c.addEventListener('start', this.onControlStart);

    // ---- materials (size-independent; uSize is updated on rebuild)
    const uSize = { value: 1 };
    const uMix = { value: 1 };
    const uTime = { value: 0 };
    const uLife = { value: PULSE_LIFE };
    this.latticeMat = new THREE.ShaderMaterial({
      vertexShader: LATTICE_VERT,
      fragmentShader: LATTICE_FRAG,
      uniforms: {
        uData: { value: null },
        uSize,
        uShowEnergy: { value: 1 },
        uShowSignals: { value: 1 },
        uEnergyLow: { value: new THREE.Color(PALETTE.energyLow) },
        uEnergyHigh: { value: new THREE.Color(PALETTE.energyHigh) },
        uCore: { value: new THREE.Color(PALETTE.core) },
        uSignal: { value: new THREE.Color(PALETTE.signal) },
        uCreator: { value: new THREE.Color(PALETTE.creator) },
      },
    });

    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

    this.orgGeo = new THREE.InstancedBufferGeometry();
    this.orgGeo.setIndex(box.index);
    this.orgGeo.setAttribute('position', box.getAttribute('position'));
    this.orgGeo.setAttribute('normal', box.getAttribute('normal'));
    this.haloGeo = new THREE.InstancedBufferGeometry();
    this.haloGeo.setIndex(quad.index);
    this.haloGeo.setAttribute('position', quad.getAttribute('position'));
    this.orgMat = new THREE.ShaderMaterial({ vertexShader: ORG_VERT, fragmentShader: ORG_FRAG, uniforms: { uSize, uMix } });
    this.haloMat = new THREE.ShaderMaterial({
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      uniforms: { uSize, uMix },
      ...additive,
    });
    this.orgMesh = new THREE.Mesh(this.orgGeo, this.orgMat);
    this.haloMesh = new THREE.Mesh(this.haloGeo, this.haloMat);
    this.allocOrganisms(4096);

    this.pylonGeo = new THREE.InstancedBufferGeometry();
    this.pylonGeo.setIndex(box.index);
    this.pylonGeo.setAttribute('position', box.getAttribute('position'));
    this.pylonMat = new THREE.ShaderMaterial({
      vertexShader: PYLON_VERT,
      fragmentShader: PYLON_FRAG,
      uniforms: { uSize, uMinWidth: { value: 0.14 }, uCore: { value: new THREE.Color(PALETTE.core) } },
      ...additive,
      depthTest: false,
    });
    this.pylonMesh = new THREE.Mesh(this.pylonGeo, this.pylonMat);
    this.allocPylons(256);

    this.lineGeo.setAttribute('position', this.linePos);
    this.lineGeo.setAttribute('aColor', this.lineColor);
    this.lineGeo.setAttribute('aBirth', this.lineBirth);
    this.lineMat = new THREE.ShaderMaterial({
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
      uniforms: { uTime, uLife },
      ...additive,
      depthTest: false,
    });
    this.lines = new THREE.LineSegments(this.lineGeo, this.lineMat);

    this.flashGeo = new THREE.InstancedBufferGeometry();
    this.flashGeo.setIndex(quad.index);
    this.flashGeo.setAttribute('position', quad.getAttribute('position'));
    this.flashGeo.setAttribute('aPos', this.flashPos);
    this.flashGeo.setAttribute('aColor', this.flashColor);
    this.flashGeo.setAttribute('aBirth', this.flashBirth);
    this.flashGeo.setAttribute('aKind', this.flashKind);
    this.flashGeo.instanceCount = MAX_FLASHES;
    this.flashMat = new THREE.ShaderMaterial({
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      uniforms: { uTime, uLife, uSize },
      ...additive,
      depthTest: false,
    });
    this.flashes = new THREE.Mesh(this.flashGeo, this.flashMat);

    for (const a of [this.linePos, this.lineColor, this.lineBirth, this.flashPos, this.flashColor, this.flashBirth, this.flashKind]) {
      a.setUsage(THREE.DynamicDrawUsage);
    }

    // ---- selection ring + marker, creator brush
    this.selRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.9, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: PALETTE.selection, ...additive, depthTest: false }),
    );
    this.selBeam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]),
      new THREE.LineBasicMaterial({ color: PALETTE.selection, ...additive, depthTest: false, opacity: 0.6 }),
    );
    const circle: THREE.Vector3[] = [];
    for (let i = 0; i < 72; i++) circle.push(new THREE.Vector3(Math.cos((i / 72) * Math.PI * 2), 0, Math.sin((i / 72) * Math.PI * 2)));
    this.brush = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(circle),
      new THREE.LineBasicMaterial({ color: PALETTE.creator, ...additive, depthTest: false }),
    );
    this.selRing.visible = this.selBeam.visible = this.brush.visible = false;

    const order: Array<[THREE.Object3D, number]> = [
      [this.haloMesh, 1],
      [this.orgMesh, 0],
      [this.pylonMesh, 2],
      [this.flashes, 3],
      [this.lines, 4],
      [this.selRing, 5],
      [this.selBeam, 5],
      [this.brush, 6],
    ];
    for (const [o, r] of order) {
      o.frustumCulled = false;
      o.renderOrder = r;
      this.scene.add(o);
    }

    // ---- input
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.rebuild(64);

    cosmosApi.register({ focusOn: this.focusOn, setLevel: this.setLevel });
    this.unsubs.push(cosmosApi.subscribe(this.applyOptions));
    this.unsubs.push(sim.onFrame(this.onFrame));
    this.applyOptions();

    this.raf = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ set-up

  private allocOrganisms(cap: number): void {
    this.orgCap = cap;
    this.aPrev = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.aCur = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.aDims = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    for (const g of [this.orgGeo, this.haloGeo]) {
      // Dropping the old attributes makes three release their GPU buffers.
      g.dispose();
      g.setAttribute('aPrev', this.aPrev);
      g.setAttribute('aCur', this.aCur);
      g.setAttribute('aColor', this.aColor);
      g.setAttribute('aDims', this.aDims);
    }
    for (const a of [this.aPrev, this.aCur, this.aColor, this.aDims]) a.setUsage(THREE.DynamicDrawUsage);
  }

  private allocPylons(cap: number): void {
    this.pylonCap = cap;
    this.pylonGeo.dispose();
    this.pylonPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.pylonPos.setUsage(THREE.DynamicDrawUsage);
    this.pylonGeo.setAttribute('aPos', this.pylonPos);
  }

  /** Builds everything that depends on the size of the universe and resets the camera. */
  private rebuild(size: number): void {
    this.size = size;
    if (this.latticeMesh) this.scene.remove(this.latticeMesh);
    this.latticeGeo?.dispose();
    this.dataTex?.dispose();

    this.data = new Uint8Array(size * size * 4);
    this.dataTex = new THREE.DataTexture(this.data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.dataTex.magFilter = THREE.NearestFilter;
    this.dataTex.minFilter = THREE.NearestFilter;
    this.dataTex.generateMipmaps = false;
    this.dataTex.colorSpace = THREE.NoColorSpace;
    this.dataTex.needsUpdate = true;
    this.latticeMat.uniforms.uData.value = this.dataTex;
    this.latticeMat.uniforms.uSize.value = size;

    this.latticeGeo = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    this.latticeMesh = new THREE.Mesh(this.latticeGeo, this.latticeMat);
    this.latticeMesh.renderOrder = -1;
    this.scene.add(this.latticeMesh);

    this.orgGeo.instanceCount = 0;
    this.haloGeo.instanceCount = 0;
    this.pylonGeo.instanceCount = 0;
    this.lastPos.clear();
    (this.lineBirth.array as Float32Array).fill(-1e3);
    (this.flashBirth.array as Float32Array).fill(-1e3);
    this.lineBirth.needsUpdate = this.flashBirth.needsUpdate = true;
    this.selId = -1;
    this.selRing.visible = this.selBeam.visible = false;
    this.brushNode.active = false;

    this.updateFit();
    this.tween = null;
    this.controls.target.set(0, 0, 0);
    const polar = this.camera.aspect < 1 ? 0.42 : 0.62; // radians from vertical; steeper on a tall screen
    this.camera.position.set(0, Math.cos(polar) * this.fitDistance, Math.sin(polar) * this.fitDistance);
    this.camera.lookAt(0, 0, 0);
    this.controls.update();
  }

  /** Camera distance at which the whole universe fits the viewport. */
  private updateFit(): void {
    const half = Math.tan((FOV * Math.PI) / 360);
    const aspect = this.camera.aspect || 1;
    const s = Math.max(this.size, 8);
    this.fitDistance = Math.max(CLOSE_DISTANCE * 2, (s * 0.5 * (aspect < 1 ? 1.12 : 1.3)) / (half * Math.min(1, aspect)));
    this.controls.maxDistance = this.fitDistance * 1.8;
    this.camera.far = this.fitDistance * 6 + 200;
    this.camera.updateProjectionMatrix();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.updateFit();
  }

  private applyOptions = (): void => {
    const o = cosmosApi.options;
    this.latticeMat.uniforms.uShowEnergy.value = o.showEnergy ? 1 : 0;
    this.latticeMat.uniforms.uShowSignals.value = o.showSignals ? 1 : 0;
    this.lines.visible = this.flashes.visible = o.showPulses;
    if (!cosmosApi.clickHandler) this.brushNode.active = false;
    // Recolour immediately, even while time is stopped.
    if (sim.frame && sim.frame.size === this.size) this.writeOrganisms(sim.frame, false);
  };

  // ------------------------------------------------------------------ frames

  private onFrame = (f: Frame): void => {
    if (this.disposed) return;
    if (f.reset || f.size !== this.size) this.rebuild(f.size);
    if (f.laws) {
      this.energyCap = f.laws.energyCap;
      this.maxGenome = f.laws.maxGenome;
    }
    const now = performance.now();
    const dt = now - this.frameAt;
    if (dt > 20 && dt < 400) this.frameInterval += (dt - this.frameInterval) * 0.2;
    this.frameAt = now;

    this.writeLattice(f);
    this.writeOrganisms(f, true);
    this.writeCores(f);
    if (cosmosApi.options.showPulses) this.writePulses(f, (now - this.t0) / 1000);

    const sel = f.selected;
    if (sel && sel.alive) {
      const half = this.size / 2;
      this.selTarget.set(sel.x + 0.5 - half, 0, sel.y + 0.5 - half);
      // A new selection, or a step across the edge of the torus, is not a glide.
      if (sel.id !== this.selId || this.selTarget.distanceTo(this.selPos) > 4) this.selPos.copy(this.selTarget);
      this.selId = sel.id;
      this.selRing.visible = this.selBeam.visible = true;
    } else {
      this.selId = -1;
      this.selRing.visible = this.selBeam.visible = false;
    }
  };

  private writeLattice(f: Frame): void {
    const d = this.data;
    const n = this.size * this.size;
    const cells = f.cells;
    const signal = f.signal;
    const creator = f.signalCreator;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      d[j] = cells[i];
      d[j + 1] = signal[i];
      d[j + 2] = creator[i] ? 255 : 0;
      d[j + 3] = 0;
    }
    const src = f.sources;
    for (let i = 0; i < src.length; i++) {
      if (src[i] < n) d[src[i] * 4 + 3] = 255;
    }
    this.dataTex!.needsUpdate = true;
  }

  private writeOrganisms(f: Frame, advance: boolean): void {
    const n = f.orgX.length;
    if (n > this.orgCap) {
      let cap = this.orgCap;
      while (cap < n) cap *= 2;
      this.allocOrganisms(cap);
    }
    const prev = this.aPrev.array as Float32Array;
    const cur = this.aCur.array as Float32Array;
    const col = this.aColor.array as Float32Array;
    const dims = this.aDims.array as Float32Array;
    const size = this.size;
    const mode = cosmosApi.options.colorBy;
    const lut = this.hueLut;
    const key = mode === 'lineage' ? f.orgFounder : f.orgSpecies;
    const eCap = this.energyCap > 0 ? this.energyCap : DEFAULT_ENERGY_CAP;
    // footprint grows with the logarithm of genome length: most genomes are a small fraction of the maximum
    const lenScale = 1 / Math.log2(1 + (this.maxGenome > 0 ? this.maxGenome : DEFAULT_MAX_GENOME));
    const last = this.lastPos;
    const next = this.nextPos;
    if (advance) next.clear();

    for (let i = 0; i < n; i++) {
      const x = f.orgX[i];
      const y = f.orgY[i];
      const i2 = i * 2;
      const i3 = i * 3;
      if (advance) {
        const id = f.orgId[i];
        const packed = last.get(id);
        let px = x;
        let py = y;
        if (packed !== undefined) {
          const ox = packed % size;
          const oy = (packed - ox) / size;
          // Glide only over short, unwrapped moves; anything else is shown where it is.
          if (Math.abs(ox - x) <= 2 && Math.abs(oy - y) <= 2) {
            px = ox;
            py = oy;
          }
        }
        prev[i2] = px;
        prev[i2 + 1] = py;
        cur[i2] = x;
        cur[i2 + 1] = y;
        next.set(id, y * size + x);
      }

      const e = Math.min(1, f.orgEnergy[i] / eCap);
      const eVis = Math.sqrt(e); // most organisms live far below the cap
      if (mode === 'energy') {
        // starving red → amber → white-hot
        col[i3] = 0.55 + 0.45 * eVis;
        col[i3 + 1] = 0.08 + 0.92 * Math.min(1, eVis * 1.35);
        col[i3 + 2] = 0.05 + 0.85 * Math.max(0, eVis * 2 - 1);
      } else {
        const h = (hueOf(key[i]) | 0) * 3;
        const b = 0.5 + 0.5 * eVis;
        col[i3] = lut[h] * b;
        col[i3 + 1] = lut[h + 1] * b;
        col[i3 + 2] = lut[h + 2] * b;
      }
      dims[i2] = 0.28 + 0.52 * Math.min(1, Math.log2(1 + f.orgLen[i]) * lenScale);
      dims[i2 + 1] = 0.12 + 1.5 * eVis;
    }

    if (advance) {
      this.lastPos = next;
      this.nextPos = last;
      this.aPrev.needsUpdate = this.aCur.needsUpdate = true;
    }
    this.aColor.needsUpdate = this.aDims.needsUpdate = true;
    this.orgGeo.instanceCount = n;
    this.haloGeo.instanceCount = n;
  }

  private writeCores(f: Frame): void {
    const src = f.sources;
    if (src.length > this.pylonCap) {
      let cap = this.pylonCap;
      while (cap < src.length) cap *= 2;
      this.allocPylons(cap);
    }
    const a = this.pylonPos.array as Float32Array;
    const size = this.size;
    for (let i = 0; i < src.length; i++) {
      const x = src[i] % size;
      a[i * 2] = x;
      a[i * 2 + 1] = (src[i] - x) / size;
    }
    this.pylonPos.needsUpdate = true;
    this.pylonGeo.instanceCount = src.length;
  }

  private pushLine(x1: number, z1: number, x2: number, z2: number, c: THREE.Color, g: number, t: number): void {
    const i = this.lineHead;
    this.lineHead = (i + 1) % MAX_LINES;
    const p = this.linePos.array as Float32Array;
    const col = this.lineColor.array as Float32Array;
    const b = this.lineBirth.array as Float32Array;
    const half = this.size / 2;
    const o = i * 6;
    p[o] = x1 + 0.5 - half;
    p[o + 1] = 0.12;
    p[o + 2] = z1 + 0.5 - half;
    p[o + 3] = x2 + 0.5 - half;
    p[o + 4] = 0.12;
    p[o + 5] = z2 + 0.5 - half;
    col[o] = col[o + 3] = c.r * g;
    col[o + 1] = col[o + 4] = c.g * g;
    col[o + 2] = col[o + 5] = c.b * g;
    b[i * 2] = b[i * 2 + 1] = t;
  }

  private pushFlash(x: number, y: number, kind: number, c: THREE.Color, g: number, t: number): void {
    const i = this.flashHead;
    this.flashHead = (i + 1) % MAX_FLASHES;
    (this.flashPos.array as Float32Array)[i * 2] = x;
    (this.flashPos.array as Float32Array)[i * 2 + 1] = y;
    const col = this.flashColor.array as Float32Array;
    col[i * 3] = c.r * g;
    col[i * 3 + 1] = c.g * g;
    col[i * 3 + 2] = c.b * g;
    (this.flashBirth.array as Float32Array)[i] = t;
    (this.flashKind.array as Float32Array)[i] = kind;
  }

  private writePulses(f: Frame, t: number): void {
    const p = f.pulses;
    if (p.length < 5) return;
    const size = this.size;
    const halfSize = size / 2;
    // When a frame carries very many events (time running fast), each is drawn fainter so the
    // picture shows where activity is dense instead of saturating.
    const g = Math.max(0.3, Math.min(1, Math.sqrt(120 / (p.length / 5))));
    for (let i = 0; i + 4 < p.length; i += 5) {
      const kind = p[i];
      const c = this.pulseRgb[kind];
      if (!c) continue;
      const x1 = p[i + 1];
      const y1 = p[i + 2];
      const x2 = p[i + 3];
      const y2 = p[i + 4];
      if (x1 === x2 && y1 === y2) {
        // something that happened on one node: emission spreads, death collapses
        this.pushFlash(x1, y1, kind === 3 ? 2 : 1, c, g, t);
        continue;
      }
      let dx = x2 - x1;
      let dy = y2 - y1;
      const wraps = Math.abs(dx) > halfSize || Math.abs(dy) > halfSize;
      if (wraps) {
        // The pair is adjacent across the edge of the torus: draw a stub leaving each side.
        if (dx > halfSize) dx -= size;
        else if (dx < -halfSize) dx += size;
        if (dy > halfSize) dy -= size;
        else if (dy < -halfSize) dy += size;
        this.pushLine(x1, y1, x1 + dx * 0.5, y1 + dy * 0.5, c, 1, t);
        this.pushLine(x2, y2, x2 - dx * 0.5, y2 - dy * 0.5, c, 1, t);
      } else {
        this.pushLine(x1, y1, x2, y2, c, 1, t);
      }
      this.pushFlash(x2, y2, 0, c, g, t); // where the child, the gift or the blow landed
    }
    this.linePos.needsUpdate = this.lineColor.needsUpdate = this.lineBirth.needsUpdate = true;
    this.flashPos.needsUpdate = this.flashColor.needsUpdate = this.flashBirth.needsUpdate = this.flashKind.needsUpdate = true;
  }

  // ------------------------------------------------------------------ camera

  private levelDistance(level: ZoomLevel): number {
    // Geometric steps between "the whole universe fits" and "individual organisms".
    const k = (4 - level) / 3;
    return CLOSE_DISTANCE * Math.pow(this.fitDistance / CLOSE_DISTANCE, k);
  }

  private levelOf(distance: number): ZoomLevel {
    const ratio = Math.log(distance / CLOSE_DISTANCE) / Math.log(this.fitDistance / CLOSE_DISTANCE);
    const level = 4 - Math.round(ratio * 3);
    return (level < 1 ? 1 : level > 4 ? 4 : level) as ZoomLevel;
  }

  private animateTo(target: THREE.Vector3 | null, distance: number | null): void {
    const from = this.controls.target;
    const dist = this.camera.position.distanceTo(from);
    this.tween = {
      start: performance.now(),
      fromTarget: from.clone(),
      toTarget: target ?? from.clone(),
      fromDist: dist,
      toDist: distance ?? dist,
    };
    this.lastInteraction = performance.now();
  }

  private setLevel = (level: ZoomLevel): void => {
    this.animateTo(null, this.levelDistance(level));
  };

  private focusOn = (x: number, y: number, level?: ZoomLevel): void => {
    const half = this.size / 2;
    const cx = Math.min(this.size, Math.max(0, x + 0.5)) - half;
    const cz = Math.min(this.size, Math.max(0, y + 0.5)) - half;
    this.animateTo(new THREE.Vector3(cx, 0, cz), level ? this.levelDistance(level) : null);
  };

  /** Moves the orbit target (and the camera with it) to `to`, optionally at a new distance. */
  private placeCamera(to: THREE.Vector3, distance: number | null): void {
    const target = this.controls.target;
    const offset = this.v3a.copy(this.camera.position).sub(target);
    if (distance !== null) offset.setLength(distance);
    target.copy(to);
    this.camera.position.copy(target).add(offset);
  }

  private onControlStart = (): void => {
    this.tween = null;
    this.lastInteraction = performance.now();
  };

  private onWheel = (): void => {
    this.tween = null;
    this.lastInteraction = performance.now();
  };

  // ------------------------------------------------------------------- input

  /** Node under a client position, or false when the pointer is off the lattice. Result in v2. */
  private nodeAt(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    this.v2.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.v2, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.ground, this.v3b);
    if (!hit) return false;
    const half = this.size / 2;
    const nx = Math.floor(hit.x + half);
    const ny = Math.floor(hit.z + half);
    if (nx < 0 || ny < 0 || nx >= this.size || ny >= this.size) return false;
    this.v2.set(nx, ny);
    return true;
  }

  private updateBrush(clientX: number, clientY: number): void {
    if (cosmosApi.clickHandler && this.nodeAt(clientX, clientY)) {
      this.brushNode.x = this.v2.x;
      this.brushNode.y = this.v2.y;
      this.brushNode.active = true;
    } else {
      this.brushNode.active = false;
    }
  }

  private onPointerDown = (ev: PointerEvent): void => {
    this.pointers++;
    this.lastInteraction = performance.now();
    if (this.pointers === 1 && (ev.pointerType !== 'mouse' || ev.button === 0)) {
      this.down.x = ev.clientX;
      this.down.y = ev.clientY;
      this.down.t = performance.now();
      this.down.id = ev.pointerId;
      this.down.moved = false;
    } else {
      this.down.id = -1; // a second finger or another button: this is a gesture, not a tap
    }
    this.updateBrush(ev.clientX, ev.clientY);
  };

  private onPointerMove = (ev: PointerEvent): void => {
    if (ev.pointerId === this.down.id) {
      const dx = ev.clientX - this.down.x;
      const dy = ev.clientY - this.down.y;
      const slop = ev.pointerType === 'mouse' ? 5 : 10;
      if (dx * dx + dy * dy > slop * slop) this.down.moved = true;
    }
    if (ev.pointerType === 'mouse' || this.pointers > 0) this.updateBrush(ev.clientX, ev.clientY);
  };

  private onPointerUp = (ev: PointerEvent): void => {
    this.pointers = Math.max(0, this.pointers - 1);
    this.lastInteraction = performance.now();
    const isTap = ev.pointerId === this.down.id && !this.down.moved && performance.now() - this.down.t < 600;
    this.down.id = -1;
    if (!isTap || !this.nodeAt(ev.clientX, ev.clientY)) return;
    const x = this.v2.x;
    const y = this.v2.y;
    if (cosmosApi.clickHandler) cosmosApi.clickHandler(x, y);
    else sim.pick(x, y);
  };

  private onPointerCancel = (): void => {
    this.pointers = Math.max(0, this.pointers - 1);
    this.down.id = -1;
  };

  private onPointerLeave = (ev: PointerEvent): void => {
    if (ev.pointerType === 'mouse') this.brushNode.active = false;
  };

  private onContextMenu = (ev: Event): void => ev.preventDefault();

  // -------------------------------------------------------------------- loop

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const controls = this.controls;
    const half = this.size / 2;

    // organisms glide from where they were in the previous frame to where they are
    const mix = Math.min(1, (now - this.frameAt) / this.frameInterval);
    this.orgMat.uniforms.uMix.value = mix;
    this.lineMat.uniforms.uTime.value = (now - this.t0) / 1000;

    // selection marker, and the camera if it follows
    if (this.selRing.visible) {
      this.selPos.lerp(this.selTarget, 0.25);
      if (sim.state.follow && !this.tween) this.placeCamera(this.selPos, null);
    }

    if (this.tween) {
      const tw = this.tween;
      const k = Math.min(1, (now - tw.start) / TWEEN_MS);
      const e = 1 - Math.pow(1 - k, 3);
      this.v3b.lerpVectors(tw.fromTarget, tw.toTarget, e);
      this.placeCamera(this.v3b, tw.fromDist * Math.pow(tw.toDist / tw.fromDist, e));
      if (k >= 1) this.tween = null;
    }

    // slow drift when nobody is steering and the whole universe is in view
    const distBefore = this.camera.position.distanceTo(controls.target);
    controls.autoRotate =
      !this.tween && this.pointers === 0 && now - this.lastInteraction > IDLE_DRIFT_AFTER_MS && this.levelOf(distBefore) === 1 && !sim.state.follow;

    // the lattice has edges for the camera even though it wraps for its inhabitants
    const t = controls.target;
    const cx = Math.min(half, Math.max(-half, t.x));
    const cz = Math.min(half, Math.max(-half, t.z));
    if (cx !== t.x || cz !== t.z || t.y !== 0) {
      this.camera.position.x += cx - t.x;
      this.camera.position.z += cz - t.z;
      this.camera.position.y -= t.y;
      t.set(cx, 0, cz);
    }
    controls.update();

    const dist = this.camera.position.distanceTo(controls.target);
    cosmosApi.reportLevel(this.levelOf(dist));

    // a core's pylon never gets thinner than about a pixel and a half, so cores stay findable from afar
    const unitsPerPixel = (2 * dist * Math.tan((FOV * Math.PI) / 360)) / Math.max(1, this.container.clientHeight);
    this.pylonMat.uniforms.uMinWidth.value = Math.max(0.14, unitsPerPixel * 2.2);

    if (this.selRing.visible) {
      // the ring keeps a readable size on screen at any distance
      const s = Math.max(1, dist * 0.022);
      this.selRing.position.copy(this.selPos);
      this.selRing.position.y = 0.05;
      this.selRing.scale.set(s, 1, s);
      this.selBeam.position.copy(this.selPos);
      this.selBeam.scale.set(1, Math.max(4, dist * 0.12), 1);
    }

    const br = cosmosApi.brushRadius;
    if (this.brushNode.active && cosmosApi.clickHandler && br !== null) {
      const r = Math.max(0, br) + 0.5;
      this.brush.position.set(this.brushNode.x + 0.5 - half, 0.08, this.brushNode.y + 0.5 - half);
      this.brush.scale.set(r, 1, r);
      this.brush.visible = true;
    } else {
      this.brush.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  };

  // ----------------------------------------------------------------- dispose

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unsubs.forEach((u) => u());
    cosmosApi.register(null);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('wheel', this.onWheel);
    this.controls.removeEventListener('start', this.onControlStart);
    this.controls.dispose();

    this.latticeGeo?.dispose();
    this.dataTex?.dispose();
    for (const g of [this.orgGeo, this.haloGeo, this.pylonGeo, this.lineGeo, this.flashGeo]) g.dispose();
    for (const m of [this.latticeMat, this.orgMat, this.haloMat, this.pylonMat, this.lineMat, this.flashMat]) m.dispose();
    for (const o of [this.selRing, this.selBeam, this.brush]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}
