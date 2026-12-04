import React, {useMemo} from 'react';
import * as THREE from 'three';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import {AbsoluteFill, interpolate, random, spring, useCurrentFrame} from 'remotion';
import {DISPLAY} from '../fonts';

/* A style test for "coded 3D": the whole world is a pure function of world-time `w` (seconds),
   so the edit can stop time, orbit the frozen scene, rewind it and let it run again. */

export const TEST_FPS = 30;
export const TEST_FRAMES = 270;
const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};
const INK = '#14121c';

// frame -> world time. Run, freeze, rewind, run again.
const STOP_A = 66, STOP_B = 156, REW_B = 186;
const worldTime = (f: number) => {
  if (f < STOP_A) return f / TEST_FPS;
  if (f < STOP_B) return STOP_A / TEST_FPS + (f - STOP_A) * 0.0006; // almost frozen: a tiny drift keeps it alive
  const frozen = STOP_A / TEST_FPS + (STOP_B - STOP_A) * 0.0006;
  if (f < REW_B) return interpolate(f, [STOP_B, REW_B], [frozen, 1.2]);
  return 1.2 + ((f - REW_B) / TEST_FPS) * 1.15;
};
const phase = (f: number) => (f < STOP_A ? 'run' : f < STOP_B ? 'stop' : f < REW_B ? 'rewind' : 'run');

const IMPACT = 2.55; // world-time the meteor lands
const runnerX = (w: number) => -5 + 3.2 * w;
const LAND_X = runnerX(IMPACT) - 1.5;

/** Black back-face shell: the classic cartoon outline. */
const Outlined: React.FC<{geo: THREE.BufferGeometry; color: string; position?: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] | number; thick?: number}> = ({geo, color, position, rotation, scale, thick = 1.07}) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh geometry={geo} castShadow>
      <meshToonMaterial color={color} />
    </mesh>
    <mesh geometry={geo} scale={thick}>
      <meshBasicMaterial color={INK} side={THREE.BackSide} />
    </mesh>
  </group>
);

const Runner: React.FC<{w: number}> = ({w}) => {
  const g = useMemo(() => ({
    head: new THREE.SphereGeometry(0.42, 32, 24),
    body: new THREE.CapsuleGeometry(0.2, 0.5, 8, 16),
    limb: new THREE.CapsuleGeometry(0.075, 0.42, 6, 12),
    hat: new THREE.SphereGeometry(0.44, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46),
    pom: new THREE.SphereGeometry(0.1, 16, 12),
    eye: new THREE.SphereGeometry(0.1, 16, 12),
    pupil: new THREE.SphereGeometry(0.04, 12, 8),
    shoe: new THREE.SphereGeometry(0.12, 16, 12),
  }), []);
  const blast = Math.max(0, w - IMPACT);
  const x = runnerX(w) + blast * 2.4;
  const y = blast > 0 ? Math.max(0, 5.2 * blast - 6.5 * blast * blast) : Math.abs(Math.sin(w * 11)) * 0.09;
  const swing = Math.sin(w * 11) * (blast > 0 ? 0.3 : 1.05);
  const lean = blast > 0 ? -0.5 - blast * 2.2 : -0.22;
  const fear = interpolate(w, [1.3, 2.1], [0, 1], clamp);
  return (
    <group position={[x, y, 0]} rotation={[0, -0.55, 0]}>
    <group rotation={[0, 0, lean]}>
      <Outlined geo={g.body} color="#3e7bff" position={[0, 1.0, 0]} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <group position={[0, 0.72, s * 0.13]} rotation={[0, 0, swing * s]}>
            <Outlined geo={g.limb} color="#2b2f5c" position={[0, -0.3, 0]} />
            <Outlined geo={g.shoe} color="#ff5468" position={[0.06, -0.6, 0]} scale={[1.5, 0.8, 1]} />
          </group>
          <group position={[0, 1.28, s * 0.27]} rotation={[0, 0, -swing * s * 1.1 - fear * 0.3]}>
            <Outlined geo={g.limb} color="#3e7bff" position={[0, -0.26, 0]} />
          </group>
        </group>
      ))}
      <group position={[0.05, 1.86, 0]} rotation={[0, 0, 0.18]}>
        <Outlined geo={g.head} color="#fff3df" thick={1.05} />
        <Outlined geo={g.hat} color="#ff8a1f" position={[0, 0.03, 0]} thick={1.05} />
        <Outlined geo={g.pom} color="#ff8a1f" position={[0, 0.48, 0]} thick={1.2} />
        {[-1, 1].map((s) => (
          <group key={s} position={[0.36, 0.02, s * 0.15]}>
            <mesh geometry={g.eye} scale={[0.5, 1 + fear * 0.5, 1 + fear * 0.35]}><meshBasicMaterial color="#fff" /></mesh>
            <mesh geometry={g.pupil} position={[0.045, 0, 0]} scale={1 - fear * 0.35}><meshBasicMaterial color={INK} /></mesh>
          </group>
        ))}
        <mesh geometry={g.eye} position={[0.37, -0.2, 0]} scale={[0.4, 0.3 + fear * 0.75, 0.6 + fear * 0.5]}><meshBasicMaterial color={INK} /></mesh>
      </group>
    </group>
    </group>
  );
};

