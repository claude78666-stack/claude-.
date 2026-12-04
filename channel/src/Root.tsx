import React from 'react';
import {Composition} from 'remotion';
import './fonts';
import {Episode} from './Episode';
import {EpisodeData, FPS, buildTimeline} from './timeline';
import ep01 from '../episodes/ep01.json';
import ep01Timing from './episodes/ep01.timing.json';

// Add a new episode here: its script JSON plus the timing file written by `npm run vo -- epNN`.
const EPISODES: [EpisodeData, number[]][] = [[ep01 as EpisodeData, ep01Timing]];

export const Root: React.FC = () => (
  <>
    {EPISODES.map(([ep, timing]) => {
      const tl = buildTimeline(ep, timing);
      return <Composition key={ep.id} id={ep.id} component={Episode} durationInFrames={tl.total} fps={FPS} width={1080} height={1920} defaultProps={{ep, tl}} />;
    })}
  </>
);
