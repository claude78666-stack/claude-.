import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame} from 'remotion';
import {INK} from './art';
import {BODY, DISPLAY} from './fonts';
import {Doorway, Icon, SCENES} from './scenes';
import {EpisodeData, FPS, StageContext, Timeline, TimedLine, useStage} from './timeline';

const clamp = {extrapolateLeft: 'clamp' as const, extrapolateRight: 'clamp' as const};
const pop = (frame: number, at: number) => spring({frame: frame - at, fps: FPS, config: {damping: 11, stiffness: 180, mass: 0.7}});
const SPEAKER_COLOR = {narrator: '#ffffff', gary: '#ffb347', zombie: '#9be36b'};

/** Day counter and survival bars, pinned to the top of every shot. */
const Hud: React.FC = () => {
  const {ep, frame} = useStage();
  const s = pop(frame, 4);
  const Bar: React.FC<{label: string; value: number; color: string}> = ({label, value, color}) => (
    <div style={{display: 'flex', alignItems: 'center', gap: 12, fontFamily: DISPLAY, fontSize: 40, color: '#fff', WebkitTextStroke: `2px ${INK}`}}>
      <span style={{width: 126, textAlign: 'right'}}>{label}</span>
      <div style={{width: 250, height: 34, borderRadius: 18, background: INK, border: `5px solid ${INK}`, overflow: 'hidden'}}>
        <div style={{width: `${value * 100 * s}%`, height: '100%', background: color, borderRadius: 12}} />
      </div>
    </div>
  );
  return (
    <div style={{position: 'absolute', top: 150, left: 50, right: 50, display: 'flex', justifyContent: 'space-between', alignItems: 'center', transform: `translateY(${(1 - s) * -260}px)`}}>
      <div style={{fontFamily: DISPLAY, fontSize: 76, lineHeight: 1, color: INK, background: '#ffd23f', border: `8px solid ${INK}`, borderRadius: 24, padding: '14px 30px 8px', boxShadow: `8px 8px 0 ${INK}`}}>
        DAY {ep.day}
        <span style={{fontSize: 44, opacity: 0.6}}> / {ep.totalDays}</span>
      </div>
      <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
        <Bar label="FOOD" value={ep.hud.food} color="#ff8a1f" />
        <Bar label="SANITY" value={ep.hud.sanity} color="#3ec5ff" />
      </div>
    </div>
  );
};

/** Big word-group captions, timed across each voice line by text length. */
const chunk = (text: string): string[] => {
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of text.split(/\s+/)) {
    cur.push(w);
    const joined = cur.join(' ');
    if (cur.length >= 3 || joined.length >= 15 || /[.!?,]$/.test(w)) {
      out.push(joined);
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
};

const Captions: React.FC<{y: number}> = ({y}) => {
  const {frame, line} = useStage();
  if (!line) return null;
  const chunks = chunk(line.text);
  const weights = chunks.map((c) => c.length + 4);
  const total = weights.reduce((a, b) => a + b, 0);
  const p = ((frame - line.start) / (line.end - line.start)) * total;
  let acc = 0;
  let idx = chunks.length - 1;
  let startP = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (p < acc + weights[i]) {
      idx = i;
      startP = acc;
      break;
    }
    acc += weights[i];
    startP = acc;
  }
  const chunkStart = line.start + (startP / total) * (line.end - line.start);
  const s = spring({frame: frame - chunkStart, fps: FPS, config: {damping: 12, stiffness: 260, mass: 0.5}});
  return (
    <div style={{position: 'absolute', top: y, left: 40, right: 40, textAlign: 'center'}}>
      <span
        style={{
          display: 'inline-block', fontFamily: DISPLAY, fontSize: 112, lineHeight: 1.05, letterSpacing: 2, textTransform: 'uppercase',
          color: SPEAKER_COLOR[line.speaker], WebkitTextStroke: `16px ${INK}`, paintOrder: 'stroke fill', textShadow: `0 10px 0 ${INK}`,
          transform: `scale(${0.7 + 0.3 * s}) rotate(${(idx % 2 ? 1.5 : -1.5)}deg)`,
        }}
      >
        {chunks[idx]}
      </span>
    </div>
  );
};