const Meteor: React.FC<{w: number}> = ({w}) => {
  const geo = useMemo(() => new THREE.IcosahedronGeometry(0.75, 1), []);
  const flame = useMemo(() => new THREE.SphereGeometry(0.5, 12, 10), []);
  if (w >= IMPACT) return null;
  const k = (IMPACT - w) / IMPACT; // 1 -> 0
  const pos: [number, number, number] = [LAND_X - k * 9, 0.5 + k * 15, -0.2 - k * 3];
  return (
    <group position={pos}>
      <Outlined geo={geo} color="#5a4a52" rotation={[w * 4, w * 3, 0]} />
      {Array.from({length: 9}).map((_, i) => {
        const t = (i + 1) / 9;
        const wob = Math.sin(w * 30 + i * 2) * 0.12;
        return (
          <mesh key={i} geometry={flame} position={[-t * 2.2 + wob, t * 3.6, -t * 0.7]} scale={1.25 - t * 0.9}>
            <meshBasicMaterial color={i % 2 ? '#ffd23f' : '#ff7a1a'} transparent opacity={1 - t * 0.35} />
          </mesh>
        );
      })}
      <pointLight color="#ff8a1f" intensity={5} distance={10} />
    </group>
  );
};

const Blast: React.FC<{w: number}> = ({w}) => {
  const rock = useMemo(() => new THREE.IcosahedronGeometry(0.16, 0), []);
  const puff = useMemo(() => new THREE.SphereGeometry(0.5, 14, 10), []);
  const t = w - IMPACT;
  if (t < 0) return null;
  return (
    <group position={[LAND_X, 0, -0.2]}>
      {Array.from({length: 46}).map((_, i) => {
        const a = random(`a${i}`) * Math.PI * 2;
        const sp = 2 + random(`s${i}`) * 5;
        const up = 4 + random(`u${i}`) * 6;
        const y = Math.max(0.08, up * t - 6.5 * t * t);
        return <Outlined key={i} geo={rock} color={i % 3 ? '#6b4630' : '#5a4a52'} position={[Math.cos(a) * sp * t, y, Math.sin(a) * sp * t]} rotation={[t * 9 + i, t * 7, i]} scale={0.7 + random(`z${i}`) * 1.4} thick={1.15} />;
      })}
      {Array.from({length: 14}).map((_, i) => {
        const a = (i / 14) * Math.PI * 2;
        const r = 0.4 + t * 3.2;
        return (
          <mesh key={i} geometry={puff} position={[Math.cos(a) * r, 0.5 + t * 1.6 + (i % 3) * 0.3, Math.sin(a) * r]} scale={0.9 + t * 1.6}>
            <meshToonMaterial color={i % 2 ? '#ffb347' : '#fff3df'} transparent opacity={Math.max(0, 1 - t * 0.9)} />
          </mesh>
        );
      })}
      <pointLight color="#ffd23f" intensity={Math.max(0, 120 * (1 - t * 2.5))} distance={18} position={[0, 1.5, 0]} />
    </group>
  );
};

