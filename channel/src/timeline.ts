import React from 'react';

export const FPS = 30;
const LEAD = 8; // frames before the first line
const GAP = 7; // breath between lines
const TAIL = 80; // hold on the vote screen

export type Speaker = 'narrator' | 'gary' | 'zombie';
export type Line = {speaker: Speaker; scene: string; text: string; sfx?: string; show?: string};
export type Choice = {key: string; text: string; icon: string};
export type EpisodeData = {
  id: string;
  day: number;
  totalDays: number;
  title: string;
  hud: {food: number; sanity: number};
  question: string;
  choices: Choice[];
  lines: Line[];
};

export type TimedLine = Line & {index: number; start: number; end: number};
export type Segment = {scene: string; start: number; end: number};
export type Timeline = {lines: TimedLine[]; segments: Segment[]; total: number; shownAt: Record<string, number>};

export const buildTimeline = (ep: EpisodeData, durations: number[]): Timeline => {
  let at = LEAD;
  const lines = ep.lines.map((l, index) => {
    const start = at;
    const end = start + Math.ceil(durations[index] * FPS);
    at = end + GAP;
    return {...l, index, start, end};
  });
  const total = at + TAIL;
  // Consecutive lines in the same scene share one continuous shot.
  const segments: Segment[] = [];
  for (const l of lines) {
    const last = segments[segments.length - 1];
    if (last && last.scene === l.scene) continue;
    if (last) last.end = l.start - 3;
    segments.push({scene: l.scene, start: last ? l.start - 3 : 0, end: total});
  }
  const shownAt: Record<string, number> = {};
  for (const l of lines) if (l.show) shownAt[l.show] = l.start;
  return {lines, segments, total, shownAt};
};

export type Stage = {ep: EpisodeData; tl: Timeline; frame: number; line: TimedLine | null};
export const StageContext = React.createContext<Stage | null>(null);
export const useStage = (): Stage => {
  const s = React.useContext(StageContext);
  if (!s) throw new Error('StageContext missing');
  return s;
};

/** Mouth openness (0..1) for a character: flaps only while that character's line plays. */
export const useMouth = (speaker: Speaker): number => {
  const {frame, line} = useStage();
  if (!line || line.speaker !== speaker) return 0;
  return 0.25 + 0.75 * Math.abs(Math.sin(frame * 0.85) * Math.sin(frame * 0.31 + 1));
};
