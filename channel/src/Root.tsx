import React from 'react';
import {Composition} from 'remotion';
import './fonts';
import {Episode} from './Episode';
import {EpisodeData, FPS, buildTimeline} from './timeline';
import {StyleTest, TEST_FPS, TEST_FRAMES} from './test3d/StyleTest';
import {PhoneEp, PhoneEpisode} from './phone/PhoneEpisode';
import {Sheet} from './phone/Sheet';
import {Avatar, Banner, Logo} from './phone/Brand';
import phone01 from '../episodes/phone01.json';
import phone01Timing from './episodes/phone01.timing.json';
import ep01 from '../episodes/ep01.json';
import ep01Timing from './episodes/ep01.timing.json';

// Add a new episode here: its script JSON plus the timing file written by `npm run vo -- epNN`.
const EPISODES: [EpisodeData, number[]][] = [[ep01 as EpisodeData, ep01Timing]];

// Stuck In My Phone (coded 3D). Add new episodes here the same way.
const PHONE: [PhoneEp, number[]][] = [[phone01 as PhoneEp, phone01Timing]];

// Real Google Flow clips per scene (files in public/). Episodes listed here also get an `<id>-real` composition.
const REAL: Record<string, Record<string, string>> = {
  phone01: {bedroom: 'phone01real/shot1.mp4', suck: 'phone01real/shot1.mp4', home: 'phone01real/shot2.mp4', fight: 'phone01real/shot3.mp4', dark: 'phone01real/shot4.mp4', choice: 'phone01real/shot5.mp4'},
};

export const Root: React.FC = () => (
  <>
    <Composition id="avatar" component={Avatar} durationInFrames={30} fps={30} width={1080} height={1080} />
    <Composition id="banner" component={Banner} durationInFrames={30} fps={30} width={2560} height={1440} />
    <Composition id="logo" component={Logo} durationInFrames={30} fps={30} width={1600} height={1200} />
    <Composition id="logo-square" component={Logo} durationInFrames={30} fps={30} width={1600} height={1600} defaultProps={{bg: true}} />
    <Composition id="sheet" component={Sheet} durationInFrames={30} fps={30} width={1920} height={1080} />
    <Composition id="style3d" component={StyleTest} durationInFrames={TEST_FRAMES} fps={TEST_FPS} width={1080} height={1920} />
    {PHONE.map(([ep, timing]) => {
      const tl = buildTimeline(ep as unknown as EpisodeData, timing);
      return (
        <React.Fragment key={ep.id}>
          <Composition id={`${ep.id}-previs`} component={PhoneEpisode} durationInFrames={tl.total} fps={FPS} width={1080} height={1920} defaultProps={{ep, tl, clean: true}} />
          <Composition id={ep.id} component={PhoneEpisode} durationInFrames={tl.total} fps={FPS} width={1080} height={1920} defaultProps={{ep, tl}} />
          {REAL[ep.id] && <Composition id={`${ep.id}-real`} component={PhoneEpisode} durationInFrames={tl.total} fps={FPS} width={1080} height={1920} defaultProps={{ep, tl, clips: REAL[ep.id]}} />}
        </React.Fragment>
      );
    })}
    {EPISODES.map(([ep, timing]) => {
      const tl = buildTimeline(ep, timing);
      return <Composition key={ep.id} id={ep.id} component={Episode} durationInFrames={tl.total} fps={FPS} width={1080} height={1920} defaultProps={{ep, tl}} />;
    })}
  </>
);
