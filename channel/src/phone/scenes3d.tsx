import React from 'react';
import * as THREE from 'three';
import {random} from 'remotion';
import {Buffer, Cam, Flat, G, Glow, Guy, INK, Ink, Rig, Solid, V3, clamp01, rbox, smooth} from './kit';

export type SceneProps = {t: number; dur: number; f: number; milo: number; buf: number; since: (key: string) => number};

const APP = ['#ff5468', '#3ea8ff', '#57d977', '#ffc93f', '#a987ff', '#ff8a1f', '#2ed6b0'];
const g = {
  icon: rbox(1.5, 1.5, 0.5, 0.38, 0.06),
  door: rbox(0.85, 1.9, 0.14, 0.12),
  frame: rbox(1.03, 2.08, 0.1, 0.16),
  panel: rbox(2.1, 1.7, 0.24, 0.16, 0.05),
  bar: rbox(2.1, 0.36, 0.28, 0.12, 0.04),
  shot: rbox(0.22, 0.38, 0.02, 0.03, 0.008),
  ring: new THREE.TorusGeometry(1, 0.05, 8, 48),
  finger: new THREE.CapsuleGeometry(1.5, 12, 16, 32),
  mattress: rbox(3.4, 0.5, 2.1, 0.14, 0.06),
  blanket: rbox(2.0, 0.34, 2.16, 0.14, 0.07),
  pillow: rbox(0.7, 0.34, 1.3, 0.15, 0.1),
  poster: rbox(0.8, 1.05, 0.03, 0.03, 0.01),
  book: rbox(0.12, 0.42, 0.3, 0.02, 0.01),
};
const Floor: React.FC<{color: string; y?: number; rough?: number; metal?: number}> = ({color, y = 0, rough = 0.85, metal = 0}) => (
  <mesh geometry={G.plane} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} scale={[90, 90, 1]} receiveShadow><meshStandardMaterial color={color} roughness={rough} metalness={metal} /></mesh>
);

/* ---------- 1. Bedroom, 3 a.m. ---------- */
const BED_P: V3 = [-0.45, 0.12, 0];
const BED_R = -0.2;
const PHONE_AT: V3 = [BED_P[0] + 0.6 * Math.cos(BED_R), BED_P[1] + 1.42, BED_P[2] - 0.6 * Math.sin(BED_R)];
const BOOKS = ['#e85d75', '#4fa3e0', '#f2c14e', '#6bbf59', '#a987ff', '#ff8a1f', '#e0e4f5', '#4fa3e0', '#e85d75'];

