/**
 * Luminara's ornaments built in code, by the node name they replace in the pack (src/luminara.js place()).
 * Each module's build(): a THREE.Group in metres at its real size, its base on y 0, centred in x and z, its front
 * +z; MeshPhysicalMaterial (the venue adds the shelves' line lights to every standard material); glass from
 * src/clearglass.js clearMaterial() (userData.clear: the venue switches it with its quality); materials meant to
 * glow listed in group.userData.emissive (driven with the sconces); its own lights (a lamp's) in group.userData.lights,
 * their intensity as at the sconces' 5 (scaled with them; castShadow as they set it); meshes with userData.noShadow
 * cast none (a lamp's bulb round its light). The venue scales each by PROC_SCALE (src/luminara.js):
 * keep build() at the close-up's real size. null: not built yet, the pack's model stays.
 */
import { build as headphones } from './headphones.js';
import { build as radio } from './radio.js';
import { build as recordPrint } from './record-print.js';
import { build as coralTree } from './coral-tree.js';
import { build as mushroomLamp } from './mushroom-lamp.js';
import { build as vinyl } from './vinyl.js';
import { build as diffuser } from './diffuser.js';
import { build as crystalBall } from './crystal-ball.js';
import { build as metronome } from './metronome.js';
import { build as whaleTail } from './whale-tail.js';

export const ORNAMENTS_BUILT = {
	'record-print': recordPrint,
	'headphones': headphones, 'radio': radio, 'coral-tree': coralTree, 'mushroom-lamp': mushroomLamp, 'vinyl': vinyl,
	'diffuser': diffuser, 'crystal-ball': crystalBall, 'metronome': metronome, 'whale-tail': whaleTail,
};
