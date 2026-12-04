import React from 'react';
import {interpolate, spring, useCurrentFrame} from 'remotion';
import {Gary, Head, INK, Kevin, Stamp, Zombie} from './art';
import {DISPLAY} from './fonts';
import {FPS, useMouth, useStage} from './timeline';

const W = 1080;
const H = 1920;
const pop = (frame: number, at: number) => spring({frame: frame - at, fps: FPS, config: {damping: 11, stiffness: 170, mass: 0.7}});
const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};
const Svg: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{position: 'absolute', inset: 0}}>{children}</svg>
);
export type SceneProps = {dur: number};

/** Burning skyline used behind windows, streets and doorways. */
const Apocalypse: React.FC<{frame: number; ground?: number}> = ({frame, ground = 1300}) => {
  const flash = Math.max(0, Math.sin(frame / 9)) ** 10;
  return (
    <g>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b0f2e" />
          <stop offset="0.55" stopColor="#e2452b" />
          <stop offset="1" stopColor="#ffb02e" />
        </linearGradient>
      </defs>
      <rect width={W} height={ground} fill="url(#sky)" />
      <circle cx={760} cy={ground - 330} r={150} fill="#ffe08a" opacity={0.85} />
      <rect width={W} height={ground} fill="#fff" opacity={flash * 0.5} />
      {[0, 150, 290, 470, 640, 800, 940].map((bx, i) => {
        const bh = 260 + ((i * 97) % 240);
        return (
          <g key={i}>
            <rect x={bx} y={ground - bh} width={130 + (i % 3) * 30} height={bh} fill="#150a14" />
            {[0, 1, 2].map((k) => (
              <rect key={k} x={bx + 24 + k * 34} y={ground - bh + 40 + ((i + k) % 3) * 60} width={18} height={26} fill="#ffb02e" opacity={0.3 + 0.7 * Math.abs(Math.sin(frame / 6 + i * 2 + k))} />
            ))}
            {i % 2 === 0 && <path d={`M${bx + 50} ${ground - bh} q20 ${-60 - 20 * Math.sin(frame / 4 + i)} 40 0Z`} fill="#ffd23f" />}
          </g>
        );
      })}
    </g>
  );
};

const Bed: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const stamp = pop(f, 6);
  const cloud = interpolate(f, [0, 90], [0, 1], clamp);
  return (
    <Svg>
      <rect width={W} height={H} fill="#1c2146" />
      <rect y={1180} width={W} height={H - 1180} fill="#11142c" />
      {/* window with the end of the world in it */}
      <g transform="translate(560 330)">
        <svg x={0} y={0} width={420} height={500} viewBox="0 500 1080 1286" preserveAspectRatio="xMidYMid slice">
          <Apocalypse frame={f} ground={1786} />
          <g transform={`translate(300 ${1500 - cloud * 420})`}>
            <rect x={-40} y={0} width={80} height={500} fill="#3a2330" />
            <ellipse rx={230} ry={120} fill="#3a2330" />
            <ellipse cx={-90} cy={-30} rx={110} ry={70} fill="#ff8a1f" />
          </g>
        </svg>
        <rect width={420} height={500} fill="none" stroke="#f3e9d2" strokeWidth={26} />
        <path d="M210 0 V500 M0 250 H420" stroke="#f3e9d2" strokeWidth={16} />
        <svg x={0} y={0} width={420} height={500} viewBox="0 0 420 500">
          <Zombie x={interpolate(f, [20, 140], [-80, 520])} y={640} s={0.9} flat />
        </svg>
      </g>
      {/* poster */}
      <g transform="translate(110 420) rotate(-3)">
        <rect width={330} height={230} rx={10} fill="#f3e9d2" stroke={INK} strokeWidth={9} />
        <text x={165} y={95} textAnchor="middle" fontFamily={DISPLAY} fontSize={62} fill="#e2334d">LIVE LAUGH</text>
        <text x={165} y={175} textAnchor="middle" fontFamily={DISPLAY} fontSize={84} fill={INK}>NAP</text>
      </g>
      {/* bed */}
      <rect x={90} y={1010} width={900} height={190} rx={26} fill="#f3e9d2" stroke={INK} strokeWidth={12} />
      <rect x={60} y={900} width={70} height={330} rx={16} fill="#7b4a2a" stroke={INK} strokeWidth={12} />
      <rect x={950} y={980} width={70} height={250} rx={16} fill="#7b4a2a" stroke={INK} strokeWidth={12} />
      <rect x={150} y={940} width={250} height={110} rx={40} fill="#fff" stroke={INK} strokeWidth={12} />
      <g transform={`translate(300 ${960 + Math.sin(f / 14) * 5}) rotate(-78)`}>
        <Head mood="sleep" phones />
      </g>
      <path d={`M380 1010 Q660 ${930 + Math.sin(f / 14) * 10} 990 1010 V1200 H380Z`} fill="#3e7bff" stroke={INK} strokeWidth={12} strokeLinejoin="round" />
      {[0, 1, 2].map((i) => {
        const p = ((f + i * 22) % 66) / 66;
        return (
          <text key={i} x={430 + p * 110} y={900 - p * 190} fontFamily={DISPLAY} fontSize={50 + p * 60} fill="#fff" opacity={1 - p}>Z</text>
        );
      })}
      <Stamp x={320} y={750} text="THIS IS GARY" size={92} scale={stamp} />
    </Svg>
  );
};