const Room: React.FC<{glow: number; t: number}> = ({glow, t}) => (
  <group>
    <ambientLight intensity={0.7} color="#b4bcff" />
    <directionalLight position={[2, 3, 6]} intensity={0.9} color="#ffd9b0" />
    <hemisphereLight args={['#5a6fd8', '#1a1430', 0.5]} />
    {/* moonlight through the window */}
    <directionalLight position={[4, 6, 6]} intensity={1.3} color="#8fb0ff" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
      shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={7} shadow-camera-bottom={-3} />
    <pointLight position={[PHONE_AT[0] + 0.25, PHONE_AT[1] + 0.15, PHONE_AT[2] + 0.9]} color="#d8f0ff" intensity={glow} distance={7} decay={1.4} />
    <pointLight position={[-0.6, 3.25, -1.0]} color="#ffb060" intensity={2.4} distance={5} />
    <Floor color="#3a3158" />
    <Solid geo={G.cyl} color="#c96f6f" position={[1.4, 0.02, 1.6]} scale={[1.6, 0.03, 1.2]} />
    {/* walls */}
    <Solid geo={G.box} color="#3d4680" position={[0, 4, -1.6]} scale={[30, 10, 0.2]} />
    <Solid geo={G.box} color="#2c3364" position={[0, 0.5, -1.47]} scale={[30, 1.0, 0.06]} />
    <Solid geo={G.box} color="#59629c" position={[0, 1.03, -1.45]} scale={[30, 0.07, 0.08]} />
    {/* window, moon and curtains */}
    <Flat geo={G.box} color="#101a44" position={[1.25, 3.0, -1.49]} scale={[1.5, 1.8, 0.02]} />
    <Glow geo={G.sphere} color="#fff3c2" position={[1.5, 3.35, -1.47]} scale={[0.22, 0.22, 0.01]} halo={1.8} strength={0.25} />
    {Array.from({length: 14}).map((_, i) => <Flat key={i} geo={G.sphere} color="#ffffff" position={[0.6 + random(`sx${i}`) * 1.3, 2.2 + random(`sy${i}`) * 1.6, -1.475]} scale={[0.012 + random(`ss${i}`) * 0.012, 0.012 + random(`ss${i}`) * 0.012, 0.005]} opacity={0.5 + 0.5 * Math.sin(t * 2 + i)} />)}
    {[[1.25, 3.0, 0.07, 1.9], [0.5, 3.0, 0.09, 1.9], [2.0, 3.0, 0.09, 1.9]].map(([x, y, w, h], i) => <Solid key={i} geo={G.box} color="#e9e2d2" position={[x, y, -1.44]} scale={[w, h, 0.08]} />)}
    {[[1.25, 3.0], [1.25, 3.93], [1.25, 2.07]].map(([x, y], i) => <Solid key={i} geo={G.box} color="#e9e2d2" position={[x, y, -1.44]} scale={[1.58, i ? 0.09 : 0.06, 0.09]} />)}
    {[0.38, 2.12].map((x, i) => (
      <group key={i}>
        {[0, 1, 2].map((k) => <Solid key={k} geo={G.cyl} color={k % 2 ? '#6a4fa3' : '#7c5fb8'} position={[x + (k - 1) * 0.13 * (i ? 1 : 1), 2.9, -1.36]} scale={[0.09, 2.3, 0.07]} />)}
      </group>
    ))}
    <Solid geo={G.cyl} color="#c9a36b" position={[1.25, 4.08, -1.36]} rotation={[0, 0, Math.PI / 2]} scale={[0.03, 2.3, 0.03]} />
    {/* shelf, books, plant */}
    <Solid geo={G.box} color="#8a5a3a" position={[-0.75, 3.55, -1.3]} scale={[1.7, 0.07, 0.4]} />
    {BOOKS.map((c, i) => <Solid key={i} geo={g.book} color={c} position={[-1.45 + i * 0.135, 3.8 + (i % 3) * 0.02, -1.3]} rotation={[0, 0, i === 8 ? -0.35 : 0]} scale={[1, 0.85 + (i % 3) * 0.12, 1]} />)}
    <Solid geo={G.cyl} color="#e8dccb" position={[-0.1, 3.7, -1.3]} scale={[0.11, 0.22, 0.11]} />
    {[0, 1, 2, 3, 4].map((i) => <Solid key={i} geo={G.sphere} color={i % 2 ? '#4fae5c' : '#63c76e'} position={[-0.1 + Math.cos(i * 1.3) * 0.1, 3.95 + (i % 2) * 0.1, -1.3 + Math.sin(i * 1.3) * 0.08]} scale={[0.09, 0.16, 0.09]} />)}
    {/* posters */}
    <Solid geo={g.poster} color="#f2c14e" position={[-1.35, 2.55, -1.47]} rotation={[0, 0, 0.04]} />
    <Flat geo={G.sphere} color="#e85d75" position={[-1.35, 2.62, -1.44]} scale={[0.24, 0.24, 0.005]} />
    <Flat geo={G.box} color="#3d2f5c" position={[-1.35, 2.2, -1.44]} scale={[0.5, 0.07, 0.005]} />
    <Solid geo={g.poster} color="#4fa3e0" position={[-0.35, 2.45, -1.47]} rotation={[0, 0, -0.05]} scale={0.8} />
    <Flat geo={G.cone} color="#fff6e8" position={[-0.35, 2.47, -1.44]} scale={[0.2, 0.34, 0.005]} />
    {/* fairy lights */}
    {Array.from({length: 13}).map((_, i) => {
      const u = i / 12;
      const col = ['#ffb347', '#ff7a8a', '#7fe9ff', '#b6f58a'][i % 4];
      return <Glow key={i} geo={G.ball} color={col} position={[-1.75 + u * 2.2, 3.28 - Math.sin(u * Math.PI) * 0.22, -1.42]} scale={0.34 + Math.sin(t * 3 + i) * 0.03} halo={2.6} strength={0.2} />;
    })}
    {/* bed */}
    <Solid geo={G.box} color="#7a4c32" position={[-1.78, 0.95, 0]} scale={[0.18, 1.9, 2.3]} />
    <Solid geo={G.cyl} color="#8f5b3d" position={[-1.78, 1.92, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.12, 2.36, 0.12]} />
    <Solid geo={G.box} color="#6a4029" position={[0, 0.13, 0]} scale={[3.45, 0.26, 2.2]} />
    <Solid geo={g.mattress} color="#eeeaf8" position={[0, 0.5, 0]} />
    <Solid geo={g.pillow} color="#ffffff" position={[-1.28, 0.95, 0]} rotation={[0, 0, 0.35]} />
    <Solid geo={g.blanket} color="#5673e8" position={[0.72, 0.82, 0]} />
    <Solid geo={G.cyl} color="#6f8af2" position={[-0.27, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.14, 2.16, 0.14]} />
    {[0.3, 0.9, 1.4].map((x, i) => <Solid key={i} geo={G.sphere} color="#5f7bee" position={[x, 0.98, 0.1 + (i % 2) * 0.4]} scale={[0.4, 0.07, 0.5]} />)}
  </group>
);

export const Bedroom: React.FC<SceneProps> = ({t, dur}) => {
  const k = t / dur;
  const nod = Math.max(0, Math.sin(t * 1.6)) * 0.12;
  return (
    <group>
      <Cam pos={[1.5 - k * 0.35, 2.25, 6.3 - k * 1.0]} look={[-0.15, 1.95, 0]} fov={40} />
      <Room glow={8 + Math.sin(t * 9) * 0.9 + Math.sin(t * 23) * 0.5} t={t} />
      <Guy position={BED_P} rotY={BED_R} sit phone armFwd={1.72} sleepy={1} lean={-0.08 - nod * 0.4} headTilt={-0.12 - nod} />
    </group>
  );
};

