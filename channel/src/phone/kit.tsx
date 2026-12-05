import React from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {useCurrentFrame} from 'remotion';

/* Shared 3D kit for the "Stuck In My Phone" series: soft-shaded meshes with real shadows, Milo, Buffer and a camera helper. */

export const INK = '#14121c';
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** Rounded slab (app icon, door, pop-up window, cushion), centred on the origin. */
export const rbox = (w: number, h: number, d: number, r: number, bevel = 0.03) => {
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
  const g = new THREE.ExtrudeGeometry(s, {depth: d, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 12});
  g.translate(0, 0, -d / 2);
  return g;
};

export const G = {
  head: new THREE.SphereGeometry(0.42, 48, 32),
  body: new THREE.CapsuleGeometry(0.21, 0.48, 12, 24),
  limb: new THREE.CapsuleGeometry(0.078, 0.42, 8, 16),
  hair: new THREE.SphereGeometry(0.445, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.45),
  ball: new THREE.SphereGeometry(0.1, 24, 16),
  pupil: new THREE.SphereGeometry(0.04, 16, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 40, 28),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
  cone: new THREE.ConeGeometry(1, 1, 24),
  plane: new THREE.PlaneGeometry(1, 1),
  phone: rbox(0.3, 0.56, 0.04, 0.05, 0.012),
};

/** Characters and hero props wrap themselves in this to get a thin ink outline. */
export const Ink = React.createContext(0);

type MeshP = {geo: THREE.BufferGeometry; color: string; position?: V3; rotation?: V3; scale?: V3 | number};

/** Soft-shaded solid that casts and receives shadows. */
export const Solid: React.FC<MeshP & {rough?: number; metal?: number; thick?: number; noShadow?: boolean}> = ({geo, color, position, rotation, scale, rough = 0.62, metal = 0, noShadow}) => {
  const ink = React.useContext(Ink);
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <mesh geometry={geo} castShadow={!noShadow} receiveShadow>
        <meshStandardMaterial color={color} roughness={rough} metalness={metal} />
      </mesh>
      {ink > 0 && <mesh geometry={geo} scale={1 + ink}><meshBasicMaterial color={INK} side={THREE.BackSide} /></mesh>}
    </group>
  );
};
export const Outlined = Solid;

/** Unlit colour (screens, eyes, decals). */
export const Flat: React.FC<MeshP & {opacity?: number}> = ({geo, color, position, rotation, scale, opacity}) => (
  <mesh geometry={geo} position={position} rotation={rotation} scale={scale}>
    <meshBasicMaterial color={color} transparent={opacity !== undefined} opacity={opacity ?? 1} depthWrite={opacity === undefined} toneMapped={false} />
  </mesh>
);

/** Self-lit object with a soft halo around it. */
export const Glow: React.FC<MeshP & {halo?: number; strength?: number}> = ({geo, color, position, rotation, scale, halo = 2.2, strength = 0.22}) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh geometry={geo}><meshBasicMaterial color={color} toneMapped={false} /></mesh>
    <mesh geometry={geo} scale={halo}><meshBasicMaterial color={color} transparent opacity={strength} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
  </group>
);

/** Key light with soft shadows, a cool fill and a rim light from behind. */
export const Rig: React.FC<{key3?: V3; keyColor?: string; keyI?: number; fill?: string; fillI?: number; rim?: string; rimI?: number; amb?: number; ambColor?: string; target?: V3}> = ({key3 = [4, 9, 7], keyColor = '#fff1dc', keyI = 2.6, fill = '#9db8ff', fillI = 0.7, rim = '#ffffff', rimI = 1.4, amb = 0.55, ambColor = '#ffffff', target = [0, 0, 0]}) => {
  const tgt = React.useMemo(() => new THREE.Object3D(), []);
  return (
    <group>
      <primitive object={tgt} position={target} />
      <ambientLight intensity={amb} color={ambColor} />
      <hemisphereLight args={[fill, '#40304a', fillI]} />
      <directionalLight target={tgt} position={[target[0] + key3[0], target[1] + key3[1], target[2] + key3[2]]} color={keyColor} intensity={keyI} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
        shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={11} shadow-camera-bottom={-9} shadow-camera-near={0.5} shadow-camera-far={40} />
      <directionalLight target={tgt} position={[target[0] - 5, target[1] + 5, target[2] - 7]} color={rim} intensity={rimI} />
    </group>
  );
};

export type GuyProps = {
  position?: V3; rotY?: number; lean?: number; swing?: number; armFwd?: number; armUp?: number;
  fear?: number; sleepy?: number; talk?: number; sit?: boolean; phone?: boolean; scale?: number; headTilt?: number; happy?: number;
};

const SKIN = '#ffcfa6', HOODIE = '#f47b20', HOODIE_D = '#d6621a', JEANS = '#34406b', HAIR = '#3b2416';

