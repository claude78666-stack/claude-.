import React from 'react';
import * as THREE from 'three';
import {random} from 'remotion';
import {Buffer, Cam, Flat, G, Guy, INK, Outlined, V3, clamp01, rbox, smooth} from './kit';

export type SceneProps = {t: number; dur: number; f: number; milo: number; buf: number; since: (key: string) => number};

const APP = ['#ff5468', '#3ec5ff', '#9be36b', '#ffd23f', '#b28dff', '#ff8a1f', '#2ee6a8'];
const g = {
  icon: rbox(1.5, 1.5, 0.5, 0.36),
  door: rbox(0.85, 1.9, 0.14, 0.12),
  panel: rbox(2.1, 1.7, 0.24, 0.16),
  bar: rbox(2.1, 0.36, 0.28, 0.12),
  shot: rbox(0.22, 0.38, 0.02, 0.03),
  ring: new THREE.TorusGeometry(1, 0.05, 8, 40),
  finger: new THREE.CapsuleGeometry(1.5, 12, 12, 24),
  pole: new THREE.CylinderGeometry(0.06, 0.08, 3.6, 10),
  plane: new THREE.PlaneGeometry(1, 1),
};
const Floor: React.FC<{color: string; y?: number}> = ({color, y = 0}) => (
  <mesh geometry={g.plane} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} scale={[80, 80, 1]}><meshToonMaterial color={color} /></mesh>
);

/* ---------- 1. Bedroom, 3 a.m. ---------- */
const BED_P: V3 = [-0.45, 0.12, 0];
const BED_R = -0.2;
const PHONE_AT: V3 = [BED_P[0] + 0.6 * Math.cos(BED_R), BED_P[1] + 1.42, BED_P[2] - 0.6 * Math.sin(BED_R)];

const Room: React.FC<{glow: number}> = ({glow}) => (
  <group>
    <ambientLight intensity={0.55} color="#7f8fe0" />
    <directionalLight position={[3, 6, 5]} intensity={0.5} color="#8fa2ff" />
    <pointLight position={PHONE_AT} color="#9fdcff" intensity={glow} distance={7} />
    <Floor color="#2a2f5a" />
    <mesh geometry={g.plane} position={[0, 4, -1.5]} scale={[30, 10, 1]}><meshToonMaterial color="#39407a" /></mesh>
    <Flat geo={g.plane} color="#141a3a" position={[0.9, 2.9, -1.48]} scale={[1.5, 1.7, 1]} />
    <Flat geo={G.sphere} color="#fff6c9" position={[1.15, 3.2, -1.47]} scale={[0.26, 0.26, 0.01]} />
    <Flat geo={g.plane} color="#565fa6" position={[0.9, 2.9, -1.46]} scale={[0.06, 1.7, 1]} />
    <Flat geo={g.plane} color="#565fa6" position={[0.9, 2.9, -1.46]} scale={[1.5, 0.06, 1]} />
    <Outlined geo={G.box} color="#6d4630" position={[-1.75, 0.95, 0]} scale={[0.2, 1.9, 2.2]} thick={1.03} />
    <Outlined geo={G.box} color="#e9e4f5" position={[0, 0.42, 0]} scale={[3.4, 0.5, 2.1]} thick={1.03} />
    <Outlined geo={G.box} color="#5c7cfa" position={[0.75, 0.82, 0]} scale={[1.9, 0.34, 2.14]} thick={1.03} />
    <Outlined geo={G.sphere} color="#ffffff" position={[-1.3, 0.95, 0]} scale={[0.3, 0.42, 0.75]} thick={1.05} />
  </group>
);

