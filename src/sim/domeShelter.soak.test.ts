/** The arcology soak on Standard (and Cozy with DOME_SOAK=1); Hardcore is in domeShelterHardcore.soak.test.ts. */
import { ALL, soakCases } from './domeShelterSoakCases';

soakCases(ALL ? ['cozy', 'standard'] : ['standard']);
