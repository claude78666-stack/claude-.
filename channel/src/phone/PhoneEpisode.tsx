import React from 'react';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, random, spring, staticFile, useCurrentFrame} from 'remotion';
import {BLOCK, BODY, DISPLAY} from '../fonts';
import {FPS, Timeline} from '../timeline';
import {INK, clamp01} from './kit';
import {DOOR_COLORS, EXPLODE, SCENES3D} from './scenes3d';

export type PhoneLine = {speaker: string; scene: string; text: string; show?: string};
export type PhoneEp = {id: string; series: string; episode: number; question: string; choices: {key: string; text: string}[]; lines: PhoneLine[]};

const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};
const pop = (frame: number, at: number) => spring({frame: frame - at, fps: FPS, config: {damping: 11, stiffness: 180, mass: 0.7}});
const COLOR: Record<string, string> = {narrator: '#ffffff', milo: '#ffb347', buffer: '#7fe9ff'};
const pill: React.CSSProperties = {fontFamily: DISPLAY, color: INK, border: `8px solid ${INK}`, borderRadius: 24, boxShadow: `8px 8px 0 ${INK}`, lineHeight: 1};

const chunk = (text: string): string[] => {
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of text.split(/\s+/)) {
    cur.push(w);
    const joined = cur.join(' ');
    if (cur.length >= 3 || joined.length >= 15 || /[.!?,:—]$/.test(w)) {
      out.push(joined);
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
};

const HOT = ['#ffd600', '#aeea00', '#ff5252', '#40c4ff'];
const extrude = (d: number) => Array.from({length: d}).map((_, i) => `${i + 1}px ${i + 1}px 0 ${INK}`).join(', ');

/** Block captions: each word pops in on its own, the last word of every group is highlighted. */
const Captions: React.FC<{frame: number; line: Timeline['lines'][number] | null; y: number}> = ({frame, line, y}) => {
  if (!line) return null;
  const chunks = chunk(line.text);
  const weights = chunks.map((c) => c.length + 4);
  const total = weights.reduce((a, b) => a + b, 0);
  const p = ((frame - line.start) / (line.end - line.start)) * total;
  let acc = 0, idx = chunks.length - 1, startP = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (p < acc + weights[i]) {
      idx = i;
      startP = acc;
      break;
    }
    acc += weights[i];
    startP = acc;
  }
  const span = (weights[idx] / total) * (line.end - line.start);
  const chunkStart = line.start + (startP / total) * (line.end - line.start);
  const words = chunks[idx].split(' ');
  const hot = line.speaker === 'narrator' ? HOT[(line.index + idx) % HOT.length] : COLOR[line.speaker];
  return (
    <div style={{position: 'absolute', top: y, left: 50, right: 50, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 38px', transform: `rotate(${idx % 2 ? 2 : -2}deg)`}}>
      {words.map((w, i) => {
        const at = chunkStart + (i / words.length) * span * 0.7;
        const s = spring({frame: frame - at, fps: FPS, config: {damping: 9, stiffness: 320, mass: 0.45}});
        if (frame < at) return <span key={i} style={{fontFamily: BLOCK, fontSize: 118, opacity: 0}}>{w}</span>;
        const last = i === words.length - 1;
        return (
          <span key={i} style={{display: 'inline-block', fontFamily: BLOCK, fontSize: 118, lineHeight: 1.12, letterSpacing: 1, textTransform: 'uppercase', color: last ? hot : '#fff8e1', WebkitTextStroke: `10px ${INK}`, paintOrder: 'stroke fill', textShadow: extrude(12), transform: `scale(${0.5 + 0.5 * s}) translateY(${(1 - s) * 30}px)`}}>
            {w}
          </span>
        );
      })}
    </div>
  );
};

/** Quick digital glitch on every cut, like a screen changing channel. */
const Glitch: React.FC<{local: number; seed: number}> = ({local, seed}) => {
  if (local >= 5) return null;
  return (
    <AbsoluteFill>
      {Array.from({length: 9}).map((_, i) => {
        const top = random(`g${seed}-${local}-${i}`) * 1920;
        return <div key={i} style={{position: 'absolute', left: 0, right: 0, top, height: 20 + random(`h${seed}-${local}-${i}`) * 110, background: ['#40c4ff', '#ff4081', '#ffffff'][i % 3], opacity: 0.55 * (1 - local / 5), mixBlendMode: 'screen', transform: `translateX(${(random(`x${seed}-${local}-${i}`) - 0.5) * 240}px)`}} />;
      })}
    </AbsoluteFill>
  );
};

const Hud: React.FC<{ep: PhoneEp; frame: number; scene: string; battery: number}> = ({ep, frame, scene, battery}) => {
  const s = pop(frame, 4);
  const inPhone = scene !== 'bedroom' && scene !== 'suck';
  const low = battery < 100;
  const jolt = low && battery > 81 ? Math.sin(frame * 2) * 6 : 0;
  return (
    <div style={{position: 'absolute', top: 150, left: 50, right: 50, display: 'flex', justifyContent: 'space-between', alignItems: 'center', transform: `translateY(${(1 - s) * -260}px)`}}>
      <div style={{...pill, fontSize: 64, background: '#ffd23f', padding: '14px 26px 8px'}}>EP {ep.episode}</div>
      {inPhone ? (
        <div style={{...pill, fontSize: 64, background: '#fff', padding: '12px 22px 6px', display: 'flex', alignItems: 'center', gap: 16, transform: `translateX(${jolt}px)`}}>
          <div style={{width: 150, height: 58, border: `7px solid ${INK}`, borderRadius: 14, padding: 5, position: 'relative', marginBottom: 6}}>
            <div style={{width: `${battery}%`, height: '100%', borderRadius: 6, background: low ? '#ffb020' : '#35d46a'}} />
            <div style={{position: 'absolute', right: -19, top: 12, width: 10, height: 22, background: INK, borderRadius: 4}} />
          </div>
          <span style={{color: low ? '#e2334d' : INK}}>{Math.round(battery)}%</span>
        </div>
      ) : (
        <div style={{...pill, fontSize: 64, background: '#20233d', color: '#ff5468', padding: '14px 26px 8px'}}>3:07 AM</div>
      )}
    </div>
  );
};

const FightHud: React.FC<{frame: number; start: number; wt: number}> = ({frame, start, wt}) => {
  const s = pop(frame, start + 4);
  const hp = wt < 0 ? 1 : 1 - clamp01((wt - 0.3) / (EXPLODE - 0.3));
  const ko = wt >= EXPLODE ? pop(frame, start + 0) : 0;
  const koS = wt >= EXPLODE ? spring({frame: (wt - EXPLODE) * FPS, fps: FPS, config: {damping: 9, stiffness: 200, mass: 0.6}}) : 0;
  const Bar: React.FC<{name: string; v: number; right?: boolean}> = ({name, v, right}) => (
    <div style={{width: 440, textAlign: right ? 'right' : 'left'}}>
      <div style={{fontFamily: DISPLAY, fontSize: 46, color: '#fff', WebkitTextStroke: `8px ${INK}`, paintOrder: 'stroke fill', letterSpacing: 1}}>{name}</div>
      <div style={{height: 38, background: INK, border: `6px solid ${INK}`, borderRadius: 12, overflow: 'hidden', display: 'flex', justifyContent: right ? 'flex-end' : 'flex-start'}}>
        <div style={{width: `${v * 100}%`, height: '100%', background: v < 0.35 ? '#ff2b3a' : '#ffd23f', borderRadius: 6}} />
      </div>
    </div>
  );
  return (
    <>
      <div style={{position: 'absolute', top: 300, left: 50, right: 50, display: 'flex', justifyContent: 'space-between', transform: `scale(${s})`}}>
        <Bar name="MILO" v={1} />
        <Bar name="STORAGE FULL" v={hp} right />
      </div>
      {ko > 0 && (
        <div style={{position: 'absolute', top: 520, left: 0, right: 0, textAlign: 'center'}}>
          <span style={{display: 'inline-block', fontFamily: DISPLAY, fontSize: 260, color: '#ffd23f', WebkitTextStroke: `24px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 14px 0 ${INK}`, transform: `scale(${koS}) rotate(-6deg)`}}>K.O.!</span>
        </div>
      )}
    </>
  );
};

const Rain: React.FC<{frame: number}> = ({frame}) => (
  <AbsoluteFill style={{transform: 'rotate(8deg) scale(1.2)'}}>
    {Array.from({length: 70}).map((_, i) => {
      const speed = 60 + random(`rs${i}`) * 50;
      const y = ((random(`ry${i}`) * 2200 + frame * speed) % 2300) - 200;
      return <div key={i} style={{position: 'absolute', left: random(`rx${i}`) * 1080, top: y, width: 4, height: 70 + random(`rh${i}`) * 80, background: 'rgba(255,255,255,0.28)', borderRadius: 2}} />;
    })}
  </AbsoluteFill>
);

const Vote: React.FC<{ep: PhoneEp; tl: Timeline; frame: number; start: number; end: number}> = ({ep, tl, frame, start, end}) => {
  const first = tl.shownAt[ep.choices[0].key] ?? start;
  const dim = interpolate(frame, [first - 8, first + 6], [0, 0.72], clamp);
  const head = pop(frame, start + 2);
  const timer = interpolate(frame, [start + 10, tl.shownAt.cta ?? end], [1, 0], clamp);
  const cta = tl.shownAt.cta !== undefined ? pop(frame, tl.shownAt.cta) : 0;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: `rgba(12,10,24,${dim})`}} />
      <div style={{position: 'absolute', top: 330, left: 0, right: 0, textAlign: 'center', transform: `scale(${head})`}}>
        <div style={{fontFamily: DISPLAY, fontSize: 112, color: '#ffd23f', WebkitTextStroke: `14px ${INK}`, paintOrder: 'stroke fill', letterSpacing: 2}}>{ep.question}</div>
        <div style={{margin: '8px auto 0', width: 820, height: 30, borderRadius: 16, background: INK, border: '5px solid #fff', overflow: 'hidden'}}>
          <div style={{width: `${timer * 100}%`, height: '100%', background: timer < 0.3 ? '#ff2b3a' : '#ffd23f'}} />
        </div>
      </div>
      {ep.choices.map((c, i) => {
        const at = tl.shownAt[c.key];
        const s = at === undefined ? 0 : pop(frame, at);
        const wiggle = cta ? Math.sin(frame / 5 + i * 2) * 1.2 : 0;
        return (
          <div key={c.key} style={{position: 'absolute', top: 560 + i * 222, left: 70, right: 70, height: 190, transform: `translateX(${(1 - s) * (i % 2 ? 1200 : -1200)}px) rotate(${wiggle}deg)`, background: '#f3e9d2', border: `10px solid ${INK}`, borderRadius: 36, boxShadow: `10px 10px 0 ${INK}`, display: 'flex', alignItems: 'center', overflow: 'hidden'}}>
            <div style={{width: 190, height: '100%', background: DOOR_COLORS[i], borderRight: `10px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: DISPLAY, fontSize: 150, color: '#fff', WebkitTextStroke: `10px ${INK}`, paintOrder: 'stroke fill'}}>{c.key}</div>
            <div style={{flex: 1, padding: '0 30px', fontFamily: DISPLAY, fontSize: 80, color: INK, lineHeight: 1}}>{c.text.toUpperCase()}</div>
          </div>
        );
      })}
      <div style={{position: 'absolute', top: 1500, left: 0, right: 0, textAlign: 'center', transform: `scale(${cta * (1 + Math.sin(frame / 4) * 0.035)})`}}>
        <div style={{display: 'inline-block', fontFamily: DISPLAY, fontSize: 92, color: '#fff', background: '#ff2b3a', border: `9px solid ${INK}`, borderRadius: 30, padding: '16px 44px 8px', boxShadow: `9px 9px 0 ${INK}`}}>COMMENT A, B OR C</div>
        <div style={{marginTop: 22, fontFamily: BODY, fontWeight: 800, fontSize: 40, color: '#fff'}}>Most votes picks Episode {ep.episode + 1}</div>
      </div>
    </AbsoluteFill>
  );
};

const Sfx: React.FC<{at: number; name: string; volume?: number}> = ({at, name, volume = 0.5}) => (
  <Sequence from={Math.max(0, Math.round(at))} layout="none">
    <Audio src={staticFile(`sfx/${name}.wav`)} volume={volume} />
  </Sequence>
);

/** Real Flow clips under the overlays: one clip per scene (scenes sharing a clip play it as one shot), sped up or slowed to fit, last frame held. */
const Clips: React.FC<{tl: Timeline; clips: Record<string, string>}> = ({tl, clips}) => {
  const groups: {src: string; start: number; end: number}[] = [];
  for (const s of tl.segments) {
    const src = clips[s.scene];
    if (!src) continue;
    const last = groups[groups.length - 1];
    if (last && last.src === src) last.end = s.end;
    else groups.push({src, start: s.start, end: s.end});
  }
  return (
    <>
      {groups.map((g) => {
        const dur = (g.end - g.start) / FPS;
        const rate = Math.min(1.5, Math.max(0.6, CLIP_SECONDS / dur));
        return (
          <Sequence key={g.src} from={g.start} durationInFrames={g.end - g.start}>
            <OffthreadVideo src={staticFile(g.src)} muted playbackRate={rate} pauseWhenBuffering style={{width: '100%', height: '100%', objectFit: 'cover', filter: 'contrast(1.06) saturate(1.08)'}} />
          </Sequence>
        );
      })}
    </>
  );
};
const CLIP_SECONDS = 8.0;

export const PhoneEpisode: React.FC<{ep: PhoneEp; tl: Timeline; clean?: boolean; clips?: Record<string, string>}> = ({ep, tl, clean, clips}) => {
  const frame = useCurrentFrame();
  const line = tl.lines.find((l) => frame >= l.start && frame < l.end + 4) ?? null;
  const seg = tl.segments.find((s) => frame >= s.start && frame < s.end) ?? tl.segments[tl.segments.length - 1];
  const local = frame - seg.start;
  const since = (key: string) => (tl.shownAt[key] === undefined || frame < tl.shownAt[key] ? -1 : (frame - tl.shownAt[key]) / FPS);
  const flap = 0.25 + 0.75 * Math.abs(Math.sin(frame * 0.85) * Math.sin(frame * 0.31 + 1));
  const talk = (who: string) => (line && line.speaker === who && frame < line.end ? flap : 0);
  const {C, bg} = SCENES3D[seg.scene];
  const drain = since('drain');
  const battery = drain < 0 ? 100 : 100 - 19 * clamp01(drain / 1.1);
  const punch = 1 + 0.05 * (1 - interpolate(local, [0, 7], [0, 1], clamp));
  // white flash as the phone swallows him, and on the boss explosion
  const home = tl.segments.find((s) => s.scene === 'home');
  const flashA = home ? interpolate(frame, [home.start - 7, home.start, home.start + 9], [0, 1, 0], clamp) : 0;
  const wt = since('win');
  const flashB = wt >= EXPLODE ? Math.max(0, 1 - (wt - EXPLODE) * 6) * 0.8 : 0;
  const gray = seg.scene === 'dark' ? interpolate(local, [26, 30], [0, 1], clamp) : 0;
  const vote = tl.segments.find((s) => s.scene === 'choice');
  const fight = tl.segments.find((s) => s.scene === 'fight');
  const dark = tl.segments.find((s) => s.scene === 'dark');
  return (
    <>
      <AbsoluteFill style={{background: INK}}>
        <AbsoluteFill style={{transform: `scale(${punch})`, filter: gray ? `grayscale(${gray}) contrast(${1 + gray * 0.25}) brightness(${1 - gray * 0.12})` : 'none'}}>
          <AbsoluteFill style={{background: bg}} />
          {clips ? <Clips tl={tl} clips={clips} /> : (
          <ThreeCanvas width={1080} height={1920} shadows dpr={1.5} camera={{fov: 45, near: 0.1, far: 200}}>
            <C t={local / FPS} dur={(seg.end - seg.start) / FPS} f={frame} milo={talk('milo')} buf={talk('buffer')} since={since} />
          </ThreeCanvas>
          )}
          {seg.scene === 'dark' && gray > 0 && !clips && <Rain frame={frame} />}
          {/* soft bloom, then a vignette */}
          <AbsoluteFill style={{backdropFilter: 'blur(14px) brightness(1.25) saturate(1.3)', opacity: 0.18, mixBlendMode: 'screen'}} />
          <AbsoluteFill style={{background: 'radial-gradient(75% 60% at 50% 45%, rgba(0,0,0,0) 55%, rgba(10,6,30,0.5) 100%)'}} />
        </AbsoluteFill>
        {!clean && <>
        {seg.scene === 'dark' && local >= 26 && local < 70 && (
          <div style={{position: 'absolute', top: 330, left: 0, right: 0, textAlign: 'center', transform: `scale(${pop(local, 26)})`}}>
            <span style={{...pill, display: 'inline-block', fontSize: 60, background: '#111', color: '#fff', padding: '16px 34px 10px'}}>DARK MODE: ON</span>
          </div>
        )}
        {seg.scene === 'fight' && <FightHud frame={frame} start={seg.start} wt={wt} />}
        {seg.scene !== 'bedroom' && seg.scene !== 'suck' && <AbsoluteFill style={{background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.07) 0 2px, transparent 2px 6px)'}} />}
        {seg.start > 0 && <Glitch local={local} seed={seg.start} />}
        <AbsoluteFill style={{background: '#fff', opacity: Math.max(flashA, flashB)}} />
        {vote && frame >= vote.start && <Vote ep={ep} tl={tl} frame={frame} start={vote.start} end={vote.end} />}
        <Hud ep={ep} frame={frame} scene={seg.scene} battery={battery} />
        {clips && <Img src={staticFile('brand/logo.png')} style={{position: 'absolute', left: '50%', width: 300, top: vote && frame >= vote.start ? 1700 : 128, transform: `translateX(-50%) scale(${pop(frame, 10)})`, filter: `drop-shadow(6px 6px 0 ${INK})`}} />}
        <Captions frame={frame} line={line} y={vote && frame >= vote.start ? 1250 : 1370} />
        </>}
      </AbsoluteFill>

      <Audio src={staticFile('sfx/music.wav')} loop volume={(f) => interpolate(f, [0, 10, tl.total - 30, tl.total], [0, 0.15, 0.15, 0], clamp)} />
      {tl.lines.map((l) => (
        <Sequence key={l.index} from={l.start} layout="none">
          <Audio src={staticFile(`${ep.id}/vo_${String(l.index).padStart(2, '0')}.wav`)} />
        </Sequence>
      ))}
      {tl.segments.slice(1).map((s, i) => <Sfx key={i} at={s.start - 2} name="whoosh" volume={0.35} />)}
      {home && <Sfx at={home.start - 30} name="whoosh" volume={0.6} />}
      {home && <Sfx at={home.start + 15} name="pop" volume={0.6} />}
      {tl.shownAt.buffer !== undefined && <Sfx at={tl.shownAt.buffer} name="ding" volume={0.45} />}
      {tl.shownAt.win !== undefined && <Sfx at={tl.shownAt.win + EXPLODE * FPS} name="boom" volume={0.8} />}
      {tl.shownAt.drain !== undefined && <Sfx at={tl.shownAt.drain} name="tick" volume={0.4} />}
      {dark && <Sfx at={dark.start + 26} name="knock" volume={0.5} />}
      {tl.shownAt.finger !== undefined && <Sfx at={tl.shownAt.finger + 10} name="boom" volume={0.5} />}
      {fight && <Sfx at={fight.start + 4} name="ding" volume={0.4} />}
      {ep.choices.map((c) => tl.shownAt[c.key] !== undefined && <Sfx key={c.key} at={tl.shownAt[c.key]} name="pop" volume={0.6} />)}
      {vote && <Sfx at={vote.start + 10} name="tick" volume={0.22} />}
      {tl.shownAt.cta !== undefined && <Sfx at={tl.shownAt.cta} name="ding" volume={0.5} />}
    </>
  );
};