/* ---------- 2. The phone pulls him in ---------- */
export const Suck: React.FC<SceneProps> = ({t, dur, f, milo}) => {
  const k = clamp01(t / dur);
  const pull = smooth(0.45, 0.97, k);
  const ph: V3 = [PHONE_AT[0] + k * 0.25, PHONE_AT[1] + k * 0.45, PHONE_AT[2] + k * 0.5];
  const sh = 0.03 + k * 0.07;
  return (
    <group>
      <Cam pos={[1.3 + Math.sin(f * 2.1) * sh, 2.2 + Math.cos(f * 2.7) * sh, 5.3 - k * 0.7]} look={[-0.1, 1.9, 0]} fov={40 + k * 12} />
      <Room glow={6 + k * 45} t={t} />
      <group position={ph} scale={[1 - pull, 1 - pull * 0.97, 1 - pull]} rotation={[0, 0, -pull * 2.5]}>
        <group position={[-ph[0], -ph[1], -ph[2]]}>
          <Guy position={[BED_P[0] + Math.sin(f * 1.9) * 0.03, BED_P[1], BED_P[2]]} rotY={BED_R} sit fear={1} talk={milo} armUp={smooth(0, 0.25, k) * 0.75} lean={0.25 * k} />
        </group>
      </group>
      <group position={ph} rotation={[0, -0.9 * (1 - k) + 0.3, k * 0.4]} scale={1 + k * 0.5}>
        <Solid geo={G.phone} color="#22253a" rough={0.3} metal={0.4} />
        <Glow geo={G.box} color="#e8fbff" position={[0, 0, 0.03]} scale={[0.25, 0.5, 0.01]} halo={1.5} strength={0.3 + k * 0.4} />
      </group>
      <group position={ph}>
        {Array.from({length: 6}).map((_, i) => {
          const p = (t * 1.6 + i / 6) % 1;
          return (
            <mesh key={i} geometry={g.ring} scale={(1 - p) * (0.6 + k * 2.2)} rotation={[0, 0.3, t * 3 + i]}>
              <meshBasicMaterial color={i % 2 ? '#9fe8ff' : '#ffffff'} transparent opacity={(0.2 + p * 0.6)} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </mesh>
          );
        })}
        {Array.from({length: 30}).map((_, i) => {
          const p = (t * 1.2 + random(`pp${i}`)) % 1;
          const a = random(`pa${i}`) * Math.PI * 2 + t * 4;
          const r = (1 - p) * (1 + k * 2.5);
          return <Flat key={i} geo={G.ball} color="#dff7ff" position={[Math.cos(a) * r, Math.sin(a) * r, (random(`pz${i}`) - 0.5) * 0.6]} scale={0.25 + p * 0.3} opacity={0.4 + p * 0.5} />;
        })}
        <mesh geometry={G.sphere} scale={0.25 + k * 1.0}><meshBasicMaterial color="#bfefff" transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
      </group>
    </group>
  );
};

/* ---------- 3. Home screen: a platformer made of app icons ---------- */
const PL: V3[] = Array.from({length: 9}).map((_, i) => [-3.2 + i * 1.6, -1.05 + i * 1.05, 0] as V3);
const TOP = 0.81;
const HOPS = [1.5, 3.0, 4.5]; // seconds: hop from platform n+1 to n+2
const Glyph: React.FC<{i: number}> = ({i}) => {
  const z = 0.32;
  if (i % 4 === 0) return (
    <group position={[0, 0, z]}>
      <Flat geo={G.sphere} color="#fff" scale={[0.42, 0.42, 0.02]} />
      <Flat geo={G.sphere} color={APP[i % APP.length]} position={[0, 0, 0.01]} scale={[0.2, 0.2, 0.02]} />
    </group>
  );
  if (i % 4 === 1) return (
    <group position={[0, 0, z]}>
      <Flat geo={G.box} color="#fff" scale={[0.85, 0.55, 0.02]} />
      <Flat geo={G.cone} color="#fff" position={[-0.2, -0.36, 0]} rotation={[0, 0, Math.PI]} scale={[0.14, 0.22, 0.01]} />
    </group>
  );
  if (i % 4 === 2) return (
    <group position={[0, 0, z]}>
      {[-0.3, 0, 0.3].map((y) => <Flat key={y} geo={G.box} color="#fff" position={[0, y, 0]} scale={[0.8, 0.14, 0.02]} />)}
    </group>
  );
  return (
    <group position={[0, 0, z]}>
      <Flat geo={G.cone} color="#fff" position={[0.06, 0, 0]} rotation={[0, 0, -Math.PI / 2]} scale={[0.36, 0.6, 0.01]} />
    </group>
  );
};
const Icon3: React.FC<{i: number; badge?: boolean}> = ({i, badge}) => (
  <Ink.Provider value={0.03}>
  <group>
    <Solid geo={g.icon} color={APP[i % APP.length]} rough={0.35} />
    <mesh geometry={G.sphere} position={[-0.25, 0.42, 0.3]} scale={[0.5, 0.22, 0.02]}><meshBasicMaterial color="#ffffff" transparent opacity={0.22} depthWrite={false} /></mesh>
    <Glyph i={i} />
    {badge && (
      <group position={[0.74, 0.74, 0.22]}>
        <Solid geo={G.sphere} color="#ff2b3a" scale={0.22} rough={0.3} />
        <Flat geo={G.box} color="#fff" position={[0, 0, 0.21]} scale={[0.05, 0.2, 0.02]} />
      </group>
    )}
  </group>
  </Ink.Provider>
);

