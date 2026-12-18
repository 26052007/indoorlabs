'use client';

import { useState } from 'react';
import { HeroBoard } from './HeroBoard';
import { ScrollCue } from '../ScrollCue';

/**
 * The hero board with a "scroll down" cue that appears once the welcome has been typed.
 * Wide screens get a round button beside the kit; narrower ones a pill above its corner,
 * so it is on screen without scrolling in both cases.
 */
export function HeroStage() {
  const [done, setDone] = useState(false);
  return (
    <div className="relative">
      <div className="mb-3 flex justify-end xl:hidden">
        <ScrollCue href="#modes" variant="pill" visible={done} />
      </div>
      <HeroBoard onDone={() => setDone(true)} />
      <div className="absolute left-full top-[16%] ml-4 hidden xl:block">
        <ScrollCue href="#modes" variant="ring" visible={done} />
      </div>
    </div>
  );
}