export const Bedroom: React.FC<SceneProps> = ({t, dur}) => {
  const k = t / dur;
  const nod = Math.max(0, Math.sin(t * 1.6)) * 0.12;
  return (
    <group>
      <Cam pos={[1.6 - k * 0.3, 2.1, 6.0 - k * 0.9]} look={[-0.1, 1.6, 0]} fov={40} />
      <Room glow={7 + Math.sin(t * 9) * 1.2} />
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
      <Cam pos={[1.3 + Math.sin(f * 2.1) * sh, 2.1 + Math.cos(f * 2.7) * sh, 5.1 - k * 0.6]} look={[-0.05, 1.65, 0]} fov={40 + k * 12} />
      <Room glow={8 + k * 60} />
      <group position={ph} scale={[1 - pull, 1 - pull * 0.97, 1 - pull]} rotation={[0, 0, -pull * 2.5]}>
        <group position={[-ph[0], -ph[1], -ph[2]]}>
          <Guy position={[BED_P[0] + Math.sin(f * 1.9) * 0.03, BED_P[1], BED_P[2]]} rotY={BED_R} sit fear={1} talk={milo} armUp={smooth(0, 0.25, k) * 0.75} lean={0.25 * k} />
        </group>
      </group>
      <group position={ph} rotation={[0, -0.9 * (1 - k) + 0.3, k * 0.4]} scale={1 + k * 0.5}>
        <Outlined geo={G.phone} color="#2a2d45" thick={1.08} />
        <Flat geo={G.box} color="#e8fbff" position={[0, 0, 0.03]} scale={[0.25, 0.5, 0.01]} />
      </group>
      <group position={ph}>
        {Array.from({length: 5}).map((_, i) => {
          const p = (t * 1.6 + i / 5) % 1;
          return (
            <mesh key={i} geometry={g.ring} scale={(1 - p) * (0.6 + k * 2.2)} rotation={[0, 0.3, t * 3 + i]}>
              <meshBasicMaterial color={i % 2 ? '#9fe8ff' : '#ffffff'} transparent opacity={0.25 + p * 0.7} />
            </mesh>
          );
        })}
        <Flat geo={G.sphere} color="#bfefff" scale={0.2 + k * 0.9} opacity={0.35} />
      </group>
    </group>
  );
};

/* ---------- 3. Home screen: a platformer made of app icons ---------- */
const PL: V3[] = Array.from({length: 9}).map((_, i) => [-3.2 + i * 1.6, -1.05 + i * 1.05, 0] as V3);
const TOP = 0.78;
const HOPS = [1.5, 3.0, 4.5]; // seconds: hop from platform n+1 to n+2
const Glyph: React.FC<{i: number}> = ({i}) => {
  const z = 0.3;
  if (i % 4 === 0) return <Flat geo={G.sphere} color="#fff" position={[0, 0, z]} scale={[0.42, 0.42, 0.02]} />;
  if (i % 4 === 1) return <Flat geo={G.box} color="#fff" position={[0, 0, z]} scale={[0.8, 0.5, 0.02]} />;
  if (i % 4 === 2) return (
    <group position={[0, 0, z]}>
      {[-0.3, 0, 0.3].map((y) => <Flat key={y} geo={G.box} color="#fff" position={[0, y, 0]} scale={[0.8, 0.14, 0.02]} />)}
    </group>
  );
  return <Flat geo={G.box} color="#fff" position={[0, 0, z]} rotation={[0, 0, Math.PI / 4]} scale={[0.55, 0.55, 0.02]} />;
};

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
  const land = t > 0.5 && t < 0.75 ? 1 - (t - 0.5) / 0.25 : 0;
  const bt = since('buffer');
  const startle = bt >= 0 && bt < 0.45 ? Math.sin((bt / 0.45) * Math.PI) : 0;
  const bs = bt < 0 ? 0 : Math.min(1, bt * 5) * (1 + Math.max(0, 0.3 - bt) * 1.5);
  const zoom = smooth(0, 0.8, bt);
  const camY = base[1] + 1.35;
  return (
    <group>
      <Cam pos={[base[0] + 0.45, camY + 0.3, 8.6 - zoom * 2.4]} look={[base[0] + 0.45 * zoom, camY + zoom * 0.35, 0]} fov={46} />
      <ambientLight intensity={1.25} />
      <directionalLight position={[4, 9, 8]} intensity={2.2} />
      {PL.map((p, i) => (
        <group key={i} position={[p[0], p[1] + Math.sin(t * 1.4 + i) * 0.04, p[2]]}>
          <Outlined geo={g.icon} color={APP[i % APP.length]} thick={1.05} />
          <Glyph i={i} />
          {i % 3 === 2 && <Outlined geo={G.sphere} color="#ff2b3a" position={[0.72, 0.72, 0.2]} scale={0.2} thick={1.15} />}
        </group>
      ))}
      {Array.from({length: 26}).map((_, i) => {
        const s = 0.45 + random(`bs${i}`) * 0.5;
        return (
          <group key={i} position={[-7 + random(`bx${i}`) * 18, -4 + random(`by${i}`) * 16 + Math.sin(t * 0.8 + i) * 0.25, -3 - random(`bz${i}`) * 7]} rotation={[0, 0, (random(`br${i}`) - 0.5) * 0.5]} scale={s}>
            <Outlined geo={g.icon} color={APP[(i * 3) % APP.length]} thick={1.04} />
            <Glyph i={i + 1} />
          </group>
        );
      })}
      <Guy position={[base[0], y + startle * 0.35, 0.05]} rotY={-0.45 - zoom * 0.25} swing={hop > 0 ? Math.sin(hop * Math.PI) * 0.9 : 0} armUp={(hop > 0 ? Math.sin(hop * Math.PI) * 0.7 : 0) + (1 - drop) * 0.9 + startle * 0.8}
        fear={Math.max(1 - drop, startle, bt > 0 ? 0.25 : 0.1)} talk={milo} scale={1 - land * 0.0} lean={-land * 0.2} />
      {bt >= 0 && <Buffer position={[base[0] + 1.05, base[1] + 2.0 + Math.sin(f * 0.12) * 0.07, 0.4]} scale={bs * 1.15} spin={f * 0.16} talk={buf} />}
    </group>
  );
};