export const Home: React.FC<SceneProps> = ({t, f, milo, buf, since}) => {
  // where Milo is: drop in, then hop up the staircase
  let n = 1, hop = 0;
  for (const h of HOPS) {
    if (t >= h + 0.5) n++;
    else if (t >= h) hop = (t - h) / 0.5;
  }
  const a = PL[n], b = PL[n + 1];
  const drop = clamp01(t / 0.5);
  const base: V3 = [a[0] + (b[0] - a[0]) * hop, a[1] + (b[1] - a[1]) * hop + TOP, 0];
  const y = base[1] + Math.sin(hop * Math.PI) * 1.0 + (1 - drop) * (1 - drop) * 7;
  const land = t > 0.5 && t < 0.8 ? 1 - (t - 0.5) / 0.3 : 0;
  const bt = since('buffer');
  const startle = bt >= 0 && bt < 0.45 ? Math.sin((bt / 0.45) * Math.PI) : 0;
  const bs = bt < 0 ? 0 : Math.min(1, bt * 5) * (1 + Math.max(0, 0.3 - bt) * 1.5);
  const zoom = smooth(0, 0.8, bt);
  const camY = base[1] + 1.35;
  const anticip = HOPS.some((h) => t > h - 0.18 && t < h) ? 1 : 0;
  return (
    <group>
      <Cam pos={[base[0] + 0.45, camY + 0.3, 8.6 - zoom * 2.4]} look={[base[0] + 0.45 * zoom, camY + zoom * 0.35, 0]} fov={46} fog={['#7fb6ff', 12, 30]} />
      <Rig target={[base[0], base[1], 0]} key3={[3.5, 8, 7]} keyI={2.8} amb={0.75} fill="#bcd4ff" fillI={0.9} rim="#ffd0f0" rimI={1.6} />
      {PL.map((p, i) => (
        <group key={i} position={[p[0], p[1] + Math.sin(t * 1.4 + i) * 0.04, p[2]]}>
          <Icon3 i={i} badge={i % 3 === 2} />
        </group>
      ))}
      {Array.from({length: 30}).map((_, i) => {
        const s = 0.45 + random(`bs${i}`) * 0.6;
        return (
          <group key={i} position={[-8 + random(`bx${i}`) * 20, -5 + random(`by${i}`) * 18 + Math.sin(t * 0.8 + i) * 0.25, -3.5 - random(`bz${i}`) * 9]} rotation={[0.1, (random(`bq${i}`) - 0.5) * 0.7 + Math.sin(t * 0.4 + i) * 0.1, (random(`br${i}`) - 0.5) * 0.5]} scale={s}>
            <Icon3 i={i * 3 + 1} badge={i % 5 === 0} />
          </group>
        );
      })}
      {Array.from({length: 40}).map((_, i) => (
        <Flat key={i} geo={G.ball} color="#ffffff" position={[-7 + random(`gx${i}`) * 18, -4 + random(`gy${i}`) * 17 + ((t * 0.3 + random(`gt${i}`)) % 1) * 1.5, -2 - random(`gz${i}`) * 8]} scale={0.3 + random(`gs${i}`) * 0.6} opacity={0.25 + 0.3 * Math.sin(t * 2 + i) ** 2} />
      ))}
      {Array.from({length: 7}).map((_, i) => (
        <mesh key={i} geometry={G.sphere} position={[-6 + random(`ox${i}`) * 16, -3 + random(`oy${i}`) * 14, -14]} scale={[2 + random(`os${i}`) * 3, 2 + random(`os${i}`) * 3, 0.01]}><meshBasicMaterial color={i % 2 ? '#ffffff' : '#ffc6f2'} transparent opacity={0.1} depthWrite={false} fog={false} /></mesh>
      ))}
      <group position={[base[0], y + startle * 0.35, 0.05]} scale={[1 + land * 0.18 + anticip * 0.08, 1 - land * 0.22 - anticip * 0.12, 1 + land * 0.18]}>
        <Guy rotY={-0.45 - zoom * 0.25} swing={hop > 0 ? Math.sin(hop * Math.PI) * 0.9 : 0} armUp={(hop > 0 ? Math.sin(hop * Math.PI) * 0.7 : 0) + (1 - drop) * 0.9 + startle * 0.8}
          fear={Math.max(1 - drop, startle, bt > 0 ? 0.25 : 0.1)} talk={milo} />
      </group>
      {t > 0.5 && t < 1.1 && Array.from({length: 8}).map((_, i) => {
        const p = (t - 0.5) / 0.6;
        const an = (i / 8) * Math.PI * 2;
        return <Flat key={i} geo={G.ball} color="#ffffff" position={[PL[1][0] + Math.cos(an) * p * 0.9, PL[1][1] + TOP + 0.08 + p * 0.25, Math.sin(an) * p * 0.5]} scale={1.6 * (1 - p)} opacity={0.8 * (1 - p)} />;
      })}
      {bt >= 0 && <Buffer position={[base[0] + 1.05, base[1] + 2.0 + Math.sin(f * 0.12) * 0.07, 0.4]} scale={bs * 1.15} spin={f * 0.16} talk={buf} />}
    </group>
  );
};

