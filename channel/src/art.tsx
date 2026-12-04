import React from 'react';
import {DISPLAY} from './fonts';

export const INK = '#14121c';
const SW = 13;
const line = {stroke: INK, strokeWidth: SW, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none'};

type Mood = 'sleep' | 'calm' | 'panic';

/** Gary: stick figure with an orange beanie. Origin is between his feet. */
export const Gary: React.FC<{x: number; y: number; s?: number; mood?: Mood; mouth?: number; phones?: boolean; armsUp?: number; lookX?: number; bob?: number}> = ({
  x, y, s = 1, mood = 'calm', mouth = 0, phones = false, armsUp = 0, lookX = 0, bob = 0,
}) => {
  const hy = -355 + bob;
  const hand = -150 - armsUp * 200;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d={`M0 ${-250 + bob} L0 -110 M0 -110 L-58 0 M0 -110 L58 0`} {...line} />
      <path d={`M0 ${-215 + bob} L-95 ${hand} M0 ${-215 + bob} L95 ${hand}`} {...line} />
      <Head y={hy} mood={mood} mouth={mouth} phones={phones} lookX={lookX} />
    </g>
  );
};

export const Head: React.FC<{y?: number; mood?: Mood; mouth?: number; phones?: boolean; lookX?: number}> = ({y = 0, mood = 'calm', mouth = 0, phones = false, lookX = 0}) => (
  <g transform={`translate(0 ${y})`}>
    <circle r={100} fill="#fff7ea" stroke={INK} strokeWidth={SW} />
    <path d="M-100 -12 A100 100 0 0 1 100 -12 Q0 -46 -100 -12Z" fill="#ff8a1f" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
    <circle cy={-108} r={20} fill="#ff8a1f" stroke={INK} strokeWidth={10} />
    {mood === 'sleep' && <path d="M-58 14 Q-38 32 -18 14 M18 14 Q38 32 58 14" {...line} strokeWidth={10} />}
    {mood === 'calm' && (
      <g fill={INK}>
        <circle cx={-36 + lookX} cy={14} r={13} />
        <circle cx={36 + lookX} cy={14} r={13} />
      </g>
    )}
    {mood === 'panic' && (
      <g>
        <circle cx={-38} cy={10} r={30} fill="#fff" stroke={INK} strokeWidth={8} />
        <circle cx={38} cy={10} r={30} fill="#fff" stroke={INK} strokeWidth={8} />
        <circle cx={-38 + lookX} cy={10} r={9} fill={INK} />
        <circle cx={38 + lookX} cy={10} r={9} fill={INK} />
        <path d="M-72 -34 L-22 -28 M72 -34 L22 -28" {...line} strokeWidth={9} />
      </g>
    )}
    {mood === 'sleep' ? (
      <ellipse cy={58} rx={10} ry={8} fill={INK} />
    ) : (
      <ellipse cy={60} rx={mood === 'panic' ? 26 : 22} ry={5 + mouth * 24 + (mood === 'panic' ? 8 : 0)} fill={INK} />
    )}
    {phones && (
      <g>
        <path d="M-112 6 A112 118 0 0 1 112 6" fill="none" stroke="#3ec5ff" strokeWidth={20} strokeLinecap="round" />
        <rect x={-136} y={-22} width={40} height={86} rx={18} fill="#3ec5ff" stroke={INK} strokeWidth={10} />
        <rect x={96} y={-22} width={40} height={86} rx={18} fill="#3ec5ff" stroke={INK} strokeWidth={10} />
      </g>
    )}
  </g>
);

