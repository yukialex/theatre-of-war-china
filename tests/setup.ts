// The world-war rules inherited from Theatre of War 1942 are no longer an era of the game, but its
// scenario stays as a test fixture: it is the only one with planes, submarines, AA guns, research,
// canals and factories, which the engine still supports for later eras.
import { registerScenario } from '../src/engine/rules';
import { world1942 } from './fixtures/world1942';

registerScenario(world1942);