/** Milo. Faces +x; rotY negative turns him toward the camera. */
export const Guy: React.FC<GuyProps> = ({position = [0, 0, 0], rotY = 0, lean = 0, swing = 0, armFwd = 0, armUp = 0, fear = 0, sleepy = 0, talk = 0, sit = false, phone = false, scale = 1, headTilt = 0.1, happy = 0}) => {
  const f = useCurrentFrame();
  const free = 1 - clamp01(armFwd + armUp);
  const blink = f % 97 < 4 || (f + 40) % 131 < 4 ? 0.12 : 1;
  const open = (1 + fear * 0.45) * (1 - sleepy * 0.55) * (fear > 0.6 ? 1 : blink);
  const breathe = 1 + Math.sin(f * 0.11) * 0.015;
  return (
    <Ink.Provider value={0.045}>
    <group position={position} rotation={[0, rotY, 0]} scale={scale}>
      <group rotation={[0, 0, lean]}>
        {/* hoodie */}
        <Solid geo={G.body} color={HOODIE} position={[0, 1.0, 0]} scale={[1, breathe, 1.08]} />
        <Solid geo={G.sphere} color={HOODIE} position={[-0.16, 1.5, 0]} scale={[0.24, 0.2, 0.3]} />
        <Solid geo={G.sphere} color={HOODIE_D} position={[0.17, 0.86, 0]} scale={[0.07, 0.12, 0.17]} />
        <Solid geo={G.cyl} color={HOODIE_D} position={[0, 0.74, 0]} scale={[0.215, 0.07, 0.23]} />
        {[-1, 1].map((s) => <Solid key={s} geo={G.cyl} color="#fff6e8" position={[0.2, 1.3, s * 0.06]} rotation={[0, 0, 0.12]} scale={[0.012, 0.2, 0.012]} noShadow />)}
        {[-1, 1].map((s) => (
          <group key={s}>
            <group position={[0, 0.72, s * 0.13]} rotation={[0, 0, sit ? 1.45 : swing * s]}>
              <Solid geo={G.limb} color={JEANS} position={[0, -0.3, 0]} scale={[1.15, 1, 1.15]} />
              <Solid geo={G.sphere} color="#e23d4b" position={[0.07, -0.6, 0]} scale={[0.19, 0.1, 0.12]} rough={0.45} />
              <Solid geo={G.sphere} color="#fffaf2" position={[0.07, -0.66, 0]} scale={[0.2, 0.05, 0.125]} />
            </group>
            <group position={[0, 1.3, s * 0.28]} rotation={[0, 0, armFwd + armUp * 2.7 - swing * s * 1.1 * free]}>
              <Solid geo={G.limb} color={HOODIE} position={[0, -0.26, 0]} scale={[1.12, 1, 1.12]} />
              <Solid geo={G.cyl} color={HOODIE_D} position={[0, -0.47, 0]} scale={[0.09, 0.06, 0.09]} />
              <Solid geo={G.ball} color={SKIN} position={[0, -0.56, 0]} scale={0.88} />
              <Solid geo={G.ball} color={SKIN} position={[0.06, -0.54, 0]} scale={0.4} />
            </group>
          </group>
        ))}
        {phone && (
          <group position={[0.6, 1.42, 0]} rotation={[0, Math.PI / 2, 0]}>
            <Solid geo={G.phone} color="#22253a" rough={0.3} metal={0.4} />
            <Flat geo={G.box} color="#d9f2ff" position={[0, 0, -0.03]} scale={[0.25, 0.5, 0.01]} />
          </group>
        )}
        {/* head */}
        <group position={[0.05, 1.86, 0]} rotation={[0, 0, headTilt]}>
          <Solid geo={G.head} color={SKIN} rough={0.55} />
          {[-1, 1].map((s) => <Solid key={s} geo={G.ball} color={SKIN} position={[-0.02, -0.02, s * 0.41]} scale={[0.7, 0.9, 0.5]} />)}
          <Solid geo={G.hair} color={HAIR} position={[-0.03, 0.03, 0]} rotation={[0, 0, 0.3]} rough={0.8} />
          {[[0.2, 0.36, 0, 1.5], [0.08, 0.45, 0.12, 1.3], [0.05, 0.46, -0.13, 1.4], [-0.12, 0.44, 0, 1.6], [0.27, 0.27, 0.16, 1.0], [0.27, 0.28, -0.14, 1.1]].map(([x, y, z, sc], i) => (
            <Solid key={i} geo={G.ball} color={HAIR} position={[x, y, z]} scale={[sc * 1.2, sc * 0.9, sc * 1.1]} rough={0.8} />
          ))}
          <Solid geo={G.ball} color="#f5b890" position={[0.42, -0.07, 0]} scale={[0.5, 0.42, 0.5]} />
          {[-1, 1].map((s) => (
            <group key={s}>
              <group position={[0.355, 0.03, s * 0.155]}>
                <mesh geometry={G.ball} scale={[0.5, 1.05 * open, 1.05 + fear * 0.3]}><meshStandardMaterial color="#ffffff" roughness={0.25} /></mesh>
                <mesh geometry={G.ball} position={[0.03, -sleepy * 0.02, 0]} scale={[0.35, Math.min(0.6, 0.62 * open), 0.6 - fear * 0.18]}><meshBasicMaterial color="#5a3a22" toneMapped={false} /></mesh>
                <mesh geometry={G.pupil} position={[0.052, -sleepy * 0.02, 0]} scale={[0.6, Math.min(0.8, open) * (1 - fear * 0.3), 0.8 - fear * 0.25]}><meshBasicMaterial color={INK} /></mesh>
                {open > 0.5 && <mesh geometry={G.pupil} position={[0.07, 0.03, 0.02]} scale={0.32}><meshBasicMaterial color="#fff" toneMapped={false} /></mesh>}
                {sleepy > 0 && <mesh geometry={G.ball} position={[0.0, -0.11, 0]} scale={[0.3, 0.14, 0.95]}><meshStandardMaterial color="#d8a4b8" roughness={0.8} /></mesh>}
              </group>
              <mesh geometry={G.box} position={[0.385, 0.2 + fear * 0.05 - sleepy * 0.035, s * 0.155]} rotation={[s * (fear * 0.45 - sleepy * 0.25 - happy * 0.1), 0, 0]} scale={[0.03, 0.035, 0.16]}><meshStandardMaterial color={HAIR} roughness={0.8} /></mesh>
              <mesh geometry={G.ball} position={[0.31, -0.12, s * 0.25]} scale={[0.2, 0.5, 0.7]}><meshBasicMaterial color="#ff8f8f" transparent opacity={0.35} depthWrite={false} /></mesh>
            </group>
          ))}
          <mesh geometry={G.ball} position={[0.375, -0.21, 0]} scale={[0.4, 0.18 + Math.max(fear * 0.75, talk * 0.95), 0.62 + fear * 0.45 + happy * 0.4]}><meshBasicMaterial color="#3a0f18" /></mesh>
          {(talk > 0.4 || fear > 0.6) && <mesh geometry={G.ball} position={[0.385, -0.25 - fear * 0.03, 0]} scale={[0.3, 0.2, 0.4]}><meshBasicMaterial color="#ff6f7d" /></mesh>}
        </group>
      </group>
    </group>
    </Ink.Provider>
  );
};

