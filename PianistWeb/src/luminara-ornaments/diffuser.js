/**
 * The reed diffuser, from the close-up 22a45a68 (its right panel's middle shelf; its detail inventory:
 * Footages.local/render/luminara-ornaments-1201/diffuser/inventory.md): a square clear glass bottle (105 × 105 ×
 * 113 mm, its shoulders rounded, a thick clear base), pale liquid nearly to its shoulder, a small white paper
 * cream-white paper label on its front, a polished collar (Ø 55, 34 mm: silver at its top grading to gold below)
 * on its short neck, seven matte black-brown fibre reeds (Ø 5 mm, tapering a little; uneven in length
 * and angle) fanning out of it to about 170 mm, their tips at about 0.39 m. Base on y 0, front +z; at the close-up's
 * real size (the venue scales it: PROC_SCALE).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { phys } from './common.js';
import { clearMaterial, setClearMode } from '../clearglass.js';

/** The label's print: faint grey, a small mark and two lines of text (no legible words: a perfumer's label). */
function labelTexture() {

	const c = document.createElement( 'canvas' ); c.width = 384; c.height = 180;
	const g = c.getContext( '2d' );
	g.fillStyle = '#fdfaf4'; g.fillRect( 0, 0, c.width, c.height );		// (cream-white paper)
	g.fillStyle = '#7d756b'; g.font = 'italic 30px serif'; g.textAlign = 'center';
	g.fillText( 'Lumière', c.width / 2, 56 );
	g.fillStyle = '#8f877c'; g.font = '16px sans-serif';
	g.fillText( 'AMBER · WHITE TEA', c.width / 2, 98 );
	g.font = '12px sans-serif'; g.fillText( 'REED DIFFUSER  200 ML', c.width / 2, 138 );
	g.fillStyle = '#a69d91'; g.fillRect( 80, 114, c.width - 160, 1 );
	const t = new THREE.CanvasTexture( c );
	t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

export function build() {

	const group = new THREE.Group(), mesh = ( g, m ) => { const o = new THREE.Mesh( g, m ); group.add( o ); return o; };
	const W = 0.105, H = 0.113, base = 0.015, wall = 0.004;
	const glass = clearMaterial( { ior: 1.5, roughness: 0.02, thickness: 0.012, dispersion: 0.6, tint: '#fbf4ee', haze: 0.08 } );
	const thick = clearMaterial( { ior: 1.5, roughness: 0.03, thickness: base, dispersion: 0.6, tint: '#f7efe8', haze: 0.12 } );
	const liquid = clearMaterial( { ior: 1.36, roughness: 0.0, thickness: W - 2 * wall, dispersion: 0.2, tint: '#ffe8dc', attenuationDistance: 0.5, haze: 0.16 } );		// (a blush, as the close-up's body)
	for ( const m of [ glass, thick, liquid ] ) setClearMode( m, false );		// (the fast mode until the venue sets its own)
	// the collar: polished, silver at its top grading to gold below (vertex colour over a white metal)
	const metal = phys( { color: '#ffffff', vertexColors: true, metalness: 0.75, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.08 } );		// (not wholly metal: fully it mirrored the shelf's dark gaps and read near black)
	const silver = new THREE.Color( '#ecebe8' ), goldC = new THREE.Color( '#e8c88e' );
	const graded = g => {		// (by the vertex's height in the collar, H .. H + 0.032)

		const p = g.attributes.position, col = [], c = new THREE.Color();
		for ( let i = 0; i < p.count; ++ i ) { const t = THREE.MathUtils.smoothstep( p.getY( i ), H + 0.006, H + 0.026 ); c.copy( goldC ).lerp( silver, t ); col.push( c.r, c.g, c.b ); }
		g.setAttribute( 'color', new THREE.Float32BufferAttribute( col, 3 ) );
		return g;

	};
	const reed = phys( { color: '#221d19', roughness: 0.88 } );		// (black-brown fibre, matte)
	const paper = phys( { map: labelTexture(), roughness: 0.9 } );
	// the bottle: its walls (a rounded box), its thick clear base, the liquid in it
	mesh( new RoundedBoxGeometry( W, H, W, 4, 0.009 ).translate( 0, H / 2, 0 ), glass );
	mesh( new RoundedBoxGeometry( W - 2 * wall, base, W - 2 * wall, 2, 0.004 ).translate( 0, base / 2 + 0.001, 0 ), thick );
	const lh = 0.88 * ( H - base - 0.012 );		// (nearly to the shoulder, as the close-up's)
	mesh( new RoundedBoxGeometry( W - 2 * wall - 0.001, lh, W - 2 * wall - 0.001, 2, 0.004 ).translate( 0, base + 0.001 + lh / 2, 0 ), liquid );
	// the label: on the front, upper middle
	mesh( new THREE.PlaneGeometry( 0.075, 0.035 ).translate( 0, 0.062, W / 2 + 0.0006 ), paper );		// (its middle 62 mm up)
	// the neck (glass) and the collar on it, a thin lip at its top
	mesh( new THREE.CylinderGeometry( 0.019, 0.021, 0.008, 32 ).translate( 0, H + 0.002, 0 ), glass );
	mesh( graded( new THREE.CylinderGeometry( 0.0272, 0.0275, 0.031, 48, 8, true ).translate( 0, H + 0.0155, 0 ) ), metal );
	mesh( graded( new THREE.TorusGeometry( 0.0265, 0.0018, 8, 48 ).rotateX( Math.PI / 2 ).translate( 0, H + 0.031, 0 ) ), metal );
	mesh( graded( new THREE.RingGeometry( 0.006, 0.0265, 48 ).rotateX( - Math.PI / 2 ).translate( 0, H + 0.0315, 0 ) ), metal );
	mesh( graded( new THREE.CylinderGeometry( 0.0272, 0.0272, 0.0015, 48 ).translate( 0, H + 0.0008, 0 ) ), metal );
	// the reeds: Ø 5 mm (measured against the bottle: a reed about 4 % of its 105 mm; 8 mm read twice as heavy), out of the collar's opening fanning out, their tips spread
	// about ±85 mm across, a little in depth, at uneven heights and angles (as the close-up's: seven, none parallel);
	// each a little thinner at its tip, a little thicker or thinner than the next; below the collar a bundle into the liquid
	const top = H + 0.032, tips = [ [ - 0.086, 0.012, 0.366 ], [ - 0.047, - 0.022, 0.394 ], [ - 0.031, 0.024, 0.381 ], [ 0.007, - 0.009, 0.401 ], [ 0.027, 0.02, 0.386 ], [ 0.054, - 0.017, 0.377 ], [ 0.088, 0.004, 0.362 ] ];
	const girth = [ 1.0, 0.92, 1.05, 0.96, 1.0, 1.08, 0.94 ], feet = [ [ - 0.008, 0.004 ], [ - 0.004, - 0.008 ], [ - 0.002, 0.006 ], [ 0.0005, - 0.001 ], [ 0.003, 0.008 ], [ 0.006, - 0.006 ], [ 0.009, 0.003 ] ];
	tips.forEach( ( [ x, z, y ], i ) => {

		const r = 0.0026 * girth[ i ], [ fx, fz ] = feet[ i ];
		const p0 = new THREE.Vector3( fx * 1.6, top - 0.03, fz * 1.6 ), b = new THREE.Vector3( x, y, z );
		for ( const [ a, e, r0, r1 ] of [ [ new THREE.Vector3( fx * 1.3, 0.03, fz * 1.3 ), p0, r, r ], [ p0, b, r, 0.82 * r ] ] ) {

			const d = e.clone().sub( a ), g = new THREE.CylinderGeometry( r1, r0, d.length() + 0.002, 10 ).translate( 0, d.length() / 2, 0 );
			const o = mesh( g, reed );
			o.position.copy( a ); o.quaternion.setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), d.normalize() );

		}

	} );
	group.traverse( o => { if ( o.isMesh ) o.castShadow = o.receiveShadow = true; } );
	return group;

}
