import React from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, random} from 'remotion';
import {BLOCK, BODY} from '../fonts';
import {Buffer, Cam, Guy, INK, Rig} from './kit';

/* Channel art for "You Did This Gang": profile picture (1080 square) and YouTube banner (2560x1440, safe area 1546x423). */

const extrude = (d: number, c = INK) => Array.from({length: d}).map((_, i) => `${i + 1}px ${i + 1}px 0 ${c}`).join(', ');
const title: React.CSSProperties = {fontFamily: BLOCK, color: '#ffd600', WebkitTextStroke: `14px ${INK}`, paintOrder: 'stroke fill', lineHeight: 0.95, letterSpacing: 2};
const BG = 'radial-gradient(90% 90% at 50% 40%, #8a5cff 0%, #5a2de0 55%, #2a0f7a 100%)';
const CHIP = ['#ff5468', '#3ec5ff', '#9be36b'];

export const Avatar: React.FC = () => (
  <AbsoluteFill style={{background: BG}}>
    {Array.from({length: 16}).map((_, i) => (
      <div key={i} style={{position: 'absolute', left: 540, top: 470, width: 1400, height: 90, marginLeft: -700, marginTop: -45, background: i % 2 ? 'rgba(255,255,255,0.07)' : 'transparent', transform: `rotate(${i * 11.25}deg)`}} />
    ))}
    <AbsoluteFill>
      <ThreeCanvas width={1080} height={1080} dpr={2} camera={{fov: 10, near: 0.1, far: 200}}>
        <Cam pos={[0, 1.83, 9.5]} look={[0, 1.83, 0]} fov={10} />
        <Rig key3={[3, 5, 9]} keyI={2.6} amb={0.8} rim="#ffd0ff" rimI={2.2} />
        <Guy position={[0, 0.16, 0]} rotY={-Math.PI / 2 + 0.3} fear={1} headTilt={0.02} armUp={0.8} />
      </ThreeCanvas>
    </AbsoluteFill>
    <div style={{position: 'absolute', left: -100, right: -100, top: 720, height: 600, background: '#2a0f7a', borderTop: `14px solid ${INK}`, transform: 'rotate(-4deg)'}} />
    <div style={{position: 'absolute', left: 0, right: 0, top: 740, textAlign: 'center', transform: 'rotate(-4deg)'}}>
      <div style={{...title, fontSize: 140, textShadow: extrude(14)}}>YOU DID</div>
      <div style={{...title, fontSize: 140, color: '#fff8e1', textShadow: extrude(14)}}>THIS <span style={{color: '#ff5468'}}>GANG</span></div>
    </div>
  </AbsoluteFill>
);

export const Banner: React.FC = () => (
  <AbsoluteFill style={{background: BG}}>
    {Array.from({length: 46}).map((_, i) => {
      const s = 90 + random(`bs${i}`) * 150;
      return <div key={i} style={{position: 'absolute', left: random(`bx${i}`) * 2560 - s / 2, top: random(`by${i}`) * 1440 - s / 2, width: s, height: s, borderRadius: s * 0.26, background: ['#ff5468', '#3ea8ff', '#57d977', '#ffc93f', '#ff8a1f', '#2ed6b0'][i % 6], opacity: 0.22, transform: `rotate(${(random(`br${i}`) - 0.5) * 40}deg)`}} />;
    })}
    <AbsoluteFill>
      <ThreeCanvas width={2560} height={1440} dpr={1.5} camera={{fov: 20, near: 0.1, far: 200}}>
        <Cam pos={[0, 1.3, 26]} look={[0, 1.3, 0]} fov={20} />
        <Rig key3={[3, 6, 9]} keyI={2.6} amb={0.8} rim="#ffd0ff" rimI={2.2} />
        <Guy position={[-4.0, 0.55, 0]} rotY={-Math.PI / 2 + 0.55} fear={1} armUp={0.85} scale={0.75} />
        <Buffer position={[4.0, 1.35, 0]} spin={0.5} scared={1} scale={1.25} />
      </ThreeCanvas>
    </AbsoluteFill>
    <div style={{position: 'absolute', left: 0, right: 0, top: 545, textAlign: 'center'}}>
      <div style={{...title, fontSize: 142, textShadow: extrude(13), transform: 'rotate(-2deg)'}}>YOU DID <span style={{color: '#fff8e1'}}>THIS</span> <span style={{color: '#ff5468'}}>GANG</span></div>
      <div style={{marginTop: 26, fontFamily: BODY, fontWeight: 800, fontSize: 50, color: '#fff'}}>You vote. They suffer.</div>
      <div style={{marginTop: 22, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 18, fontFamily: BODY, fontWeight: 800, fontSize: 40, color: '#fff'}}>
        COMMENT
        {['A', 'B', 'C'].map((k, i) => <span key={k} style={{fontFamily: BLOCK, fontSize: 54, color: '#fff', background: CHIP[i], border: `6px solid ${INK}`, borderRadius: 16, padding: '0 22px', boxShadow: `5px 5px 0 ${INK}`}}>{k}</span>)}
        TO DECIDE
      </div>
    </div>
  </AbsoluteFill>
);

/** Wordmark logo: the name inside a comment bubble. Transparent background unless `bg` is set. */
export const Logo: React.FC<{bg?: boolean}> = ({bg}) => (
  <AbsoluteFill style={{background: bg ? BG : 'transparent', alignItems: 'center', justifyContent: 'center'}}>
    <div style={{position: 'relative', transform: 'rotate(-4deg)', marginTop: -70}}>
      <div style={{position: 'absolute', left: 150, bottom: -92, width: 0, height: 0, borderLeft: `70px solid transparent`, borderRight: `70px solid transparent`, borderTop: `130px solid ${INK}`, transform: 'skewX(-24deg)'}} />
      <div style={{background: '#ffd600', border: `22px solid ${INK}`, borderRadius: 90, boxShadow: `18px 18px 0 ${INK}`, padding: '34px 80px 26px', textAlign: 'center'}}>
        <div style={{fontFamily: BLOCK, fontSize: 250, lineHeight: 0.98, color: INK, letterSpacing: 2}}>YOU DID</div>
        <div style={{fontFamily: BLOCK, fontSize: 200, lineHeight: 1.08, color: '#fff8e1', WebkitTextStroke: `20px ${INK}`, paintOrder: 'stroke fill', textShadow: extrude(14), letterSpacing: 6, whiteSpace: 'nowrap'}}>THIS <span style={{color: '#ff5468'}}>GANG</span></div>
      </div>
      <div style={{position: 'absolute', left: 166, bottom: -62, width: 0, height: 0, borderLeft: `46px solid transparent`, borderRight: `46px solid transparent`, borderTop: `88px solid #ffd600`, transform: 'skewX(-24deg)'}} />
      <div style={{position: 'absolute', right: 20, bottom: -105, display: 'flex', gap: 18}}>
        {['A', 'B', 'C'].map((k, i) => <span key={k} style={{fontFamily: BLOCK, fontSize: 100, lineHeight: 1.25, color: '#fff', background: CHIP[i], border: `12px solid ${INK}`, borderRadius: 30, padding: '0 34px', boxShadow: `9px 9px 0 ${INK}`, transform: `rotate(${(i - 1) * 6}deg)`}}>{k}</span>)}
      </div>
    </div>
  </AbsoluteFill>
);
