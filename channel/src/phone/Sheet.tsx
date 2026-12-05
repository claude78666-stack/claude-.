import React from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill} from 'remotion';
import {BLOCK, BODY} from '../fonts';
import {Buffer, Cam, Guy, INK, Rig} from './kit';

/* Character sheet for Milo and Buffer: turnaround, expressions, palette. Used as the reference image for AI video tools. */

const SW: [string, string][] = [['#ffcfa6', 'skin'], ['#3b2416', 'hair'], ['#f47b20', 'hoodie'], ['#fff6e8', 'drawstrings'], ['#34406b', 'jeans'], ['#e23d4b', 'sneakers'], ['#fffaf2', 'soles']];
const label: React.CSSProperties = {position: 'absolute', fontFamily: BODY, fontWeight: 800, fontSize: 24, color: INK, textAlign: 'center', width: 220};
const VIEWS: [string, number][] = [['FRONT', -Math.PI / 2], ['3/4', -Math.PI / 4], ['SIDE', 0], ['BACK', Math.PI / 2]];
const FACES: [string, object][] = [['NEUTRAL', {}], ['SLEEPY', {sleepy: 1}], ['SCARED', {fear: 1}], ['HAPPY', {happy: 1, talk: 0.5}]];

export const Sheet: React.FC = () => (
  <AbsoluteFill style={{background: '#f1ede4'}}>
    <div style={{position: 'absolute', top: 26, left: 50, fontFamily: BLOCK, fontSize: 64, color: INK}}>MILO <span style={{fontFamily: BODY, fontSize: 26, fontWeight: 800}}>— character sheet · Stuck In My Phone</span></div>
    {/* turnaround */}
    <div style={{position: 'absolute', top: 110, left: 30, width: 1180, height: 640}}>
      <ThreeCanvas width={1180} height={640} shadows dpr={2} camera={{fov: 8, near: 0.1, far: 200}}>
        <Cam pos={[0, 1.25, 24]} look={[0, 1.22, 0]} fov={8} />
        <Rig key3={[3, 7, 9]} keyI={2.4} amb={0.85} fillI={0.8} rimI={1.0} />
        {VIEWS.map(([, r], i) => <Guy key={i} position={[(i - 1.5) * 1.42, 0, 0]} rotY={r} />)}
      </ThreeCanvas>
      {VIEWS.map(([n], i) => <div key={n} style={{...label, left: 590 + (i - 1.5) * 270 - 110, top: 612}}>{n}</div>)}
    </div>
    {/* expressions */}
    <div style={{position: 'absolute', top: 770, left: 30, width: 1180, height: 290}}>
      <ThreeCanvas width={1180} height={290} dpr={2} camera={{fov: 3.9, near: 0.1, far: 200}}>
        <Cam pos={[0, 1.8, 18]} look={[0, 1.8, 0]} fov={3.9} />
        <Rig key3={[3, 5, 9]} keyI={2.4} amb={0.85} fillI={0.8} rimI={1.0} />
        {FACES.map(([, p], i) => <Guy key={i} position={[(i - 1.5) * 1.2, 0, 0]} rotY={-Math.PI / 2 + 0.45} {...p} />)}
      </ThreeCanvas>
      {FACES.map(([n], i) => <div key={n} style={{...label, left: 590 + (i - 1.5) * 290 - 110, top: 256}}>{n}</div>)}
    </div>
    {/* Buffer */}
    <div style={{position: 'absolute', top: 110, left: 1240, width: 640, height: 330, background: '#2a2f5a', borderRadius: 24, overflow: 'hidden'}}>
      <ThreeCanvas width={640} height={330} dpr={2} camera={{fov: 12, near: 0.1, far: 200}}>
        <Cam pos={[0, 0, 13]} look={[0, 0, 0]} fov={12} />
        <Rig amb={0.8} />
        <Buffer position={[-1.1, 0, 0]} spin={0.4} />
        <Buffer position={[1.1, 0, 0]} spin={1.2} scared={1} />
      </ThreeCanvas>
      <div style={{position: 'absolute', top: 12, left: 20, fontFamily: BLOCK, fontSize: 40, color: '#fff'}}>BUFFER</div>
      <div style={{...label, color: '#fff', left: 56, top: 290}}>CALM</div>
      <div style={{...label, color: '#fff', left: 364, top: 290}}>SCARED</div>
    </div>
    {/* palette and notes */}
    <div style={{position: 'absolute', top: 460, left: 1240, width: 640, display: 'flex', flexWrap: 'wrap', gap: 12}}>
      {SW.map(([c, n]) => (
        <div key={n} style={{width: 148, fontFamily: BODY, fontWeight: 800, fontSize: 18, color: INK}}>
          <div style={{height: 56, background: c, borderRadius: 12, border: `3px solid ${INK}`}} />
          {n} {c}
        </div>
      ))}
    </div>
    <div style={{position: 'absolute', top: 690, left: 1240, width: 640, fontFamily: BODY, fontWeight: 800, fontSize: 22, lineHeight: 1.45, color: INK}}>
      MILO — early 20s, about 3.5 heads tall, big round head.<br />
      Messy dark-brown hair with a tuft on top. Big round eyes, brown irises, dark eye bags, pink cheeks.<br />
      Plain orange pullover hoodie: hood down, two white drawstrings, front pocket. No logo, no print.<br />
      Navy jeans. Red sneakers with white soles. No glasses, no hat, no beard.<br />
      BUFFER — floating ring of 8 glowing dots (cyan to white) around a small round white face. No body, no limbs. About the size of Milo's head.
    </div>
  </AbsoluteFill>
);
