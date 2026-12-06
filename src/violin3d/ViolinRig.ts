import * as THREE from 'three';
import type { Fingering } from './fingering';
import type { Guidance } from './guidance';

/**
 * Everything the 3D tuner view does with the violin model, kept out of React:
 * materials, the glowing string, the turn arrow, peg/screw animation, lights
 * and the camera that frames the part to adjust.
 *
 * Model space is the Blender export (tools/blender/build_violin.py), in cm:
 * x → E-string side, y → towards the scroll, z → out of the top plate.
 */

export const STRING_IDS = ['G', 'D', 'A', 'E'] as const;
export type StringId = (typeof STRING_IDS)[number];

export interface RigInputs {
  guidance: Guidance | null;
  /** String to mark while nothing is heard (the pinned string), if any. */
  idleString: string | null;
  /** 0..1 loudness of the input. */
  loudness: number;
  /** Colour for the active string and the arrow. */
  color: string;
  /** Strings that have a fine tuner on this violin. */
  fineTuner: Record<string, boolean>;
  /**
   * How the player holds the violin, for the overview shot: western (chin,
   * scroll to the player's left) or carnatic (seated, scroll on the right
   * foot — mirrored).
   */
  posture?: 'western' | 'carnatic';
  /** A fingered note being played: where it is stopped (markers on the fingerboard). */
  fingering?: Fingering | null;
}

/** Drag-to-rotate offsets, shared between the touch handlers and the render loop. */
export class OrbitInput {
  yaw = 0;
  pitch = 0;
  private lastDx = 0;
  private lastDy = 0;
  private active = false;
  private releasedAt = 0;

  grab() {
    this.active = true;
    this.lastDx = 0;
    this.lastDy = 0;
  }

  drag(dx: number, dy: number) {
    this.yaw = clamp(this.yaw - (dx - this.lastDx) * 0.009, -Math.PI, Math.PI);
    this.pitch = clamp(this.pitch + (dy - this.lastDy) * 0.007, -1.1, 1.1);
    this.lastDx = dx;
    this.lastDy = dy;
  }

  release() {
    this.active = false;
    this.releasedAt = Date.now();
  }

  /** Eases back to the guided view a few seconds after the last touch. */
  relax(dt: number) {
    if (this.active || Date.now() - this.releasedAt < 3500) return;
    const k = 1 - Math.exp(-dt * 1.6);
    this.yaw -= this.yaw * k;
    this.pitch -= this.pitch * k;
  }
}

interface Shot {
  target: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  /** Radius (cm) of the region that must fit in view. */
  radius: number;
}

interface StringParts {
  material: THREE.MeshStandardMaterial;
  glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  nut: THREE.Vector3;
  bridge: THREE.Vector3;
  length: number;
  phase: number;
  /** Where the glow starts, as a fraction of the way from the nut: 0 open, the finger when stopped. */
  from: number;
}

/** A string to light up, from `from` (fraction of the way from the nut) to the bridge. */
interface LitString {
  id: string;
  from: number;
  level: number;
}

/** Finger marker on one string: a ring where the swara is, a dot where it is being played. */
interface Marker {
  dot: THREE.Sprite;
  ring: THREE.Sprite;
  k: number;
  kTarget: number;
  level: number;
}

interface Turnable {
  node: THREE.Object3D;
  base: THREE.Quaternion;
  angle: number;
}

const TEXTURED: Record<string, true> = {
  Naada_Top_Baked: true,
  Naada_Back_Baked: true,
  Naada_Ribs_Baked: true,
  Naada_Neck_Baked: true,
  Naada_Bridge_Baked: true,
};

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Looking down the fingerboard from the player's side: nut at the top, G string on the left. */
const FINGER_DIR = new THREE.Vector3(0, -0.5, 0.87).normalize();
/** Seconds the fingerboard view stays after the last fingered note. */
const PRACTICE_HOLD_S = 5;
/** Seconds a finger marker lingers after the note stops. */
const MARKER_HOLD_S = 1.2;
const RING_COLOR = 0xf5ede0;
/** Marker sizes in cm, for the first-position view. */
const DOT_SIZE = 0.74;
const RING_SIZE = 0.92;

