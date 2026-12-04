import React from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';

/* Shared 3D kit for the "Stuck In My Phone" series: toon meshes with ink outlines, Milo, Buffer and a camera helper. */

export const INK = '#14121c';
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** Rounded slab (app icon, door, pop-up window), centred on the origin. */
export const rbox = (w: number, h: number, d: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, {depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 8});
  g.translate(0, 0, -d / 2);
  return g;
};

export const G = {
  head: new THREE.SphereGeometry(0.42, 32, 24),
  body: new THREE.CapsuleGeometry(0.2, 0.5, 8, 16),
  limb: new THREE.CapsuleGeometry(0.075, 0.42, 6, 12),
  hair: new THREE.SphereGeometry(0.44, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
  ball: new THREE.SphereGeometry(0.1, 16, 12),
  pupil: new THREE.SphereGeometry(0.04, 12, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 24, 16),
  phone: rbox(0.3, 0.56, 0.04, 0.05),
};

/** Toon mesh plus a black back-face shell: the classic cartoon outline. */
export const Outlined: React.FC<{geo: THREE.BufferGeometry; color: string; position?: V3; rotation?: V3; scale?: V3 | number; thick?: number}> = ({geo, color, position, rotation, scale, thick = 1.07}) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh geometry={geo}>
      <meshToonMaterial color={color} />
    </mesh>
    <mesh geometry={geo} scale={thick}>
      <meshBasicMaterial color={INK} side={THREE.BackSide} />
    </mesh>
  </group>
);

export const Flat: React.FC<{geo: THREE.BufferGeometry; color: string; position?: V3; rotation?: V3; scale?: V3 | number; opacity?: number}> = ({geo, color, position, rotation, scale, opacity}) => (
  <mesh geometry={geo} position={position} rotation={rotation} scale={scale}>
    <meshBasicMaterial color={color} transparent={opacity !== undefined} opacity={opacity ?? 1} />
  </mesh>
);

export type GuyProps = {
  position?: V3; rotY?: number; lean?: number; swing?: number; armFwd?: number; armUp?: number;
  fear?: number; sleepy?: number; talk?: number; sit?: boolean; phone?: boolean; scale?: number; headTilt?: number;
};

/** Milo. Faces +x; rotY negative turns him toward the camera. */
export const Guy: React.FC<GuyProps> = ({position = [0, 0, 0], rotY = 0, lean = 0, swing = 0, armFwd = 0, armUp = 0, fear = 0, sleepy = 0, talk = 0, sit = false, phone = false, scale = 1, headTilt = 0.1}) => {
  const free = 1 - clamp01(armFwd + armUp);
  return (
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <group rotation={[0, 0, lean]}>
        <Outlined geo={G.body} color="#ff8a1f" position={[0, 1.0, 0]} />
        <Outlined geo={G.ball} color="#ff8a1f" position={[-0.2, 1.5, 0]} scale={[2.2, 2.4, 3]} thick={1.08} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <group position={[0, 0.72, s * 0.13]} rotation={[0, 0, sit ? 1.45 : swing * s]}>
              <Outlined geo={G.limb} color="#2b2f5c" position={[0, -0.3, 0]} />
              <Outlined geo={G.ball} color="#f4f4f8" position={[0.06, -0.6, 0]} scale={[1.8, 1, 1.2]} />
            </group>
            <group position={[0, 1.28, s * 0.27]} rotation={[0, 0, armFwd + armUp * 2.7 - swing * s * 1.1 * free]}>
              <Outlined geo={G.limb} color="#ff8a1f" position={[0, -0.26, 0]} />
              <Outlined geo={G.ball} color="#fff3df" position={[0, -0.54, 0]} scale={0.85} thick={1.12} />
            </group>
          </group>
        ))}
        {phone && (
          <group position={[0.6, 1.42, 0]} rotation={[0, Math.PI / 2, 0]}>
            <Outlined geo={G.phone} color="#2a2d45" thick={1.08} />
            <Flat geo={G.box} color="#cfeeff" position={[0, 0, -0.03]} scale={[0.25, 0.5, 0.01]} />
          </group>
        )}
        <group position={[0.05, 1.86, 0]} rotation={[0, 0, headTilt]}>
          <Outlined geo={G.head} color="#fff3df" thick={1.05} />
          <Outlined geo={G.hair} color="#4a2f1e" position={[-0.03, 0.03, 0]} rotation={[0, 0, 0.25]} thick={1.05} />
          <Outlined geo={G.ball} color="#4a2f1e" position={[0.12, 0.44, 0]} scale={[1.6, 1.1, 1.3]} thick={1.15} />
          {[-1, 1].map((s) => (
            <group key={s} position={[0.36, 0.02, s * 0.15]}>
              <mesh geometry={G.ball} scale={[0.5, (1 + fear * 0.5) * (1 - sleepy * 0.6), 1 + fear * 0.35]}><meshBasicMaterial color="#fff" /></mesh>
              <mesh geometry={G.pupil} position={[0.045, -sleepy * 0.02, 0]} scale={1 - fear * 0.35}><meshBasicMaterial color={INK} /></mesh>
              {sleepy > 0 && <mesh geometry={G.ball} position={[0.02, -0.1, 0]} scale={[0.3, 0.12, 0.9]}><meshBasicMaterial color="#c9a9c9" /></mesh>}
            </group>
          ))}
          <mesh geometry={G.ball} position={[0.37, -0.2, 0]} scale={[0.4, 0.25 + Math.max(fear * 0.7, talk * 0.9), 0.6 + fear * 0.5]}><meshBasicMaterial color={INK} /></mesh>
        </group>
      </group>
    </group>
  );
};

/** Buffer: a loading spinner with a face. Always faces the camera (+z). */
export const Buffer: React.FC<{position: V3; scale?: number; spin: number; talk?: number; scared?: number}> = ({position, scale = 1, spin, talk = 0, scared = 0}) => (
  <group position={position} scale={scale}>
    <group rotation={[0, 0, -spin]}>
      {Array.from({length: 8}).map((_, i) => {
        const a = (i / 8) * Math.PI * 2;
        const k = i / 7;
        return (
          <group key={i} position={[Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0]}>
            <Flat geo={G.ball} color={k > 0.6 ? '#ffffff' : k > 0.3 ? '#9fe8ff' : '#3ec5ff'} scale={0.55 + k * 0.75} />
            <mesh geometry={G.ball} scale={(0.55 + k * 0.75) * 1.3}><meshBasicMaterial color={INK} side={THREE.BackSide} /></mesh>
          </group>
        );
      })}
    </group>
    <Outlined geo={G.sphere} color="#e8fbff" scale={0.24} thick={1.1} />
    {[-1, 1].map((s) => (
      <mesh key={s} geometry={G.ball} position={[s * 0.09, 0.04, 0.21]} scale={[0.42, 0.25 + scared * 0.45, 0.2]}><meshBasicMaterial color={INK} /></mesh>
    ))}
    <mesh geometry={G.ball} position={[0, -0.09, 0.21]} scale={[0.5, 0.1 + Math.max(talk, scared * 0.6) * 0.55, 0.2]}><meshBasicMaterial color={INK} /></mesh>
  </group>
);

export const Cam: React.FC<{pos: V3; look: V3; fov: number}> = ({pos, look, fov}) => {
  const {camera} = useThree();
  camera.position.set(...pos);
  (camera as THREE.PerspectiveCamera).fov = fov;
  camera.lookAt(...look);
  camera.updateProjectionMatrix();
  return null;
};