const Street: React.FC<SceneProps> = ({dur}) => {
  const f = useCurrentFrame();
  const inset = pop(f, dur * 0.52);
  const bob = Math.sin(f / 3.2) * 9;
  return (
    <Svg>
      <Apocalypse frame={f} ground={1180} />
      <rect y={1180} width={W} height={H - 1180} fill="#1d1420" />
      <path d="M0 1320 H1080" stroke="#ffd23f" strokeWidth={14} strokeDasharray="90 70" strokeDashoffset={-f * 2} opacity={0.6} />
      {[0, 1, 2, 3].map((i) => (
        <Zombie key={i} x={((f * (2.2 + i * 0.5) + i * 320) % 1400) - 160} y={1250 + (i % 2) * 70} s={0.62 + (i % 2) * 0.12} lean={Math.sin(f / 5 + i) * 7} />
      ))}
      <Stamp x={540} y={420} text="3 DAYS AGO" size={110} scale={pop(f, 2)} bg="#fff" />
      <g transform={`translate(${interpolate(inset, [0, 1], [-420, 270])} 900)`}>
        <circle r={236} fill={INK} />
        <circle r={220} fill="#3e7bff" stroke="#fff" strokeWidth={12} />
        <g transform={`translate(0 ${20 + bob}) rotate(${Math.sin(f / 6.4) * 6})`}>
          <Head mood="sleep" phones />
        </g>
        {[0, 1].map((i) => {
          const p = ((f + i * 20) % 40) / 40;
          return (
            <g key={i} transform={`translate(${150 + i * 60} ${-110 - p * 110})`} opacity={1 - p}>
              <ellipse cx={0} cy={0} rx={18} ry={13} fill="#fff" />
              <path d="M16 0 V-58 l26 12" stroke="#fff" strokeWidth={9} fill="none" strokeLinecap="round" />
            </g>
          );
        })}
      </g>
    </Svg>
  );
};

