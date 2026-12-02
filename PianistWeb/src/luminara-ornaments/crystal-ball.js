/**
 * crystal-ball: a clear glass sphere (160 mm) resting in the shallow cup of a short polished pale-gold drum, as
 * the close-up 22a45a68 (its right panel's middle shelf, far right; detail inventory:
 * Footages.local/render/luminara-ornaments-1201/crystal-ball/inventory.md). The ball solid glass (clearglass.js:
 * refraction through its whole diameter under GI, Fresnel alpha glass in the raster); the stand a lathe: a
 * slightly wider foot with a chamfer, the drum (40 mm), a rounded lip, a narrow collar the ball sits in. Its base
 * on y 0, its front +z; about 0.2 m high.
 */
import * as THREE from 'three';
import { phys, envBlur } from './common.js';
import { clearMaterial, setClearMode } from '../clearglass.js';

export function build() {

	const group = new THREE.Group();
	const gold = phys( { color: '#e6d6b6', metalness: 1, roughness: 0.18 } );		// (polished pale champagne, as the stands round it)
	// (its surface a sphere mirror too, as the close-up's: crisp highlights, a bright Fresnel rim, the room small and
	// curved on it: its specular 1.6× (`mirror`: both modes' F0), a clear coat over it (a second reflection),
	// the environment's reflection 2× this ball's own)
	const glass = clearMaterial( { ior: 1.52, roughness: 0.0, thickness: 0.16, dispersion: 2, tint: '#fbfcfc', attenuationDistance: 2.5, haze: 0.04, mirror: 1.6,
		clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 2.0 } );
	envBlur( glass, 0.2, 0.22 );		// (the room it mirrors and refracts read soft: the ceiling's rings broad bands, not contour lines; its glints the lights' own, sharp)		// (the coat a touch soft: the ceiling's thin rings of light read as broad arcs, not contour lines)
	setClearMode( glass, true );		// (the venue switches it with its quality: setClear)
	// the stand: [ r, y ] from the axis at its foot round to the axis on its collar's top (m): a drum 40 mm high,
	// 128 mm across, a foot chamfered a little wider; on it a narrow collar (60 mm, 5 mm high) the ball sits in
	const R = 0.064, H = 0.04, rc = 0.03, hc = 0.005;
	const profile = [
		[ 0, 0 ], [ R + 0.0015, 0 ], [ R + 0.002, 0.0015 ], [ R + 0.002, 0.004 ], [ R, 0.0055 ],		// (the foot, its chamfer)
		[ R, H - 0.002 ], [ R - 0.0005, H - 0.0006 ], [ R - 0.002, H ],		// (the drum, its rounded lip)
		[ rc + 0.004, H ], [ rc + 0.0012, H + 0.0008 ], [ rc, H + hc - 0.0012 ], [ rc - 0.0012, H + hc ],		// (the collar)
	];
	for ( let k = 1; k <= 8; ++ k ) { const r = ( rc - 0.0012 ) * ( 1 - k / 8 ); profile.push( [ r, H + hc - 0.003 * ( 1 - ( r / rc ) ** 2 ) ] ); }		// (its shallow bowl)
	group.add( new THREE.Mesh( new THREE.LatheGeometry( profile.map( ( [ r, y ] ) => new THREE.Vector2( r, y ) ), 96 ), gold ) );
	// the ball: 160 mm, resting on the collar's rim (ring rc − 1 mm at its top)
	const r = 0.08, rr = rc - 0.0012, ball = new THREE.Mesh( new THREE.SphereGeometry( r, 96, 64 ), glass );
	ball.position.y = H + hc + Math.sqrt( r * r - rr * rr ) - 0.0003;
	group.add( ball );
	group.traverse( c => { if ( c.isMesh ) { c.castShadow = c.material !== glass; c.receiveShadow = true; } } );
	return group;

}