const Town: React.FC<{w: number}> = ({w}) => {
  const g = useMemo(() => ({
    box: new THREE.BoxGeometry(1, 1, 1),
    roof: new THREE.ConeGeometry(0.85, 0.7, 4),
    trunk: new THREE.CylinderGeometry(0.1, 0.14, 0.9, 8),
    leaf: new THREE.IcosahedronGeometry(0.6, 1),
    cloud: new THREE.SphereGeometry(1, 14, 10),
  }), []);
  const houses = ['#ffd6a5', '#bde0fe', '#ffadad', '#caffbf', '#fdffb6', '#d7c0ff'];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[120, 60]} /><meshToonMaterial color="#8fd16a" /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0.2]} receiveShadow><planeGeometry args={[120, 3.2]} /><meshToonMaterial color="#4b4a5e" /></mesh>
      {Array.from({length: 30}).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-29 + i * 2, 0.02, 0.2]}><planeGeometry args={[0.9, 0.12]} /><meshBasicMaterial color="#fff3c4" /></mesh>
      ))}
      {Array.from({length: 14}).map((_, i) => {
        const x = -24 + i * 3.6 + random(`hx${i}`) * 0.8;
        const h = 1.6 + random(`hh${i}`) * 1.3;
        return (
          <group key={i} position={[x, 0, -4.2 - random(`hz${i}`) * 1.5]}>
            <Outlined geo={g.box} color={houses[i % houses.length]} position={[0, h / 2, 0]} scale={[2.2, h, 2]} thick={1.03} />
            <Outlined geo={g.roof} color="#e2334d" position={[0, h + 0.55, 0]} rotation={[0, Math.PI / 4, 0]} scale={[2, 1.6, 1.85]} thick={1.04} />
            <mesh position={[0.3, 0.55, 1.01]}><planeGeometry args={[0.5, 1.1]} /><meshBasicMaterial color="#7b4a2a" /></mesh>
            <mesh position={[-0.55, h * 0.62, 1.01]}><planeGeometry args={[0.5, 0.5]} /><meshBasicMaterial color="#9be7ff" /></mesh>
          </group>
        );
      })}
      {Array.from({length: 16}).map((_, i) => {
        const x = -25 + i * 3.3 + random(`tx${i}`) * 1.2;
        const front = false;
        return (
          <group key={i} position={[x, 0, front ? 3 + random(`tz${i}`) : -2.3]} rotation={[0, 0, Math.sin(w * 1.5 + i) * 0.03]}>
            <Outlined geo={g.trunk} color="#7b4a2a" position={[0, 0.45, 0]} />
            <Outlined geo={g.leaf} color={i % 2 ? '#3fa34d' : '#57c26a'} position={[0, 1.25, 0]} scale={1 + random(`ts${i}`) * 0.5} thick={1.05} />
          </group>
        );
      })}
      {Array.from({length: 7}).map((_, i) => (
        <group key={i} position={[-20 + i * 7 + w * 0.5, 8.5 + (i % 3), -14]}>
          {[0, 1, 2].map((k) => <mesh key={k} geometry={g.cloud} position={[k * 1.1 - 1.1, k === 1 ? 0.4 : 0, 0]} scale={k === 1 ? 1.3 : 1}><meshBasicMaterial color="#fff" /></mesh>)}
        </group>
      ))}
    </group>
  );
};

const Camera: React.FC<{f: number; w: number}> = ({f, w}) => {
  const {camera} = useThree();
  const blast = Math.max(0, w - IMPACT);
  const cx = runnerX(w) + blast * 2.0;
  const cy = blast > 0 ? Math.max(0, 5.2 * blast - 6.5 * blast * blast) * 0.8 : 0;
  let pos: [number, number, number];
  let look: [number, number, number] = [cx, 1.25, 0];
  let fov = 38;
  const p = phase(f);
  if (f < STOP_A) {
    pos = [cx + 0.6, 1.5, 8.2];
  } else if (p === 'stop') {
    // time is frozen: the camera is free to fly around the moment
    const k = interpolate(f, [STOP_A, STOP_B], [0, 1], {...clamp, easing: (x) => x * x * (3 - 2 * x)});
    const ang = Math.PI / 2 - k * 1.3;
    const r = 8.2 - k * 2.4;
    pos = [cx + 0.6 * (1 - k) + Math.cos(ang) * r, 1.5 + k * 1.3, Math.sin(ang) * r];
    look = [cx - 0.9 * k, 1.5 + k * 0.9, 0];
    fov = 38 + k * 10;
  } else if (p === 'rewind') {
    const k = interpolate(f, [STOP_B, REW_B], [0, 1], clamp);
    const ang = Math.PI / 2 - 1.3 + k * 1.3;
    const r = 5.8 + k * 2.4;
    pos = [cx + 0.6 * k + Math.cos(ang) * r, 1.5 + (1 - k) * 1.3, Math.sin(ang) * r];
    look = [cx, 1.4, 0];
  } else {
    const k = interpolate(f, [REW_B, TEST_FRAMES], [0, 1], clamp);
    pos = [cx + 0.6 + k * 2, 1.5 - k * 0.7, 8.2 - k * 1.2];
    look = [cx + k * 0.6, 1.25 + cy, 0];
    fov = 38 + k * 6;
  }
  const shake = w > IMPACT ? Math.max(0, 0.28 - (w - IMPACT) * 0.5) : 0;
  camera.position.set(pos[0] + Math.sin(f * 2.3) * shake, pos[1] + Math.cos(f * 3.1) * shake, pos[2]);
  (camera as THREE.PerspectiveCamera).fov = fov;
  camera.lookAt(...look);
  camera.updateProjectionMatrix();
  return null;
};