/* ---------- 4. Boss fight: Storage Full ---------- */
export const EXPLODE = 1.75; // seconds after the "win" line starts
const Boss: React.FC<{t: number; hurt: number}> = ({t, hurt}) => (
  <group>
    <Outlined geo={g.panel} color={hurt > 0 ? '#ffd9de' : '#f6f2ff'} thick={1.04} />
    <Outlined geo={g.bar} color="#ff3b4f" position={[0, 0.67, 0]} thick={1.04} />
    {[-1, 1].map((s) => (
      <group key={s} position={[s * 0.45, 0.08, 0.16]}>
        <Flat geo={G.sphere} color={INK} scale={[0.16, 0.2 - hurt * 0.1, 0.03]} />
        <Flat geo={G.box} color={INK} position={[0, 0.27, 0]} rotation={[0, 0, -s * 0.5]} scale={[0.5, 0.1, 0.03]} />
      </group>
    ))}
    <Flat geo={G.box} color={INK} position={[0, -0.33, 0.16]} scale={[0.7 + Math.sin(t * 9) * 0.08, 0.14 + hurt * 0.25, 0.03]} />
    <Flat geo={G.box} color="#d8d2ea" position={[0, -0.66, 0.16]} scale={[1.7, 0.1, 0.02]} />
    <Flat geo={G.box} color="#ff3b4f" position={[-0.02, -0.66, 0.17]} scale={[1.66, 0.07, 0.02]} />
  </group>
);