/** A zombie stick figure. `polite` adds the bow tie and the pamphlet. */
export const Zombie: React.FC<{x: number; y: number; s?: number; mouth?: number; polite?: boolean; wave?: number; lean?: number; flat?: boolean}> = ({
  x, y, s = 1, mouth = 0, polite = false, wave = 0, lean = 0, flat = false,
}) => {
  const skin = flat ? '#0d0a12' : '#93d66b';
  const ink = flat ? '#0d0a12' : INK;
  const l = {...line, stroke: ink};
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) rotate(${lean})`}>
      <path d="M0 -250 L0 -110 M0 -110 L-58 0 M0 -110 L58 0" {...l} />
      {polite ? (
        <>
          <path d={`M0 -215 L110 ${-300 - wave * 40} L${128 + wave * 34} ${-390 - wave * 10}`} {...l} />
          <path d="M0 -215 L-100 -160" {...l} />
          <g transform="translate(-150 -180) rotate(-8)">
            <rect x={-62} y={-80} width={124} height={160} rx={8} fill="#fff" stroke={ink} strokeWidth={9} />
            <text y={-22} textAnchor="middle" fontFamily={DISPLAY} fontSize={34} fill="#e2334d">BRAINS?</text>
            <path d="M-36 4 H36 M-36 26 H36 M-36 48 H14" stroke="#b9b4c6" strokeWidth={7} strokeLinecap="round" />
          </g>
        </>
      ) : (
        <path d="M0 -215 L120 -235 M0 -200 L118 -190" {...l} />
      )}
      <g transform="translate(0 -355)">
        <circle r={100} fill={skin} stroke={ink} strokeWidth={SW} />
        {!flat && (
          <>
            <path d="M-70 -72 L-48 -96 L-30 -74 L-8 -100 L14 -76 L40 -98 L62 -70" {...l} strokeWidth={9} />
            <circle cx={-38} cy={-2} r={32} fill="#fffbd1" stroke={ink} strokeWidth={8} />
            <circle cx={-34} cy={2} r={8} fill={ink} />
            <circle cx={42} cy={4} r={20} fill="#fffbd1" stroke={ink} strokeWidth={8} />
            <circle cx={44} cy={6} r={5} fill={ink} />
            <path d={`M-40 52 Q0 ${70 + mouth * 34} 40 52 Q0 ${58 - mouth * 6} -40 52Z`} fill={ink} stroke={ink} strokeWidth={8} strokeLinejoin="round" />
            <path d="M-18 54 v12 M2 56 v12 M22 54 v12" stroke="#fffbd1" strokeWidth={8} />
            <path d="M58 -40 q14 16 -2 30" {...l} strokeWidth={7} stroke="#5d9c3f" />
          </>
        )}
      </g>
      {polite && (
        <g transform="translate(0 -244)">
          <path d="M0 0 L-44 -24 L-44 24Z M0 0 L44 -24 L44 24Z" fill="#e2334d" stroke={ink} strokeWidth={9} strokeLinejoin="round" />
          <circle r={11} fill="#e2334d" stroke={ink} strokeWidth={8} />
        </g>
      )}
    </g>
  );
};

/** Kevin the robot vacuum, with a kitchen knife taped on top. Origin is the centre of the disc. */
export const Kevin: React.FC<{x: number; y: number; s?: number; glow?: number; tilt?: number}> = ({x, y, s = 1, glow = 1, tilt = 0}) => (
  <g transform={`translate(${x} ${y}) scale(${s}) rotate(${tilt})`}>
    <ellipse cy={30} rx={150} ry={46} fill="#0b0a10" opacity={0.45} />
    <ellipse cy={18} rx={140} ry={52} fill="#23212e" stroke={INK} strokeWidth={11} />
    <ellipse rx={140} ry={52} fill="#5d6072" stroke={INK} strokeWidth={11} />
    <ellipse cy={-4} rx={96} ry={30} fill="#787c91" />
    <g transform="translate(-10 -34) rotate(-14)">
      <path d="M-20 -8 L150 -22 L176 -2 L-20 14Z" fill="#e9edf5" stroke={INK} strokeWidth={8} strokeLinejoin="round" />
      <rect x={-104} y={-14} width={90} height={32} rx={10} fill="#7b4a2a" stroke={INK} strokeWidth={8} />
      <rect x={-76} y={-24} width={24} height={52} fill="#d9d2b0" stroke={INK} strokeWidth={6} />
      <rect x={10} y={-22} width={24} height={46} fill="#d9d2b0" stroke={INK} strokeWidth={6} />
    </g>
    <circle cx={-78} cy={22} r={30} fill="#ff2b3a" opacity={0.35 * glow} />
    <circle cx={-78} cy={22} r={15} fill="#ff2b3a" stroke={INK} strokeWidth={7} />
    <circle cx={-82} cy={18} r={4} fill="#fff" opacity={glow} />
  </g>
);

/** Rubber-stamp style label. */
export const Stamp: React.FC<{x: number; y: number; text: string; size?: number; color?: string; bg?: string; rot?: number; scale?: number}> = ({
  x, y, text, size = 96, color = '#14121c', bg = '#ffd23f', rot = -4, scale = 1,
}) => {
  const w = text.length * size * 0.5 + 70;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
      <rect x={-w / 2 + 8} y={-size * 0.62 + 10} width={w} height={size * 1.24} rx={18} fill={INK} />
      <rect x={-w / 2} y={-size * 0.62} width={w} height={size * 1.24} rx={18} fill={bg} stroke={INK} strokeWidth={9} />
      <text y={size * 0.34} textAnchor="middle" fontFamily={DISPLAY} fontSize={size} fill={color} letterSpacing={2}>{text}</text>
    </g>
  );
};