/** Fraction of the way from the nut to the bridge of a stop `k` semitones up (a shorter string sounds higher). */
function stopFraction(k: number): number {
  return 1 - Math.pow(2, -Math.max(0, k) / 12);
}

export class ViolinRig {
  readonly root = new THREE.Group();

  private inputs: RigInputs = { guidance: null, idleString: null, loudness: 0, color: '#E3A653', fineTuner: {} };
  private strings = {} as Record<StringId, StringParts>;
  private pegs = {} as Record<StringId, Turnable & { head: THREE.Vector3; axis: THREE.Vector3; side: number }>;
  private screws = {} as Record<StringId, Turnable & { top: THREE.Vector3; axis: THREE.Vector3; parts: THREE.Object3D[] }>;
  private pegboxCentre = new THREE.Vector3();
  private markers = {} as Record<StringId, Marker>;
  private lastFingering: Fingering | null = null;
  private lastFingerAt = -Infinity;
  /** A note above first position was played: frame the whole fingerboard. */
  private fingerWide = false;
  private fingerShots = {
    finger: { target: new THREE.Vector3(), radius: 1 },
    neck: { target: new THREE.Vector3(), radius: 1 },
  };

  private arrowMount = new THREE.Group();
  private arrowSpin = new THREE.Group();
  private arrowShape: THREE.Group;
  private arrowMaterial: THREE.MeshBasicMaterial;
  private arrowOpacity = 0;

  private backdrop: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private hemi = new THREE.HemisphereLight(0xffeedd, 0x160d07, 0.8);
  private key = new THREE.DirectionalLight(0xfff0dc, 2.0);
  private fill = new THREE.DirectionalLight(0xc6d6ff, 0.7);
  private rim = new THREE.DirectionalLight(0xffcf9c, 2.0);

  /** Committed camera shot ('overview', 'peg:A', 'fine:E' …) and the one waiting to take over. */
  private shotKey = 'overview';
  private pendingKey = 'overview';
  private pendingSince = 0;

  private tint = new THREE.Color();
  private shot: Shot = { target: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(), radius: 1 };
  private cam = { target: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(), radius: 1, ready: false };
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private tmp3 = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private lastSeen = -Infinity;
  private lastGuidance: Guidance | null = null;

