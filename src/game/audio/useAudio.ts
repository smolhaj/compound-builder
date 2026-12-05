import { useEffect } from 'react';
import { audioEngine } from './audioEngine';

/** Start the sound layer once the HUD is up (no-op without AudioContext). */
export function useAudio(): void { useEffect(() => { audioEngine.start(); }, []); }
