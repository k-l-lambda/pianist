/** Headphones on a stand (round 3, from its detail inventory). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { phys, leather, sweep, ovalLathe, rrectLoop } from './common.js';

/**
 * Over-ear headphones on a stand, as the close-up 22a45a68 (the right one's middle shelf), built here (TRELLIS's was a
 * blob), from its detail inventory: a wide thin flat cream headband, a flat lining flush under it, over a slim
 * champagne-gold stand (a flat bar under the band, a slim rod, a round thick base); at its ends cream sleeves, out of
 * each a flat gold slider and arm down the cup's outer side to its rim's top rear (one-sided: no fork); oval cups,
 * their bodies frustums narrowing out (a wide gold rim, a cream shell, a plate domed a little, an engraved swoosh), thick grey-beige leather cushions (fine radial pleats, a grain), a fabric baffle
 * inside. Its base on y 0, its front +z (the cups to either side, x); about 0.34 m high (scaled 1.15).
 */
export function build() {

	// (colours as the close-up's, cooler and paler than they read under the shelves' warm strips: a satin cream, a
	// pale champagne close to silver, a light grey-beige cushion)
	const cream = phys( { color: '#fdfcf9', roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.2 } );
	const gold = phys( { color: '#e2d2b2', metalness: 1, roughness: 0.3 } );
	const cushion = leather( phys( { color: '#d5cec4', roughness: 0.66, sheen: 0.25, sheenColor: new THREE.Color( '#f6f0e8' ), sheenRoughness: 0.45, clearcoat: 0.12, clearcoatRoughness: 0.45 } ), { scale: 420, amount: 0.06, coat: 0.04 } );
	const lining = phys( { color: '#d8d1c6', roughness: 0.85, sheen: 0.4, sheenColor: new THREE.Color( '#ffffff' ) } );
	const cloth = phys( { color: '#d6d0c6', roughness: 0.95, sheen: 0.4, sheenColor: new THREE.Color( '#f0ebe4' ) } );
	const groove = phys( { color: '#e9e5de', roughness: 0.5 } );
	for ( const m of [ cream, gold, cushion, lining, cloth, groove ] ) m.side = THREE.DoubleSide;
	const group = new THREE.Group(), mesh = ( g, m, to = group ) => { const o = new THREE.Mesh( g, m ); o.castShadow = o.receiveShadow = true; to.add( o ); return o; };
	const cyc = 0.115, cx = 0.084, su = 0.052, sv = 0.064;		// (the cups' middle, their cushions' faces' x ± 0.05; their half axes)
	const yc = 0.235, ax = 0.113, ay = 0.09;		// (the band: a half ellipse as wide as the cups' outer faces, from its ends at yc)
	// the headband: a wide thin flat shell, a flat lining flush under it
	const band = [], out = [];
	for ( let k = 0; k <= 64; ++ k ) { const q = Math.PI * k / 64; band.push( new THREE.Vector3( ax * Math.cos( q ), yc + ay * Math.sin( q ), 0 ) ); out.push( new THREE.Vector3( Math.cos( q ) / ax, Math.sin( q ) / ay, 0 ).normalize() ); }
	mesh( sweep( band, out, rrectLoop( 0.007, 0.042, 0.003 ) ), cream );
	mesh( sweep( band.slice( 4, - 4 ), out.slice( 4, - 4 ), rrectLoop( 0.004, 0.036, 0.0018 ).map( ( [ a, b ] ) => [ a - 0.0052, b ] ) ), lining );
	for ( const s of [ 1, - 1 ] ) {

		const x = s * ax;
		// a sleeve at the band's end (a screw's dimple); out of it a flat champagne slider, then an arm down the cup's
		// outer side, bending in to its gold rim's top rear (one-sided: no fork)
		mesh( new RoundedBoxGeometry( 0.012, 0.032, 0.044, 3, 0.004 ).translate( x, yc - 0.014, 0 ), cream );
		mesh( new THREE.CylinderGeometry( 0.0022, 0.0022, 0.002, 12 ).rotateZ( Math.PI / 2 ).translate( x + s * 0.0062, yc - 0.018, 0.009 ), gold );
		const arm = [], y0 = yc - 0.03, y1 = cyc + sv * 0.78, xe = s * ( cx + 0.012 );
		for ( let k = 0; k <= 16; ++ k ) { const u = k / 16; arm.push( new THREE.Vector3( x + ( xe - x ) * u * u, y0 + ( y1 - y0 ) * u, - 0.01 * u ) ); }
		mesh( sweep( arm, new THREE.Vector3( 0, 0, 1 ), rrectLoop( 0.018, 0.0045, 0.0018 ) ), gold );
		for ( const dy of [ 0.006, 0.013 ] ) mesh( new THREE.CylinderGeometry( 0.0016, 0.0016, 0.0052, 10 ).rotateZ( Math.PI / 2 ).translate( x, y0 - dy, 0 ), groove );		// (its adjustment holes)
		// the cup, built round +z (its cushion's face at −z, its plate at +z) and turned to face the other: its body a
		// frustum narrowing out from the cushion (a wide gold rim, then the cream shell), its plate domed a little
		const cup = new THREE.Group();
		mesh( ovalLathe( [ [ 1.0, 0.001 ], [ 1.012, 0.004 ], [ 1.0, 0.012 ], [ 0.965, 0.018 ] ], su, sv ), gold, cup );
		mesh( ovalLathe( [ [ 0.965, 0.018 ], [ 0.92, 0.025 ], [ 0.86, 0.031 ], [ 0.8, 0.0335 ], [ 0.6, 0.036 ], [ 0.3, 0.0372 ], [ 0, 0.0375 ] ], su, sv ), cream, cup );
		mesh( ovalLathe( [ [ 0.965, 0.0 ], [ 0.995, 0.0015 ] ], su, sv ), cream, cup );
		{		// an engraved swoosh on the plate

			const arc = [];
			for ( let k = 0; k <= 32; ++ k ) { const q = Math.PI * ( 0.9 + 0.75 * k / 32 ), r = 0.46 + 0.05 * k / 32; arc.push( new THREE.Vector3( r * su * Math.cos( q ), r * sv * Math.sin( q ), 0.0366 ) ); }
			mesh( sweep( arc, new THREE.Vector3( 0, 0, 1 ), rrectLoop( 0.0008, 0.0016, 0.0003, 2 ) ), groove, cup );

		}
		// the cushion: thick and full, its hole small (under half its width), fine radial pleats on its outer wall
		const pleat = ( q, j ) => [ 0, 0.5, 1, 1, 0.7, 0.3, 0, 0, 0, 0 ][ j ] * 0.00035 * ( Math.sin( 88 * q ) + 0.4 * Math.sin( 37 * q + 1.3 ) );
		mesh( ovalLathe( [ [ 0.975, 0.001 ], [ 1.03, - 0.008 ], [ 1.045, - 0.019 ], [ 1.01, - 0.029 ], [ 0.9, - 0.0355 ], [ 0.72, - 0.037 ], [ 0.56, - 0.034 ], [ 0.47, - 0.025 ], [ 0.44, - 0.013 ], [ 0.45, - 0.002 ] ], su, sv, 192, pleat ), cushion, cup );
		mesh( ovalLathe( [ [ 0.47, - 0.003 ], [ 0.25, - 0.0035 ], [ 0, - 0.0035 ] ], su, sv, 64 ), cloth, cup );
		cup.rotation.y = s * Math.PI / 2; cup.position.set( s * cx, cyc, 0 );
		group.add( cup );

	}
	// the stand: a round thick base (a rounded edge), a collar, a slim rod, a flat bar under the band's top
	mesh( ovalLathe( [ [ 0, 0.0 ], [ 0.97, 0.0 ], [ 1.0, 0.003 ], [ 1.0, 0.009 ], [ 0.97, 0.013 ], [ 0.9, 0.0145 ], [ 0.2, 0.0155 ], [ 0, 0.0155 ] ], 0.085, 0.085, 96 ).rotateX( - Math.PI / 2 ), gold );
	mesh( new THREE.CylinderGeometry( 0.006, 0.009, 0.01, 24 ).translate( 0, 0.02, 0 ), gold );
	const top = yc + ay - 0.0125;		// (the bar's underside: under the lining)
	mesh( new THREE.CylinderGeometry( 0.0032, 0.0032, top - 0.025, 16 ).translate( 0, 0.025 + ( top - 0.025 ) / 2, 0 ), gold );
	const sad = [];
	for ( let k = 0; k <= 16; ++ k ) { const q = Math.PI * ( 0.5 + 0.12 * ( k / 8 - 1 ) ); sad.push( new THREE.Vector3( ( ax - 0.0105 ) * Math.cos( q ), yc + ( ay - 0.0105 ) * Math.sin( q ), 0 ) ); }
	mesh( sweep( sad, sad.map( p => new THREE.Vector3( p.x, p.y - yc, 0 ).normalize() ), rrectLoop( 0.004, 0.03, 0.0018 ) ), gold );
	group.scale.setScalar( 1.15 );		// (as the close-up's: about as tall as the record beside it)
	return group;

}