/** The vote screen: question, countdown bar, A/B/C cards and the comment call to action. */
const Vote: React.FC<{start: number; end: number}> = ({start, end}) => {
  const {ep, tl, frame} = useStage();
  const f = frame - start;
  const head = pop(f, 2);
  const timer = interpolate(frame, [start + 10, tl.shownAt.cta ?? end], [1, 0], clamp);
  const cta = tl.shownAt.cta !== undefined ? pop(frame, tl.shownAt.cta) : 0;
  const colors = ['#ff5468', '#3ec5ff', '#9be36b'];
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: 'rgba(12,10,24,0.78)'}} />
      <div style={{position: 'absolute', top: 330, left: 0, right: 0, textAlign: 'center', transform: `scale(${head})`}}>
        <div style={{fontFamily: DISPLAY, fontSize: 104, color: '#ffd23f', WebkitTextStroke: `14px ${INK}`, paintOrder: 'stroke fill', letterSpacing: 2}}>{ep.question}</div>
        <div style={{margin: '8px auto 0', width: 820, height: 30, borderRadius: 16, background: INK, border: `5px solid #fff`, overflow: 'hidden'}}>
          <div style={{width: `${timer * 100}%`, height: '100%', background: timer < 0.3 ? '#ff2b3a' : '#ffd23f'}} />
        </div>
      </div>
      {ep.choices.map((c, i) => {
        const at = tl.shownAt[c.key];
        const s = at === undefined ? 0 : pop(frame, at);
        const wiggle = cta ? Math.sin(frame / 5 + i * 2) * 1.2 : 0;
        return (
          <div key={c.key} style={{position: 'absolute', top: 560 + i * 222, left: 70, right: 70, height: 190, transform: `translateX(${(1 - s) * (i % 2 ? 1200 : -1200)}px) rotate(${wiggle}deg)`, background: '#f3e9d2', border: `10px solid ${INK}`, borderRadius: 36, boxShadow: `10px 10px 0 ${INK}`, display: 'flex', alignItems: 'center', overflow: 'hidden'}}>
            <div style={{width: 190, height: '100%', background: colors[i], borderRight: `10px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: DISPLAY, fontSize: 150, color: '#fff', WebkitTextStroke: `10px ${INK}`, paintOrder: 'stroke fill'}}>{c.key}</div>
            <div style={{flex: 1, paddingLeft: 34, fontFamily: DISPLAY, fontSize: 76, color: INK, lineHeight: 1}}>{c.text.toUpperCase()}</div>
            <svg width={170} height={170} viewBox="-90 -90 180 180" style={{marginRight: 14}}><Icon name={c.icon} /></svg>
          </div>
        );
      })}
      <div style={{position: 'absolute', top: 1500, left: 0, right: 0, textAlign: 'center', transform: `scale(${cta * (1 + Math.sin(frame / 4) * 0.035)})`}}>
        <div style={{display: 'inline-block', fontFamily: DISPLAY, fontSize: 92, color: '#fff', background: '#ff2b3a', border: `9px solid ${INK}`, borderRadius: 30, padding: '16px 44px 8px', boxShadow: `9px 9px 0 ${INK}`}}>COMMENT A, B OR C</div>
        <div style={{marginTop: 22, fontFamily: BODY, fontWeight: 800, fontSize: 40, color: '#fff'}}>Most votes decides Day {ep.day + 1}</div>
      </div>
    </AbsoluteFill>
  );
};

const Sfx: React.FC<{at: number; name: string; volume?: number}> = ({at, name, volume = 0.5}) => (
  <Sequence from={Math.max(0, Math.round(at))} layout="none">
    <Audio src={staticFile(`sfx/${name}.wav`)} volume={volume} />
  </Sequence>
);

export const Episode: React.FC<{ep: EpisodeData; tl: Timeline}> = ({ep, tl}) => {
  const frame = useCurrentFrame();
  const line: TimedLine | null = tl.lines.find((l) => frame >= l.start && frame < l.end + 4) ?? null;
  const vote = tl.segments.find((s) => s.scene === 'choice');
  const inv = tl.segments.find((s) => s.scene === 'inventory');
  return (
    <StageContext.Provider value={{ep, tl, frame, line}}>
      <AbsoluteFill style={{background: INK}}>
        {tl.segments.map((seg, i) => {
          const Scene = SCENES[seg.scene];
          const dur = seg.end - seg.start;
          const local = frame - seg.start;
          if (local < 0 || local >= dur) return null;
          // every cut lands with a quick punch-in
          const punch = 1 + 0.06 * (1 - interpolate(local, [0, 7], [0, 1], clamp)) + local * 0.00012;
          return (
            <Sequence key={i} from={seg.start} durationInFrames={dur}>
              <AbsoluteFill style={{transform: `scale(${punch})`}}>
                {seg.scene === 'choice' ? <Doorway frame={local + 200} /> : <Scene dur={dur} />}
              </AbsoluteFill>
            </Sequence>
          );
        })}
        {vote && frame >= vote.start && <Vote start={vote.start} end={vote.end} />}
        <Hud />
        <Captions y={vote && frame >= vote.start ? 1260 : 1360} />
      </AbsoluteFill>

      <Audio src={staticFile('sfx/music.wav')} loop volume={(f) => interpolate(f, [0, 10, tl.total - 30, tl.total], [0, 0.16, 0.16, 0], clamp)} />
      {tl.lines.map((l) => (
        <Sequence key={l.index} from={l.start} layout="none">
          <Audio src={staticFile(`${ep.id}/vo_${String(l.index).padStart(2, '0')}.wav`)} />
        </Sequence>
      ))}
      <Sfx at={18} name="boom" volume={0.45} />
      {tl.segments.slice(1).map((s, i) => <Sfx key={i} at={s.start - 2} name="whoosh" volume={0.3} />)}
      {tl.lines.filter((l) => l.sfx).map((l) => <Sfx key={l.index} at={l.start + 4} name={l.sfx!} volume={0.9} />)}
      {inv && [0.03, 0.42, 0.61, 0.76].map((p, i) => <Sfx key={i} at={inv.start + p * (inv.end - inv.start)} name="pop" volume={0.5} />)}
      {ep.choices.map((c) => tl.shownAt[c.key] !== undefined && <Sfx key={c.key} at={tl.shownAt[c.key]} name="pop" volume={0.6} />)}
      {vote && <Sfx at={vote.start + 10} name="tick" volume={0.22} />}
      {tl.shownAt.cta !== undefined && <Sfx at={tl.shownAt.cta} name="ding" volume={0.5} />}
    </StageContext.Provider>
  );
};