/* ---------- 4. Boss fight: Storage Full ---------- */
export const EXPLODE = 1.75; // seconds after the "win" line starts
const Boss: React.FC<{t: number; hurt: number; lunge: number}> = ({t, hurt, lunge}) => (
  <Ink.Provider value={0.03}>
  <group>
    <Solid geo={g.panel} color={hurt > 0 ? '#ffd9de' : '#f6f2ff'} rough={0.4} />
    <Solid geo={g.bar} color="#ff3b4f" position={[0, 0.67, 0]} rough={0.4} />
    {[0.78, 0.6, 0.42].map((x, i) => <Flat key={i} geo={G.sphere} color={['#ffffff', '#ffd23f', '#7a1020'][i]} position={[x, 0.67, 0.19]} scale={[0.055, 0.055, 0.01]} />)}
    <Flat geo={G.box} color="#ffffff" position={[-0.45, 0.67, 0.19]} scale={[0.9, 0.07, 0.01]} />
    {[-1, 1].map((s) => (
      <group key={s} position={[s * 0.45, 0.1, 0.17]}>
        <Flat geo={G.sphere} color="#ffffff" scale={[0.2, 0.22 - hurt * 0.08, 0.02]} />
        <Flat geo={G.sphere} color={INK} position={[-0.03, -0.02, 0.01]} scale={[0.1, 0.12 - hurt * 0.05, 0.02]} />
        <Flat geo={G.sphere} color="#ffffff" position={[0.0, 0.04, 0.02]} scale={[0.03, 0.03, 0.02]} />
        <Flat geo={G.box} color={INK} position={[0, 0.27, 0.01]} rotation={[0, 0, -s * (0.5 - hurt * 0.9)]} scale={[0.5, 0.1, 0.03]} />
      </group>
    ))}
    <Flat geo={G.box} color={INK} position={[0, -0.33, 0.17]} scale={[0.7 + Math.sin(t * 9) * 0.08, 0.16 + hurt * 0.25, 0.03]} />
    {[-0.24, -0.08, 0.08, 0.24].map((x) => <Flat key={x} geo={G.cone} color="#ffffff" position={[x, -0.29, 0.19]} rotation={[0, 0, Math.PI]} scale={[0.07, 0.1, 0.01]} />)}
    <Flat geo={G.box} color="#d8d2ea" position={[0, -0.66, 0.17]} scale={[1.7, 0.1, 0.02]} />
    <Flat geo={G.box} color="#ff3b4f" position={[-0.02, -0.66, 0.18]} scale={[1.66, 0.07, 0.02]} />
    {/* fists */}
    {[-1, 1].map((s) => (
      <group key={s} position={[-0.85 - (s > 0 ? lunge * 0.5 : 0), -0.45 + s * 0.3 + Math.sin(t * 5 + s) * 0.08, 0.5]}>
        <Solid geo={G.sphere} color="#ff3b4f" scale={[0.3, 0.27, 0.27]} rough={0.4} />
        {[-0.12, 0, 0.12].map((y) => <Solid key={y} geo={G.sphere} color="#ff5a6c" position={[-0.22, y, 0.02]} scale={[0.1, 0.07, 0.2]} />)}
      </group>
    ))}
  </group>
  </Ink.Provider>
);