const ICONS: Record<string, React.ReactNode> = {
  heli: (
    <g>
      <path d="M-70 -52 H70 M0 -52 V-30" stroke={INK} strokeWidth={10} strokeLinecap="round" />
      <ellipse cx={-6} cy={4} rx={58} ry={36} fill="#ffd23f" stroke={INK} strokeWidth={10} />
      <path d="M48 0 H92 l10 -26" stroke={INK} strokeWidth={10} fill="none" strokeLinecap="round" />
      <path d="M-40 -6 q14 -18 36 -18 v20Z" fill="#9be7ff" stroke={INK} strokeWidth={7} />
      <path d="M-50 54 H42" stroke={INK} strokeWidth={10} strokeLinecap="round" />
    </g>
  ),
  pizza: (
    <g>
      <path d="M-70 30 A70 70 0 0 1 70 30Z" fill="#ffc94a" stroke={INK} strokeWidth={10} strokeLinejoin="round" />
      <path d="M-70 30 A70 70 0 0 1 70 30" fill="none" stroke="#c97a2b" strokeWidth={16} />
      {[[-30, 4], [10, -16], [34, 12]].map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={11} fill="#e2334d" />)}
    </g>
  ),
  zero: <text y={46} textAnchor="middle" fontFamily={DISPLAY} fontSize={150} fill="#e2334d" stroke={INK} strokeWidth={6}>0</text>,
  kevin: <Kevin x={0} y={0} s={0.5} />,
  door: (
    <g>
      <rect x={-40} y={-66} width={80} height={132} rx={6} fill="#7b4a2a" stroke={INK} strokeWidth={10} />
      <circle cx={20} cy={4} r={9} fill="#ffd23f" stroke={INK} strokeWidth={5} />
    </g>
  ),
  fridge: (
    <g>
      <rect x={-42} y={-70} width={84} height={140} rx={12} fill="#e9edf5" stroke={INK} strokeWidth={10} />
      <path d="M-42 -16 H42 M-22 -50 V-32 M-22 2 V34" stroke={INK} strokeWidth={9} strokeLinecap="round" />
    </g>
  ),
};
export const Icon: React.FC<{name: string}> = ({name}) => <>{ICONS[name]}</>;

const Inventory: React.FC<SceneProps> = ({dur}) => {
  const f = useCurrentFrame();
  const items = [
    {at: 0.03, icon: 'heli', label: 'RESCUE HELICOPTER', value: 'IN 30 DAYS', color: '#ffd23f'},
    {at: 0.42, icon: 'pizza', label: 'FOOD', value: 'HALF A PIZZA', color: '#ff8a1f'},
    {at: 0.61, icon: 'zero', label: 'SURVIVAL SKILLS', value: 'ZERO', color: '#ff5468'},
    {at: 0.76, icon: 'kevin', label: 'ROBOT VACUUM', value: 'KEVIN', color: '#9be36b'},
  ];
  return (
    <Svg>
      <rect width={W} height={H} fill="#161330" />
      {Array.from({length: 14}).map((_, i) => <path key={i} d={`M0 ${i * 150 + ((f * 1.5) % 150)} H1080`} stroke="#2a2552" strokeWidth={4} />)}
      {Array.from({length: 8}).map((_, i) => <path key={i} d={`M${i * 150 + 15} 0 V1920`} stroke="#2a2552" strokeWidth={4} />)}
      <text x={540} y={420} textAnchor="middle" fontFamily={DISPLAY} fontSize={104} fill="#fff" stroke={INK} strokeWidth={5}>GARY'S INVENTORY</text>
      {items.map((it, i) => {
        const s = pop(f, it.at * dur);
        return (
          <g key={i} transform={`translate(${interpolate(s, [0, 1], [1300, 540])} ${570 + i * 196}) rotate(${(1 - s) * 8})`}>
            <rect x={-452} y={-76} width={920} height={172} rx={30} fill={INK} />
            <rect x={-460} y={-84} width={920} height={172} rx={30} fill="#f3e9d2" stroke={INK} strokeWidth={10} />
            <rect x={-460} y={-84} width={200} height={172} rx={30} fill={it.color} stroke={INK} strokeWidth={10} />
            <g transform="translate(-360 0)"><Icon name={it.icon} /></g>
            <text x={-230} y={-20} fontFamily={DISPLAY} fontSize={44} fill="#6b6480" letterSpacing={2}>{it.label}</text>
            <text x={-230} y={58} fontFamily={DISPLAY} fontSize={82} fill={INK}>{it.value}</text>
          </g>
        );
      })}
    </Svg>
  );
};

const KevinScene: React.FC<SceneProps> = ({dur}) => {
  const f = useCurrentFrame();
  const x = 540 + Math.sin(f / 16) * 170;
  const brains = pop(f, dur * 0.5);
  return (
    <Svg>
      <rect width={W} height={H} fill="#08070d" />
      <path d="M540 -100 L-60 1300 H1140Z" fill="#fff3c4" opacity={0.13} />
      <ellipse cx={540} cy={1120} rx={520} ry={150} fill="#2a2433" />
      <Kevin x={x} y={1060} s={2.3} glow={0.5 + 0.5 * Math.abs(Math.sin(f / 5))} tilt={Math.sin(f / 16) * 3} />
      <Stamp x={540} y={470} text="KEVIN" size={170} bg="#ff2b3a" color="#fff" scale={pop(f, 3)} rot={-3} />
      <Stamp x={540} y={700} text="THE BRAINS" size={86} scale={brains} rot={3} />
    </Svg>
  );
};