export const Fight: React.FC<SceneProps> = ({t, f, milo, buf, since}) => {
  const wt = since('win');
  const dead = wt >= EXPLODE;
  const et = wt - EXPLODE;
  const hurt = wt > 0.4 && !dead ? 1 : 0;
  const lunge = Math.pow(Math.max(0, Math.sin(t * 2.3)), 6) * 0.55;
  const bossP: V3 = [0.95 - lunge + (hurt ? Math.sin(f * 2.4) * 0.07 : 0), 2.15 + Math.sin(t * 3) * 0.14, -0.4];
  const scared = milo > 0 ? 1 : 0.2 + lunge;
  const win = dead ? 1 : 0;
  const shake = dead ? Math.max(0, 0.25 - et * 0.5) : 0;
  return (
    <group>
      <Cam pos={[Math.sin(t * 0.5) * 0.25 + Math.sin(f * 2.3) * shake, 1.9 + Math.cos(f * 3.1) * shake, 9.2]} look={[0, 1.75, 0]} fov={46} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[-3, 8, 7]} intensity={2.3} />
      <Floor color="#3b1d5e" />
      {Array.from({length: 13}).map((_, i) => <Flat key={i} geo={g.plane} color="#ff4fa3" position={[0, 0.01, -8 + i * 1.3]} rotation={[-Math.PI / 2, 0, 0]} scale={[60, 0.05, 1]} />)}
      {Array.from({length: 21}).map((_, i) => <Flat key={i} geo={g.plane} color="#ff4fa3" position={[-13 + i * 1.3, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.05, 60, 1]} />)}
      <Guy position={[-1.05, win ? Math.abs(Math.sin(et * 7)) * 0.45 : Math.abs(Math.sin(t * 6)) * 0.07, 0.3]} rotY={-0.3} armFwd={win ? 0 : 1.15 + Math.sin(t * 6) * 0.1} armUp={win}
        swing={win ? 0 : 0.25} fear={win ? 0 : scared} talk={win ? 0.6 : milo} lean={win ? 0 : milo > 0 ? 0.18 : -0.12} />
      <Buffer position={[-1.0, 3.25 + Math.sin(f * 0.13) * 0.07, 0.1]} spin={f * (buf > 0 ? 0.4 : 0.16)} talk={buf} scale={0.9} />
      {!dead && (
        <group position={bossP} rotation={[0, -0.4, Math.sin(t * 2.3) * 0.06 + (hurt ? Math.sin(f * 1.7) * 0.08 : 0)]} scale={1 - hurt * smooth(0.4, EXPLODE, wt) * 0.12}>
          <Boss t={t} hurt={hurt} />
        </group>
      )}
      {wt >= 0 && !dead && Array.from({length: 40}).map((_, i) => {
        const p = (wt - 0.1 - i * 0.034) / 0.42;
        if (p <= 0 || p >= 1) return null;
        const from: V3 = [-0.7, 1.35, 0.3];
        return (
          <group key={i} position={[from[0] + (bossP[0] - from[0]) * p, from[1] + (bossP[1] - from[1]) * p + Math.sin(p * Math.PI) * (0.5 + random(`sa${i}`) * 1.2), 0.3 - p * 0.5 + (random(`sz${i}`) - 0.5) * 0.6]} rotation={[p * 6 + i, p * 4, i]}>
            <Outlined geo={g.shot} color={i % 3 ? '#cfeeff' : '#ffffff'} thick={1.12} />
          </group>
        );
      })}
      {dead && (
        <group position={[0.95, 2.15, -0.4]}>
          {Array.from({length: 44}).map((_, i) => {
            const a = random(`ea${i}`) * Math.PI * 2;
            const sp = 1.5 + random(`es${i}`) * 4.5;
            const up = 2 + random(`eu${i}`) * 6;
            const y = Math.max(-2.05, up * et - 7 * et * et);
            return (
              <group key={i} position={[Math.cos(a) * sp * et, y, Math.sin(a) * sp * et * 0.6]} rotation={[et * 9 + i, et * 7, i]} scale={0.5 + random(`ez${i}`) * 1.3}>
                <Outlined geo={g.shot} color={i % 3 === 0 ? '#ff3b4f' : '#f6f2ff'} thick={1.12} />
              </group>
            );
          })}
          {Array.from({length: 12}).map((_, i) => {
            const a = (i / 12) * Math.PI * 2;
            const r = 0.3 + et * 2.6;
            return <Flat key={i} geo={G.sphere} color={i % 2 ? '#ffd23f' : '#fff3df'} position={[Math.cos(a) * r, Math.sin(a) * r, 0]} scale={(0.35 + et * 0.9)} opacity={Math.max(0, 0.95 - et * 1.3)} />;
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
  return (
    <group>
      <Cam pos={[0.25 + Math.sin(f * 2.3) * k * 0.02, 1.15, 7.4 - t * 0.12]} look={[0.2, 2.0 + k * 0.9, 0]} fov={54 + k * 4} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[-4, 8, 6]} intensity={1.3} />
      <pointLight position={[-1.7, 3.5, 0.6]} color="#fff2c0" intensity={ft < 0 && Math.sin(t * 23) > 0.92 ? 4 : 22} distance={9} />
      <Floor color="#3d4663" />
      {Array.from({length: 7}).map((_, i) => {
        const h = 6 + random(`dh${i}`) * 5;
        const x = -7.5 + i * 2.5;
        return (
          <group key={i} position={[x, 0, -4.5 - random(`dz${i}`)]}>
            <Outlined geo={G.box} color={['#5b6ea8', '#7a5ba8', '#4f8a8b', '#a8685b'][i % 4]} position={[0, h / 2, 0]} scale={[2.3, h, 2]} thick={1.02} />
            {Array.from({length: 10}).map((__, j) => random(`w${i}-${j}`) > 0.35 && (
              <Flat key={j} geo={g.plane} color="#ffe9a8" position={[-0.55 + (j % 2) * 1.1, 1.2 + Math.floor(j / 2) * 1.15, 1.02]} scale={[0.5, 0.6, 1]} />
            ))}
          </group>
        );
      })}
      <Outlined geo={g.pole} color="#2b2f45" position={[-1.7, 1.8, 0.6]} />
      <Flat geo={G.sphere} color="#fff6d0" position={[-1.7, 3.7, 0.6]} scale={0.22} />
      <Guy position={[0.1, 0, 1.2]} rotY={-1.05 + Math.sin(t * 1.3) * 0.35 * (1 - k)} fear={fear} talk={milo} lean={-k * 0.22} headTilt={0.1 + k * 0.55} armFwd={k * 0.5} swing={0.1} />
      <Buffer position={[1.05, 1.75 + Math.sin(f * 0.13) * 0.06 - k * 0.5, 1.3]} spin={f * 0.16} scared={k} scale={0.95} />
      <group position={[1.6 - k * 0.9, 21 - k * 9.6, -2.6]} rotation={[0.35, 0, 0.22 + Math.sin(t * 1.1) * 0.02]}>
        <Outlined geo={g.finger} color="#23252e" thick={1.02} />
        <Flat geo={G.sphere} color="#3a3d4a" position={[0, -6.3, 1.25]} scale={[0.95, 1.2, 0.3]} />
      </group>
    </group>
  );
};

/* ---------- 6. Three doors ---------- */
export const DOOR_COLORS = ['#ff5468', '#3ec5ff', '#9be36b'];
export const Doors: React.FC<SceneProps> = ({t, f}) => (
  <group>
    <Cam pos={[0, 2.7, 8.4 - Math.min(t, 6) * 0.1]} look={[0, 1.1, 0]} fov={42} />
    <ambientLight intensity={0.8} />
    <directionalLight position={[0, 6, 6]} intensity={1.2} />
    <Floor color="#1c1838" />
    {DOOR_COLORS.map((c, i) => (
      <group key={c} position={[(i - 1) * 1.08, 1.0 + Math.sin(t * 1.6 + i * 2) * 0.05, -1.4]}>
        <Flat geo={G.sphere} color={c} position={[0, 0, -0.3]} scale={[0.9, 1.5, 0.02]} opacity={0.3 + Math.sin(t * 3 + i) * 0.08} />
        <Outlined geo={g.door} color={c} thick={1.05} />
        <Flat geo={G.sphere} color="#fff" position={[0.27, -0.05, 0.1]} scale={0.06} />
        <pointLight color={c} intensity={5} distance={4} position={[0, 0, 1]} />
      </group>
    ))}
    <Guy position={[-0.55, 0, 2.2]} scale={0.8} rotY={Math.PI / 2 + Math.sin(t * 1.4) * 0.5} fear={0.3} swing={0.08} />
    <Buffer position={[0.6, 0.95 + Math.sin(f * 0.13) * 0.06, 2.2]} spin={f * 0.16} scale={0.7} />
  </group>
);

export const SCENES3D: Record<string, {C: React.FC<SceneProps>; bg: string}> = {
  bedroom: {C: Bedroom, bg: '#1b1f45'},
  suck: {C: Suck, bg: '#1b1f45'},
  home: {C: Home, bg: 'linear-gradient(#6a3df0, #3ea0ff 55%, #7fe3ff)'},
  fight: {C: Fight, bg: 'linear-gradient(#200a3d, #7a1f6b 58%, #ff4fa3 76%, #3b1d5e 76%)'},
  dark: {C: Dark, bg: 'linear-gradient(#8f9bd0, #c9d2f5)'},
  choice: {C: Doors, bg: 'linear-gradient(#0d0a22, #2a2360)'},
};