export const Fight: React.FC<SceneProps> = ({t, f, milo, buf, since}) => {
  const wt = since('win');
  const dead = wt >= EXPLODE;
  const et = wt - EXPLODE;
  const hurt = wt > 0.4 && !dead ? 1 : 0;
  const lunge = hurt ? 0 : Math.pow(Math.max(0, Math.sin(t * 2.3)), 6) * 0.55;
  const bossP: V3 = [0.95 - lunge * 0.5 + (hurt ? Math.sin(f * 2.4) * 0.07 : 0), 2.15 + Math.sin(t * 3) * 0.14, -0.4];
  const scared = milo > 0 ? 1 : 0.2 + lunge;
  const win = dead ? 1 : 0;
  const shake = dead ? Math.max(0, 0.25 - et * 0.5) : lunge * 0.04;
  return (
    <group>
      <Cam pos={[Math.sin(t * 0.5) * 0.25 + Math.sin(f * 2.3) * shake, 1.9 + Math.cos(f * 3.1) * shake, 9.2]} look={[0, 1.75, 0]} fov={46} fog={['#3a0f55', 14, 42]} />
      <Rig key3={[-3, 8, 7]} keyColor="#ffe6f5" keyI={2.4} amb={0.5} fill="#c58cff" fillI={0.8} rim="#ff4fa3" rimI={2.4} />
      <pointLight position={[0.9, 2.2, 2]} color="#ff5a7a" intensity={dead ? 0 : 6} distance={7} />
      <pointLight position={[0.95, 2.2, 0.5]} color="#ffd23f" intensity={dead ? Math.max(0, 90 * (1 - et * 2.5)) : 0} distance={14} />
      <Floor color="#2a1247" rough={0.35} metal={0.25} />
      {Array.from({length: 18}).map((_, i) => <Flat key={i} geo={G.plane} color="#ff4fa3" position={[0, 0.012, -16 + i * 1.3]} rotation={[-Math.PI / 2, 0, 0]} scale={[70, 0.05, 1]} />)}
      {Array.from({length: 31}).map((_, i) => <Flat key={i} geo={G.plane} color="#ff4fa3" position={[-19.5 + i * 1.3, 0.012, -4]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.05, 70, 1]} />)}
      {/* synthwave sun and skyline */}
      <group position={[0, 5.5, -26]}>
        <Flat geo={G.sphere} color="#ffb347" scale={[7, 7, 0.01]} />
        <Flat geo={G.sphere} color="#ff4f8b" position={[0, -1.6, 0.05]} scale={[6.6, 5.2, 0.01]} />
        {[-0.5, -1.7, -2.9, -4.1].map((y, i) => <mesh key={i} geometry={G.plane} position={[0, y, 0.1]} scale={[15, 0.28 + i * 0.12, 1]}><meshBasicMaterial color="#3a0f55" fog={false} /></mesh>)}
      </group>
      {Array.from({length: 12}).map((_, i) => (
        <Solid key={i} geo={G.cone} color="#2b0f4a" position={[-20 + i * 3.6, 1.6 + random(`mh${i}`) * 1.6, -18 - random(`mz${i}`) * 3]} scale={[2.6, 3.4 + random(`mh${i}`) * 3.2, 2.6]} noShadow />
      ))}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 3.3, 0, -3.2]}>
          <Solid geo={G.cyl} color="#1c0b33" position={[0, 2.4, 0]} scale={[0.22, 4.8, 0.22]} />
          <Glow geo={G.cyl} color={s > 0 ? '#ff4fa3' : '#3ec5ff'} position={[0, 2.4, 0.2]} scale={[0.05, 4.4, 0.05]} halo={3.5} strength={0.3} />
          <Glow geo={G.sphere} color={s > 0 ? '#ff4fa3' : '#3ec5ff'} position={[0, 4.95, 0]} scale={0.26} />
        </group>
      ))}
      {[[-1.05, '#7fe9ff'], [0.95, '#ff7a9a']].map(([x, c], i) => (
        <mesh key={i} geometry={G.cone} position={[x as number, 4.6, -0.2]} scale={[1.9, 9.4, 1.9]}><meshBasicMaterial color={c as string} transparent opacity={dead && i ? 0 : 0.04} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} /></mesh>
      ))}
      <Guy position={[-1.05, win ? Math.abs(Math.sin(et * 7)) * 0.45 : Math.abs(Math.sin(t * 6)) * 0.07, 0.3]} rotY={-0.3} armFwd={win ? 0 : 1.15 + Math.sin(t * 6) * 0.1} armUp={win}
        swing={win ? 0 : 0.25} fear={win ? 0 : scared} happy={win} talk={win ? 0.6 : milo} lean={win ? 0 : milo > 0 ? 0.18 : -0.12} />
      <Buffer position={[-1.0, 3.25 + Math.sin(f * 0.13) * 0.07, 0.1]} spin={f * (buf > 0 ? 0.4 : 0.16)} talk={buf} scale={0.9} />
      {!dead && (
        <group position={bossP} rotation={[0, -0.4, Math.sin(t * 2.3) * 0.06 + (hurt ? Math.sin(f * 1.7) * 0.08 : 0)]} scale={1 - hurt * smooth(0.4, EXPLODE, wt) * 0.12}>
          <Boss t={t} hurt={hurt} lunge={lunge} />
        </group>
      )}
      {wt >= 0 && !dead && Array.from({length: 40}).map((_, i) => {
        const p = (wt - 0.1 - i * 0.034) / 0.42;
        if (p <= 0 || p >= 1) return null;
        const from: V3 = [-0.7, 1.35, 0.3];
        return (
          <group key={i} position={[from[0] + (bossP[0] - from[0]) * p, from[1] + (bossP[1] - from[1]) * p + Math.sin(p * Math.PI) * (0.5 + random(`sa${i}`) * 1.2), 0.3 - p * 0.5 + (random(`sz${i}`) - 0.5) * 0.6]} rotation={[p * 6 + i, p * 4, i]}>
            <Solid geo={g.shot} color="#2a2d45" scale={1.08} />
            <Flat geo={G.box} color={['#cfeeff', '#ffe9a8', '#ffd0e0'][i % 3]} position={[0, 0, 0.02]} scale={[0.2, 0.36, 0.005]} />
          </group>
        );
      })}
      {dead && (
        <group position={[0.95, 2.15, -0.4]}>
          {Array.from({length: 44}).map((_, i) => {
            const a = random(`ea${i}`) * Math.PI * 2;
            const sp = 1.5 + random(`es${i}`) * 4.5;
            const up = 2 + random(`eu${i}`) * 6;
            const y = Math.max(-2.1, up * et - 7 * et * et);
            return (
              <group key={i} position={[Math.cos(a) * sp * et, y, Math.sin(a) * sp * et * 0.6]} rotation={y <= -2.1 ? [Math.PI / 2, 0, i] : [et * 9 + i, et * 7, i]} scale={0.5 + random(`ez${i}`) * 1.3}>
                <Solid geo={g.shot} color={i % 3 === 0 ? '#ff3b4f' : '#f6f2ff'} />
              </group>
            );
          })}
          {Array.from({length: 14}).map((_, i) => {
            const a = (i / 14) * Math.PI * 2;
            const r = 0.3 + et * 2.8;
            return <mesh key={i} geometry={G.sphere} position={[Math.cos(a) * r, Math.sin(a) * r, 0]} scale={0.35 + et * 0.9}><meshBasicMaterial color={i % 2 ? '#ffd23f' : '#fff3df'} transparent opacity={Math.max(0, 0.9 - et * 1.3)} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>;
          })}
          {Array.from({length: 26}).map((_, i) => {
            const y = ((et * 0.5 + random(`cy${i}`)) % 1);
            return et > 0.3 ? <Flat key={i} geo={G.box} color={APP[i % APP.length]} position={[-2.5 + random(`cx${i}`) * 3.6, 3.5 - y * 6, 0.8 + random(`cz${i}`)]} rotation={[et * 5 + i, et * 3, i]} scale={[0.09, 0.14, 0.01]} /> : null;
          })}
        </group>
      )}
    </group>
  );
};