  constructor(model: THREE.Object3D, textures: Record<string, THREE.Texture>, maxAnisotropy: number) {
    this.root.add(model);
    model.updateMatrixWorld(true);
    this.prepareMaterials(model, textures, maxAnisotropy);

    const find = (name: string) => {
      const node = model.getObjectByName(name);
      if (!node) throw new Error(`Violin model is missing ${name}`);
      return node;
    };
    const worldOf = (name: string) => find(name).getWorldPosition(new THREE.Vector3());

    const glowGeometry = spindleGeometry();
    const dotMap = alphaTexture(48, (r) => Math.max(1 - smooth(0.4, 0.47, r), 0.4 * (1 - smooth(0.44, 1, r))));
    const ringMap = alphaTexture(48, (r) => Math.max(1 - smooth(0.07, 0.12, Math.abs(r - 0.8)), 0.14 * (1 - smooth(0.62, 0.72, r))));
    STRING_IDS.forEach((id, i) => {
      // String meshes keep their own material so one can glow alone.
      const mesh = find(`String_${id}`) as THREE.Mesh;
      const material = (mesh.material as THREE.MeshStandardMaterial).clone();
      mesh.material = material;

      const bridge = worldOf(`Anchor_Bridge_${id}`);
      const nut = worldOf(`Anchor_Nut_${id}`);
      const glowMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.position.copy(bridge).add(nut).multiplyScalar(0.5);
      glow.quaternion.setFromUnitVectors(Y, this.tmp.copy(nut).sub(bridge).normalize());
      glow.visible = false;
      glow.renderOrder = 5;
      this.root.add(glow);
      this.strings[id] = { material, glow, nut, bridge, length: nut.distanceTo(bridge), phase: i * 1.7, from: 0 };

      // Finger marker, drawn over the strings so it is never hidden.
      const dot = new THREE.Sprite(markerMaterial(dotMap));
      const ring = new THREE.Sprite(markerMaterial(ringMap));
      ring.material.color.set(RING_COLOR);
      ring.renderOrder = 8;
      dot.renderOrder = 9;
      dot.visible = ring.visible = false;
      this.root.add(ring, dot);
      this.markers[id] = { dot, ring, k: 0, kTarget: 0, level: 0 };

      const peg = find(`Peg_${id}`);
      const head = worldOf(`Anchor_PegHead_${id}`);
      const axis = X.clone().applyQuaternion(peg.getWorldQuaternion(new THREE.Quaternion()));
      const side = Math.sign(this.tmp.copy(head).sub(peg.getWorldPosition(this.tmp2)).dot(axis)) || 1;
      this.pegs[id] = { node: peg, base: peg.quaternion.clone(), angle: 0, head, axis, side };
      this.pegboxCentre.add(peg.getWorldPosition(this.tmp));

      const screw = find(`FineScrew_${id}`);
      const screwAxis = Z.clone().applyQuaternion(screw.getWorldQuaternion(new THREE.Quaternion()));
      const top = screw.getWorldPosition(new THREE.Vector3()).addScaledVector(screwAxis, 0.9);
      this.screws[id] = {
        node: screw,
        base: screw.quaternion.clone(),
        angle: 0,
        top,
        axis: screwAxis,
        parts: [screw, find(`FineTuner_${id}`)],
      };
    });
    this.pegboxCentre.multiplyScalar(1 / STRING_IDS.length);

    // Camera framings for fingered notes: first position, and most of the fingerboard.
    const length = STRING_IDS.reduce((sum, id) => sum + this.strings[id].length, 0) / STRING_IDS.length;
    for (const id of STRING_IDS) {
      const s = this.strings[id];
      this.fingerShots.finger.target.add(this.tmp.copy(s.nut).lerp(s.bridge, 0.16));
      this.fingerShots.neck.target.add(this.tmp.copy(s.nut).lerp(s.bridge, 0.34));
    }
    this.fingerShots.finger.target.multiplyScalar(1 / STRING_IDS.length);
    this.fingerShots.neck.target.multiplyScalar(1 / STRING_IDS.length);
    this.fingerShots.finger.radius = length * 0.21;
    this.fingerShots.neck.radius = length * 0.37;

    // Turn arrow: a 3/4 ring with a head, drawn over the model.
    this.arrowMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.arrowShape = arrowGroup(this.arrowMaterial);
    this.arrowSpin.add(this.arrowShape);
    this.arrowMount.add(this.arrowSpin);
    this.arrowMount.visible = false;
    this.root.add(this.arrowMount);

    // Warm glow behind the instrument for depth.
    const glowTexture = radialTexture(64);
    const backdropMaterial = new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: 0x8a4c1c,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      toneMapped: false,
    });
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMaterial);
    this.backdrop.renderOrder = -1;
    this.root.add(this.backdrop);

    for (const light of [this.key, this.fill, this.rim]) {
      this.root.add(light, light.target);
    }
    this.root.add(this.hemi);
  }

  setInputs(inputs: RigInputs) {
    this.inputs = inputs;
    for (const id of STRING_IDS) {
      const visible = inputs.fineTuner[id] !== false;
      for (const part of this.screws[id].parts) part.visible = visible;
    }
  }

  update(camera: THREE.PerspectiveCamera, dt: number, time: number, orbit: OrbitInput) {
    dt = Math.min(dt, 0.1);
    const { guidance, idleString, loudness, color, fingering = null } = this.inputs;
    this.tint.set(color);

    // Keep the last advice on screen briefly after the sound stops.
    if (guidance) {
      this.lastGuidance = guidance;
      this.lastSeen = time;
    }
    if (fingering) {
      this.lastFingering = fingering;
      this.lastFingerAt = time;
      if (fingering.stops.some((s) => s.finger === null)) this.fingerWide = true;
    }
    const practising = time - this.lastFingerAt < PRACTICE_HOLD_S;
    if (!practising) this.fingerWide = false;

    // Advice on an open string takes over from the finger markers.
    const fingered = guidance ? null : (fingering ?? (time - this.lastFingerAt < MARKER_HOLD_S ? this.lastFingering : null));
    const recent = guidance ?? (fingered ? null : time - this.lastSeen < 1.5 ? this.lastGuidance : null);
    const sounding = guidance ? guidance.live : !!fingering?.live;
    const level = sounding ? loudness : 0;

    // A stopped string sounds from the finger to the bridge: light that part.
    const stop = fingered?.stops[0];
    const openId = recent?.stringId ?? (fingered ? null : idleString);
    const lit: LitString | null = stop
      ? { id: stop.stringId, from: stopFraction(stop.k), level: fingering?.live ? 0.3 + 0.45 * loudness : 0.12 }
      : openId
        ? { id: openId, from: 0, level: recent ? 0.45 + 0.5 * level : 0.22 }
        : null;

    this.updateStrings(lit, level, time);
    this.updateMarkers(fingered, dt);
    this.updateTurning(recent, dt);
    this.updateCamera(camera, this.settleShot(recent, practising, time), dt, orbit);
    this.updateLights(camera);
  }

  /**
   * Close in on the peg or fine tuner being adjusted, and step back to the
   * whole violin once the string is in tune. A new shot must be wanted for a
   * moment before the camera moves, so it never jitters near a threshold.
   */
  private settleShot(g: Guidance | null, practising: boolean, time: number): string {
    let wanted = g && g.action !== 'hold' ? `${g.tool}:${g.stringId}` : 'overview';
    // While notes are being played, stay on the fingerboard: open strings in
    // the phrase show there too. Only a string that keeps needing tuning
    // takes the camera away.
    const finger = this.fingerWide ? 'neck' : 'finger';
    if (practising && wanted === 'overview') wanted = finger;
    const delay = practising && wanted !== finger ? 1.5 : 0.5;
    if (wanted === this.shotKey) {
      this.pendingKey = wanted;
    } else if (wanted !== this.pendingKey) {
      this.pendingKey = wanted;
      this.pendingSince = time;
    } else if (time - this.pendingSince > delay) {
      this.shotKey = wanted;
    }
    return this.shotKey;
  }

  // ── Materials ────────────────────────────────────────────────────────────

  private prepareMaterials(model: THREE.Object3D, textures: Record<string, THREE.Texture>, maxAnisotropy: number) {
    for (const tex of Object.values(textures)) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false; // glTF UV convention
      tex.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
      tex.needsUpdate = true;
    }
    const swapped = new Map<THREE.Material, THREE.Material>();
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      let next = swapped.get(mat);
      if (!next) {
        next = mat;
        if (TEXTURED[mat.name] && textures[mat.name]) {
          mat.map = textures[mat.name];
          mat.color.set(0xffffff);
          mat.needsUpdate = true;
        }
        // The exporter tags every material with clearcoat; only varnish needs it.
        const physical = mat as THREE.MeshPhysicalMaterial;
        if (physical.isMeshPhysicalMaterial && physical.clearcoat === 0) {
          next = new THREE.MeshStandardMaterial({
            name: mat.name,
            color: mat.color,
            map: mat.map,
            roughness: mat.roughness,
            metalness: mat.metalness,
          });
        }
        swapped.set(mat, next);
      }
      mesh.material = next;
    });
  }

  // ── Strings ──────────────────────────────────────────────────────────────

  private updateStrings(lit: LitString | null, loudness: number, time: number) {
    for (const id of STRING_IDS) {
      const s = this.strings[id];
      const m = s.glow.material;
      const active = lit !== null && lit.id === id;
      m.opacity += ((lit && active ? lit.level : 0) - m.opacity) * 0.18;
      s.glow.visible = m.opacity > 0.01;
      if (lit && active) {
        m.color.copy(this.tint);
        s.material.emissive.copy(this.tint);
        s.from = m.opacity < 0.03 ? lit.from : s.from + (lit.from - s.from) * 0.35;
      }
      // The string itself lights up only when it sounds open; a stopped one
      // sounds from the finger down, which the glow alone shows.
      s.material.emissiveIntensity = s.from > 0.005 ? 0 : (m.opacity / 0.95) * 1.4;
      if (s.glow.visible) {
        // A bowed string blurs into a spindle, widest halfway between the
        // finger (or nut) and the bridge; shimmer while it sounds.
        const shimmer = 1 + 0.22 * loudness * Math.sin(time * 2 * Math.PI * 13 + s.phase);
        const w = (0.05 + 0.2 * loudness) * shimmer;
        const span = 1 - s.from;
        s.glow.position.copy(s.nut).lerp(s.bridge, s.from + span / 2);
        s.glow.scale.set(w, s.length * span, w);
      }
    }
  }

  // ── Finger markers ───────────────────────────────────────────────────────

  private updateMarkers(f: Fingering | null, dt: number) {
    const follow = 1 - Math.exp(-dt * 30);
    const fade = 1 - Math.exp(-dt * 10);
    // Same size on screen however far the camera has pulled back.
    const grow = clamp(this.cam.radius / this.fingerShots.finger.radius, 1, 2);
    for (const id of STRING_IDS) {
      const mk = this.markers[id];
      const i = f ? f.stops.findIndex((s) => s.stringId === id) : -1;
      const stop = f && i >= 0 ? f.stops[i] : null;
      if (stop) {
        if (mk.level < 0.02) {
          mk.k = stop.k;
          mk.kTarget = stop.kTarget;
        } else {
          // The dot follows the pitch closely, so a gamaka moves it.
          mk.k += (stop.k - mk.k) * follow;
          mk.kTarget += (stop.kTarget - mk.kTarget) * follow;
        }
        mk.dot.material.color.copy(this.tint);
      }
      // The easiest place to play the note is bright, another one dimmer.
      const want = f && stop ? (i === 0 ? 1 : 0.5) * (f.live ? 1 : 0.5) : 0;
      mk.level += (want - mk.level) * fade;
      const show = mk.level > 0.01;
      mk.dot.visible = mk.ring.visible = show;
      if (!show) continue;
      this.stopPoint(id, mk.k, mk.dot.position);
      this.stopPoint(id, mk.kTarget, mk.ring.position);
      mk.dot.material.opacity = mk.level;
      mk.ring.material.opacity = 0.85 * mk.level;
      mk.dot.scale.setScalar(DOT_SIZE * grow);
      mk.ring.scale.setScalar(RING_SIZE * grow);
    }
  }

  /** The point on a string where a finger `k` semitones up presses it. */
  private stopPoint(id: StringId, k: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.strings[id];
    return out.copy(s.nut).lerp(s.bridge, stopFraction(k));
  }

  // ── Pegs, fine tuners and the arrow ──────────────────────────────────────

  private updateTurning(g: Guidance | null, dt: number) {
    const turning = g && g.action !== 'hold' ? g : null;
    const sign = turning?.action === 'tighten' ? -1 : 1; // tightening = clockwise seen from the head/top

    for (const id of STRING_IDS) {
      const peg = this.pegs[id];
      if (turning && turning.tool === 'peg' && turning.stringId === id) {
        peg.angle += sign * 0.9 * dt;
      } else {
        // Settle on the nearest resting position (the head is symmetric).
        const rest = Math.round(peg.angle / Math.PI) * Math.PI;
        peg.angle += (rest - peg.angle) * Math.min(1, dt * 4);
      }
      peg.node.quaternion.copy(peg.base).multiply(this.quat.setFromAxisAngle(X, peg.angle));

      const screw = this.screws[id];
      if (turning && turning.tool === 'fine' && turning.stringId === id) screw.angle += sign * 2.4 * dt;
      screw.node.quaternion.copy(screw.base).multiply(this.quat.setFromAxisAngle(Z, screw.angle));
    }

    const show = !!turning;
    this.arrowOpacity += ((show ? 0.95 : 0) - this.arrowOpacity) * Math.min(1, dt * 6);
    this.arrowMaterial.opacity = this.arrowOpacity;
    this.arrowMount.visible = this.arrowOpacity > 0.02;
    if (!turning) return;

    this.arrowMaterial.color.copy(this.tint);
    const id = turning.stringId as StringId;
    if (turning.tool === 'peg') {
      const peg = this.pegs[id];
      this.arrowMount.position.copy(peg.head).addScaledVector(peg.axis, peg.side * 0.12);
      // Ring axis (local z) along the peg shaft.
      this.arrowMount.quaternion.setFromUnitVectors(Z, peg.axis);
      this.arrowMount.scale.setScalar(1.18);
    } else {
      const screw = this.screws[id];
      this.arrowMount.position.copy(screw.top).addScaledVector(screw.axis, 0.15);
      this.arrowMount.quaternion.setFromUnitVectors(Z, screw.axis);
      this.arrowMount.scale.setScalar(0.8);
    }
    // The ring is drawn anticlockwise about +z; flip it for clockwise turns.
    this.arrowShape.rotation.x = sign < 0 ? Math.PI : 0;
    this.arrowSpin.rotation.z += sign * 2.0 * dt;
  }

  // ── Camera ───────────────────────────────────────────────────────────────

  private chooseShot(key: string, out: Shot) {
    const [tool, id] = key.split(':') as [string, StringId];
    if (tool === 'peg') {
      const peg = this.pegs[id];
      out.target.copy(peg.head).lerp(this.pegboxCentre, 0.45);
      out.dir.set(peg.side * 0.92, -0.08, 0.55).normalize();
      out.up.copy(Y);
      out.radius = 6.2;
    } else if (tool === 'fine') {
      // From the chin end, as the player looks down at the tailpiece.
      const screw = this.screws[id];
      out.target.copy(screw.top);
      out.target.x *= 0.4; // keep all four tuners in view
      out.target.y += 1.4; // and the bridge
      out.dir.set(0.1, -0.5, 0.86).normalize();
      out.up.copy(Y);
      out.radius = 5.8;
    } else if (tool === 'finger' || tool === 'neck') {
      // The player's view down the fingerboard: nut at the top, G string on the left.
      const s = this.fingerShots[tool];
      out.target.copy(s.target);
      out.dir.copy(FINGER_DIR);
      out.up.copy(Y);
      out.radius = s.radius;
    } else {
      // A diagonal pose as the player sees it: scroll to the upper left
      // (chin-held) or upper right (Carnatic, scroll resting on the foot).
      const m = this.inputs.posture === 'carnatic' ? -1 : 1;
      out.target.set(0, 10.8, 1.2);
      out.dir.set(-0.32 * m, -0.46, 1).normalize();
      out.up.set(0.42 * m, 1, 0).normalize();
      out.radius = 23.5;
    }
  }

  private updateCamera(camera: THREE.PerspectiveCamera, shotKey: string, dt: number, orbit: OrbitInput) {
    const shot = this.shot;
    this.chooseShot(shotKey, shot);
    const cam = this.cam;
    if (!cam.ready) {
      cam.target.copy(shot.target);
      cam.dir.copy(shot.dir);
      cam.up.copy(shot.up);
      cam.radius = shot.radius;
      cam.ready = true;
    } else {
      const k = 1 - Math.exp(-dt * 2.6);
      cam.target.lerp(shot.target, k);
      cam.dir.lerp(shot.dir, k).normalize();
      cam.up.lerp(shot.up, k).normalize();
      cam.radius = Math.exp(Math.log(cam.radius) + (Math.log(shot.radius) - Math.log(cam.radius)) * k);
    }

    orbit.relax(dt);
    const dir = this.tmp.copy(cam.dir).applyAxisAngle(cam.up, orbit.yaw);
    const pitchAxis = this.tmp2.copy(dir).cross(cam.up).normalize();
    const pitched = this.tmp3.copy(dir).applyAxisAngle(pitchAxis, orbit.pitch);
    if (Math.abs(pitched.dot(cam.up)) < 0.96) dir.copy(pitched);

    const halfV = THREE.MathUtils.degToRad(camera.fov) / 2;
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    const distance = cam.radius / Math.sin(Math.min(halfV, halfH));
    camera.position.copy(cam.target).addScaledVector(dir, distance);
    camera.up.copy(cam.up);
    camera.lookAt(cam.target);
    camera.near = Math.max(0.5, distance - 60);
    camera.far = distance + 120;
    camera.updateProjectionMatrix();

    // Backdrop glow sits behind the subject, facing the camera.
    this.backdrop.position.copy(cam.target).addScaledVector(dir, -Math.min(40, cam.radius * 1.6));
    this.backdrop.quaternion.copy(camera.quaternion);
    this.backdrop.scale.setScalar(cam.radius * 2.3);
  }

  private updateLights(camera: THREE.PerspectiveCamera) {
    // Lights follow the camera so every close-up is lit like a studio shot.
    const target = this.cam.target;
    const right = this.tmp.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = this.tmp2.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const back = this.tmp3.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const place = (light: THREE.DirectionalLight, r: number, u: number, b: number) => {
      light.position.copy(target).addScaledVector(right, r * 50).addScaledVector(up, u * 50).addScaledVector(back, b * 50);
      light.target.position.copy(target);
    };
    place(this.key, 0.75, 0.9, 0.85);
    place(this.fill, -1, 0.15, 0.55);
    place(this.rim, 0.25, 0.7, -1);
    this.hemi.position.copy(up);
  }
}