const CAPTIONS: [number, number, string][] = [
  [8, 60, 'JUST A NORMAL DAY'],
  [STOP_A, 100, 'FREEZE!'],
  [102, STOP_B, "IT'S ALL CODE"],
  [STOP_B, REW_B, 'SO WE CAN REWIND'],
  [REW_B + 6, 232, 'OR LET IT HAPPEN'],
  [236, TEST_FRAMES, 'OOPS'],
];

export const StyleTest: React.FC = () => {
  const f = useCurrentFrame();
  const w = worldTime(f);
  const p = phase(f);
  const cap = CAPTIONS.find(([a, b]) => f >= a && f < b);
  const capS = cap ? spring({frame: f - cap[0], fps: TEST_FPS, config: {damping: 12, stiffness: 240, mass: 0.5}}) : 0;
  const label = p === 'run' ? 'RUNNING' : p === 'stop' ? 'STOPPED' : 'REWIND';
  const flash = f >= STOP_A && f < STOP_A + 6 ? 1 - (f - STOP_A) / 6 : 0;
  return (
    <AbsoluteFill style={{background: '#8fd3ff'}}>
      <AbsoluteFill style={{filter: p === 'stop' ? 'saturate(0.75) contrast(1.05)' : p === 'rewind' ? 'saturate(0.8) hue-rotate(-12deg)' : 'none'}}>
        <ThreeCanvas width={1080} height={1920} shadows camera={{fov: 38, near: 0.1, far: 200}} style={{background: 'linear-gradient(#57b8ff, #c9ecff 62%, #eaf7ff)'}}>
          <Camera f={f} w={w} />
          <ambientLight intensity={1.15} />
          <hemisphereLight args={['#cfeaff', '#7ab85a', 0.9]} />
          <directionalLight position={[6, 12, 8]} intensity={2.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={16} shadow-camera-bottom={-16} />
          <Town w={w} />
          <Runner w={w} />
          <Meteor w={w} />
          <Blast w={w} />
        </ThreeCanvas>
      </AbsoluteFill>
      <AbsoluteFill style={{background: '#fff', opacity: flash * 0.8}} />
      {p === 'rewind' && <AbsoluteFill style={{background: `repeating-linear-gradient(0deg, rgba(255,255,255,0.07) 0 6px, transparent 6px 18px)`, transform: `translateY(${(f * 13) % 18}px)`}} />}
      <div style={{position: 'absolute', top: 170, left: 0, right: 0, display: 'flex', justifyContent: 'center'}}>
        <div style={{fontFamily: 'Inter, Arial, sans-serif', fontWeight: 800, fontSize: 44, color: '#fff', background: p === 'run' ? 'rgba(20,18,28,0.82)' : p === 'stop' ? '#e2334d' : '#3e7bff', borderRadius: 40, padding: '16px 40px', letterSpacing: 2}}>
          {p === 'run' ? '▶' : p === 'stop' ? '■' : '◀◀'} {label} {w.toFixed(2)}s
        </div>
      </div>
      {cap && (
        <div style={{position: 'absolute', top: 1330, left: 40, right: 40, textAlign: 'center'}}>
          <span style={{display: 'inline-block', fontFamily: DISPLAY, fontSize: 124, letterSpacing: 2, color: cap[2] === 'FREEZE!' ? '#ffd23f' : '#fff', WebkitTextStroke: `16px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 10px 0 ${INK}`, transform: `scale(${0.7 + 0.3 * capS}) rotate(-2deg)`}}>{cap[2]}</span>
        </div>
      )}
    </AbsoluteFill>
  );
};