/* ---------- 5. Dark Mode ---------- */
export const Dark: React.FC<SceneProps> = ({t, f, milo, since}) => {
  const ft = since('finger');
  const k = ft < 0 ? 0 : 1 - Math.pow(1 - clamp01(ft / 1.3), 3);
  const fear = ft >= 0 ? 1 : 0.35;
  const flicker = ft < 0 && Math.sin(t * 23) > 0.92 ? 0.25 : 1;
  return (
    <group>
      <Cam pos={[0.25 + Math.sin(f * 2.3) * k * 0.02, 1.15, 7.4 - t * 0.12]} look={[0.2, 2.0 + k * 0.9, 0]} fov={54 + k * 4} fog={['#aab4dc', 9, 30]} />
      <Rig key3={[-4, 9, 6]} keyColor="#dfe6ff" keyI={1.5} amb={0.45} fill="#9fb0e8" fillI={0.8} rim="#ffffff" rimI={1.8} />
      <pointLight position={[-1.7, 3.5, 0.9]} color="#fff2c0" intensity={26 * flicker} distance={9} castShadow shadow-bias={-0.002} />
      <Floor color="#39425f" rough={0.22} metal={0.35} />
      {Array.from({length: 8}).map((_, i) => (
        <mesh key={i} geometry={G.sphere} position={[-4 + random(`px${i}`) * 8, 0.012, -2 + random(`pz${i}`) * 5]} scale={[0.5 + random(`ps${i}`) * 0.9, 0.004, 0.3 + random(`ps${i}`) * 0.4]}><meshStandardMaterial color="#1c2238" roughness={0.05} metalness={0.8} /></mesh>
      ))}
      <Solid geo={G.box} color="#555f80" position={[0, 0.09, -2.4]} scale={[40, 0.18, 2.4]} />
      {Array.from({length: 7}).map((_, i) => {
        const h = 6 + random(`dh${i}`) * 5;
        const x = -7.5 + i * 2.5;
        return (
          <group key={i} position={[x, 0, -4.8 - random(`dz${i}`)]}>
            <Solid geo={G.box} color={['#5b6ea8', '#7a5ba8', '#4f8a8b', '#a8685b'][i % 4]} position={[0, h / 2, 0]} scale={[2.3, h, 2]} />
            <Solid geo={G.box} color="#2c3350" position={[0, h + 0.1, 0]} scale={[2.45, 0.2, 2.15]} />
            {Array.from({length: 12}).map((__, j) => {
              const lit = random(`w${i}-${j}`) > 0.4;
              return (
                <group key={j} position={[-0.55 + (j % 2) * 1.1, 1.6 + Math.floor(j / 2) * 1.15, 1.02]}>
                  <Solid geo={G.box} color="#2c3350" scale={[0.62, 0.72, 0.05]} noShadow />
                  <Flat geo={G.plane} color={lit ? '#ffe9a8' : '#27304f'} position={[0, 0, 0.03]} scale={[0.5, 0.6, 1]} />
                </group>
              );
            })}
            <Solid geo={G.box} color="#3a2f2a" position={[0.3, 0.6, 1.02]} scale={[0.7, 1.2, 0.06]} />
            <Solid geo={G.box} color={['#e85d75', '#f2c14e', '#57d977'][i % 3]} position={[0, 1.42, 1.25]} rotation={[0.35, 0, 0]} scale={[1.9, 0.06, 0.6]} />
          </group>
        );
      })}
      {/* street lamp */}
      <Solid geo={G.cyl} color="#262a40" position={[-1.7, 1.8, 0.6]} scale={[0.06, 3.6, 0.06]} rough={0.4} metal={0.5} />
      <Solid geo={G.cyl} color="#262a40" position={[-1.7, 0.12, 0.6]} scale={[0.16, 0.24, 0.16]} />
      <Solid geo={G.cone} color="#262a40" position={[-1.7, 3.86, 0.6]} scale={[0.34, 0.22, 0.34]} />
      <Glow geo={G.sphere} color="#fff6d0" position={[-1.7, 3.66, 0.6]} scale={0.17 * (0.6 + 0.4 * flicker)} halo={4} strength={0.25 * flicker} />
      <mesh geometry={G.cone} position={[-1.7, 1.85, 0.6]} scale={[1.7, 3.7, 1.7]}><meshBasicMaterial color="#fff2c0" transparent opacity={0.06 * flicker} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} /></mesh>
      {/* hydrant and bin */}
      <group position={[2.0, 0, -0.9]}>
        <Solid geo={G.cyl} color="#e23d4b" position={[0, 0.3, 0]} scale={[0.14, 0.6, 0.14]} />
        <Solid geo={G.sphere} color="#e23d4b" position={[0, 0.62, 0]} scale={0.15} />
        <Solid geo={G.cyl} color="#c22f3c" position={[0, 0.38, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.06, 0.42, 0.06]} />
      </group>
      <Solid geo={G.cyl} color="#3f6b58" position={[-2.7, 0.5, -1.0]} scale={[0.3, 1.0, 0.3]} />
      <Guy position={[0.1, 0, 1.2]} rotY={-1.05 + Math.sin(t * 1.3) * 0.35 * (1 - k)} fear={fear} talk={milo} lean={-k * 0.22} headTilt={0.1 + k * 0.55} armFwd={k * 0.5} swing={0.1} />
      <Buffer position={[1.05, 1.75 + Math.sin(f * 0.13) * 0.06 - k * 0.5, 1.3]} spin={f * 0.16} scared={k} scale={0.95} />
      {/* the finger */}
      <group position={[1.6 - k * 0.9, 21 - k * 9.6, -2.6]} rotation={[0.35, 0, 0.22 + Math.sin(t * 1.1) * 0.02]}>
        <mesh geometry={g.finger} castShadow><meshStandardMaterial color="#3a3d4c" roughness={0.6} fog={false} /></mesh>
        <mesh geometry={G.sphere} position={[0, -6.4, 1.22]} scale={[0.95, 1.15, 0.32]}><meshStandardMaterial color="#70748a" roughness={0.25} fog={false} /></mesh>
        {[-3.2, -3.5, 0.6, 0.9].map((y, i) => <mesh key={i} geometry={g.ring} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.5, 1.5, 0.6]}><meshBasicMaterial color="#262835" fog={false} /></mesh>)}
      </group>
    </group>
  );
};