// ── Geometry helpers ───────────────────────────────────────────────────────

/** Unit-length open tube along +y whose radius swells in the middle. */
function spindleGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, 28, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) + 0.5;
    const r = 0.15 + 0.85 * Math.sin(Math.PI * t);
    pos.setX(i, pos.getX(i) * r);
    pos.setZ(i, pos.getZ(i) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** A 3/4 ring about +z, running anticlockwise, with an arrow head at its end. */
function arrowGroup(material: THREE.Material): THREE.Group {
  const arc = 1.5 * Math.PI;
  const ring = new THREE.TorusGeometry(1, 0.075, 8, 48, arc);
  const head = new THREE.ConeGeometry(0.2, 0.46, 18);
  const group = new THREE.Group();
  const ringMesh = new THREE.Mesh(ring, material);
  const headMesh = new THREE.Mesh(head, material);
  const tangent = new THREE.Vector3(-Math.sin(arc), Math.cos(arc), 0);
  headMesh.position.set(Math.cos(arc), Math.sin(arc), 0).addScaledVector(tangent, 0.16);
  headMesh.quaternion.setFromUnitVectors(Y, tangent);
  ringMesh.renderOrder = headMesh.renderOrder = 10;
  group.add(ringMesh, headMesh);
  return group;
}

/** White disc fading to transparent at the edge. */
function radialTexture(size: number): THREE.DataTexture {
  return alphaTexture(size, (r) => Math.pow(Math.max(0, 1 - r), 2.2));
}

/** White square texture whose alpha is `alpha(r)`, r = distance from the centre (1 at the edge). */
function alphaTexture(size: number, alpha: (r: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const dy = ((y + 0.5) / size) * 2 - 1;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(clamp(alpha(Math.hypot(dx, dy)), 0, 1) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function markerMaterial(map: THREE.Texture): THREE.SpriteMaterial {
  return new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