/** Buffer: a glowing loading spinner with a face. Always faces the camera (+z). */
export const Buffer: React.FC<{position: V3; scale?: number; spin: number; talk?: number; scared?: number}> = ({position, scale = 1, spin, talk = 0, scared = 0}) => {
  const f = useCurrentFrame();
  const blink = (f + 20) % 113 < 4 ? 0.1 : 1;
  return (
    <group position={position} scale={scale}>
      <pointLight color="#7fe9ff" intensity={1.6} distance={3.5} />
      <group rotation={[0, 0, -spin]}>
        {Array.from({length: 8}).map((_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const k = i / 7;
          return <Glow key={i} geo={G.ball} color={k > 0.6 ? '#ffffff' : k > 0.3 ? '#a8ecff' : '#45c8ff'} position={[Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0]} scale={0.45 + k * 0.8} halo={1.9} strength={0.12 + k * 0.2} />;
        })}
      </group>
      <mesh geometry={G.sphere} scale={0.25} castShadow><meshStandardMaterial color="#f2fdff" roughness={0.3} emissive="#7fdcff" emissiveIntensity={0.35} /></mesh>
      <mesh geometry={G.sphere} scale={0.268}><meshBasicMaterial color={INK} side={THREE.BackSide} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={G.ball} position={[s * 0.09, 0.04, 0.22]} scale={[0.42, (0.3 + scared * 0.45) * (scared > 0.5 ? 1 : blink), 0.2]}><meshBasicMaterial color={INK} /></mesh>
          <mesh geometry={G.box} position={[s * 0.09, 0.115 + scared * 0.05, 0.225]} rotation={[0, 0, s * (0.12 - scared * 0.5)]} scale={[0.09, 0.016, 0.01]}><meshBasicMaterial color={INK} /></mesh>
          <mesh geometry={G.ball} position={[s * 0.15, -0.04, 0.19]} scale={[0.35, 0.22, 0.1]}><meshBasicMaterial color="#ff9fb0" transparent opacity={0.6} depthWrite={false} /></mesh>
        </group>
      ))}
      <mesh geometry={G.ball} position={[0, -0.09, 0.225]} scale={[0.5, 0.09 + Math.max(talk, scared * 0.6) * 0.55, 0.2]}><meshBasicMaterial color="#3a0f18" /></mesh>
    </group>
  );
};

export const Cam: React.FC<{pos: V3; look: V3; fov: number; fog?: [string, number, number]}> = ({pos, look, fov, fog}) => {
  const {camera, scene} = useThree();
  camera.position.set(...pos);
  (camera as THREE.PerspectiveCamera).fov = fov;
  camera.lookAt(...look);
  camera.updateProjectionMatrix();
  scene.fog = fog ? new THREE.Fog(fog[0], fog[1], fog[2]) : null;
  return null;
};