/* ---------- 6. Three doors ---------- */
export const DOOR_COLORS = ['#ff5468', '#3ec5ff', '#9be36b'];
const DoorSign: React.FC<{i: number}> = ({i}) => {
  if (i === 0) return (
    <group>
      <Flat geo={G.sphere} color="#fff" position={[0, 0.06, 0]} scale={[0.15, 0.15, 0.01]} />
      <Flat geo={G.cone} color="#fff" position={[0, -0.12, 0]} rotation={[0, 0, Math.PI]} scale={[0.13, 0.26, 0.01]} />
      <Flat geo={G.sphere} color={DOOR_COLORS[0]} position={[0, 0.07, 0.01]} scale={[0.06, 0.06, 0.01]} />
    </group>
  );
  if (i === 1) return (
    <group>
      <Flat geo={G.box} color="#fff" scale={[0.36, 0.24, 0.01]} />
      <Flat geo={G.cone} color="#fff" position={[-0.08, -0.16, 0]} rotation={[0, 0, Math.PI]} scale={[0.06, 0.12, 0.01]} />
      {[-0.09, 0, 0.09].map((x) => <Flat key={x} geo={G.sphere} color={DOOR_COLORS[1]} position={[x, 0, 0.01]} scale={[0.028, 0.028, 0.01]} />)}
    </group>
  );
  return (
    <group>
      <Flat geo={G.box} color="#fff" scale={[0.38, 0.26, 0.01]} />
      <Flat geo={G.box} color="#fff" position={[-0.08, 0.15, 0]} scale={[0.12, 0.06, 0.01]} />
      <Flat geo={G.sphere} color={DOOR_COLORS[2]} position={[0, 0, 0.01]} scale={[0.085, 0.085, 0.01]} />
    </group>
  );
};

export const Doors: React.FC<SceneProps> = ({t, f}) => (
  <group>
    <Cam pos={[0, 2.7, 8.4 - Math.min(t, 6) * 0.1]} look={[0, 1.1, 0]} fov={42} fog={['#120d2c', 9, 26]} />
    <Rig key3={[1, 7, 7]} keyColor="#c9c2ff" keyI={0.9} amb={0.35} fill="#6a5fd0" fillI={0.6} rim="#ffffff" rimI={0.8} />
    <Floor color="#1a1536" rough={0.18} metal={0.45} />
    {Array.from({length: 60}).map((_, i) => <Flat key={i} geo={G.ball} color="#ffffff" position={[-8 + random(`stx${i}`) * 16, 0.5 + random(`sty${i}`) * 9, -6 - random(`stz${i}`) * 8]} scale={0.15 + random(`sts${i}`) * 0.3} opacity={0.4 + 0.5 * Math.sin(t * 1.5 + i) ** 2} />)}
    {DOOR_COLORS.map((c, i) => (
      <group key={c} position={[(i - 1) * 1.08, 1.0, -1.4]}>
        <mesh geometry={G.sphere} position={[0, 0, -0.3]} scale={[1.0, 1.7, 0.02]}><meshBasicMaterial color={c} transparent opacity={0.2 + Math.sin(t * 3 + i) * 0.06} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
        <Solid geo={g.frame} color="#2a2350" position={[0, 0, -0.06]} rough={0.4} />
        <mesh geometry={g.door}><meshStandardMaterial color={c} roughness={0.35} emissive={c} emissiveIntensity={0.45 + Math.sin(t * 3 + i) * 0.1} /></mesh>
        <Solid geo={G.sphere} color="#ffe9a8" position={[0.29, -0.08, 0.11]} scale={0.055} rough={0.2} metal={0.6} />
        <group position={[0, 0.42, 0.1]} scale={1.15}><DoorSign i={i} /></group>
        <mesh geometry={G.plane} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.985, 1.6]} scale={[0.9, 3.2, 1]}><meshBasicMaterial color={c} transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
        <pointLight color={c} intensity={7} distance={5} position={[0, 0.2, 1.2]} />
      </group>
    ))}
    <Guy position={[-0.55, 0, 2.2]} scale={0.8} rotY={Math.PI / 2 + Math.sin(t * 1.4) * 0.5} fear={0.3} swing={0.08} />
    <Buffer position={[0.6, 0.95 + Math.sin(f * 0.13) * 0.06, 2.2]} spin={f * 0.16} scale={0.7} />
  </group>
);

export const SCENES3D: Record<string, {C: React.FC<SceneProps>; bg: string}> = {
  bedroom: {C: Bedroom, bg: '#1b1f45'},
  suck: {C: Suck, bg: '#1b1f45'},
  home: {C: Home, bg: 'radial-gradient(120% 80% at 50% 35%, #8fd0ff 0%, #5a8dff 45%, #6a3df0 100%)'},
  fight: {C: Fight, bg: 'linear-gradient(#17062e, #4a1466 45%, #b0286e 62%, #3a0f55 62.5%)'},
  dark: {C: Dark, bg: 'linear-gradient(#8f9bd0, #c9d2f5)'},
  choice: {C: Doors, bg: 'radial-gradient(90% 60% at 50% 45%, #2f2670 0%, #120d2c 100%)'},
};