const Interior: React.FC<{children: React.ReactNode}> = ({children}) => (
  <>
    <rect width={W} height={H} fill="#2b2f5c" />
    {Array.from({length: 9}).map((_, i) => <path key={i} d={`M${i * 135} 0 V1240`} stroke="#333869" strokeWidth={26} />)}
    <rect y={1240} width={W} height={H - 1240} fill="#6b4630" />
    <path d="M0 1240 H1080" stroke={INK} strokeWidth={12} />
    {children}
  </>
);

const Room: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const {line} = useStage();
  const mouth = useMouth('gary');
  const knocking = line?.sfx === 'knock';
  const shake = knocking ? Math.sin(f * 2.4) * 7 : 0;
  return (
    <Svg>
      <Interior>
        <g transform={`translate(${760 + shake} 600)`}>
          <rect x={-18} y={-18} width={276} height={676} fill="#f3e9d2" stroke={INK} strokeWidth={12} />
          <rect width={240} height={640} fill="#8a5a36" stroke={INK} strokeWidth={10} />
          <rect x={30} y={40} width={180} height={230} rx={8} fill="#7b4a2a" stroke={INK} strokeWidth={7} />
          <rect x={30} y={320} width={180} height={270} rx={8} fill="#7b4a2a" stroke={INK} strokeWidth={7} />
          <circle cx={36} cy={330} r={15} fill="#ffd23f" stroke={INK} strokeWidth={7} />
        </g>
        <Kevin x={560} y={1262} s={0.95} glow={0.6 + 0.4 * Math.sin(f / 4)} />
        <Gary x={270} y={1300} s={1.4} mood="panic" mouth={mouth} armsUp={knocking ? 1 : 0.35 + mouth * 0.3} lookX={knocking ? 10 : 0} bob={Math.sin(f / 2.2) * (knocking ? 6 : 3)} />
        {knocking && <Stamp x={610} y={470} text="KNOCK KNOCK" size={104} bg="#fff" scale={1 + Math.abs(Math.sin(f * 0.7)) * 0.12} rot={Math.sin(f) * 3 - 4} />}
      </Interior>
    </Svg>
  );
};

/** The zombie in the doorway. Also reused, dimmed, behind the vote screen. */
export const Doorway: React.FC<{frame: number}> = ({frame}) => {
  const mouth = useMouth('zombie');
  const enter = pop(frame, 2);
  return (
    <Svg>
      <Interior>
        <g transform="translate(250 320)">
          <svg width={580} height={920} viewBox="250 380 580 920">
            <Apocalypse frame={frame} ground={1300} />
          </svg>
          <rect width={580} height={920} fill="none" stroke="#f3e9d2" strokeWidth={34} />
          <rect x={-17} y={-17} width={614} height={954} fill="none" stroke={INK} strokeWidth={10} />
        </g>
        <path d="M830 320 L1010 250 V1330 L830 1240Z" fill="#8a5a36" stroke={INK} strokeWidth={12} strokeLinejoin="round" />
        <Zombie x={540} y={interpolate(enter, [0, 1], [1700, 1300])} s={1.75} polite mouth={mouth} wave={Math.sin(frame / 5)} lean={Math.sin(frame / 12) * 2.5} />
      </Interior>
    </Svg>
  );
};

const Door: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  return (
    <>
      <Doorway frame={f} />
      <Svg><Stamp x={720} y={420} text="WEIRDLY POLITE" size={70} bg="#9be36b" scale={pop(f, 26)} rot={5} /></Svg>
    </>
  );
};

export const SCENES: Record<string, React.FC<SceneProps>> = {bed: Bed, street: Street, inventory: Inventory, kevin: KevinScene, room: Room, door: Door};
