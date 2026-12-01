/**
 * vinyl: a black vinyl record standing in a thin brass wire display stand, as the close-up 22a45a68 (the right
 * panel's middle shelf, its left; inventory: Footages.local/render/luminara-ornaments-1201/vinyl/inventory.md).
 * The disc: rings with u round it, v out; an anisotropy map along u (its grooves: the fan-shaped highlight), bands by
 * its tracks, a roughness map; near black, a satin clear coat (not a mirror); a matt pale tan paper label with print
 * (a canvas), a centre hole with an eyelet. The stand: an easel of 3.5 mm wire (splayed front legs, a lip bar bowed
 * forward, side rails, rear legs propping the disc's back, a cradle bar under its foot, floor rails). Base on y 0, centred, its face +z; Ø 0.35 m, about 0.37 m high.
 */
import * as THREE from 'three';
import { phys } from './common.js';

const RD = 0.175, RL = 0.057, TH = 0.002;		// (the disc's radius, its label's, its thickness)

/** The disc's faces (both sides) as rings: u round (16 repeats of the maps), v from the label out. */
function discGeometry( r0, r1, NA = 192, NR = 48 ) {

	const P = [], UV = [], I = [];
	for ( const side of [ 1, - 1 ] ) {

		const base = P.length / 3;
		for ( let j = 0; j <= NR; ++ j ) for ( let i = 0; i <= NA; ++ i ) {

			const a = 2 * Math.PI * i / NA, r = r0 + ( r1 - r0 ) * j / NR;
			P.push( r * Math.cos( a ), r * Math.sin( a ), side * TH / 2 ); UV.push( i / NA * 16, j / NR );

		}
		for ( let j = 0; j < NR; ++ j ) for ( let i = 0; i < NA; ++ i ) {

			const a = base + j * ( NA + 1 ) + i, b = a + 1, c = a + NA + 1, d = c + 1;
			if ( side > 0 ) I.push( a, b, d, a, d, c ); else I.push( a, d, b, a, c, d );

		}

	}
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setAttribute( 'uv', new THREE.Float32BufferAttribute( UV, 2 ) ); g.setIndex( I ); g.computeVertexNormals();
	return g;

}

/** Along v (out from the label): the grooves' strength (anisotropy b) and roughness, 1 × N, linear. */
function grooveMaps() {

	const N = 512, an = new Uint8Array( 4 * N ), ro = new Uint8Array( 4 * N );
	const lead = v => v < 0.07 || v > 0.965;		// (the run-in round the label, the rim's lead-in: smooth)
	const tracks = [ 0.07, 0.25, 0.43, 0.6, 0.78, 0.965 ];
	for ( let j = 0; j < N; ++ j ) {

		const v = j / ( N - 1 );
		let s = lead( v ) ? 0.35 : 1, rough = lead( v ) ? 0.3 : 0.42;
		for ( const t of tracks.slice( 1, - 1 ) ) { const d = Math.abs( v - t ); if ( d < 0.004 ) { s = 0.55; rough = 0.3; } }		// (the gaps between tracks: a little smoother; faint, as the close-up's)
		s *= 0.85 + 0.15 * Math.sin( v * 900 );		// (fine ripple: the grooves' pitch, below the eye)
		an.set( [ 255, 128, Math.round( 255 * s ), 255 ], 4 * j );
		const r8 = Math.round( 255 * rough );
		ro.set( [ r8, r8, r8, 255 ], 4 * j );

	}
	const tex = d => { const t = new THREE.DataTexture( d, 1, N ); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
	return { an: tex( an ), ro: tex( ro ) };

}

/** The label: pale tan paper with print (a logo, two lines, a rim line), its centre hole; drawn on a canvas. */
function labelTexture() {

	const S = 512, c = document.createElement( 'canvas' ); c.width = c.height = S;
	const x = c.getContext( '2d' ), m = S / 2;
	const g = x.createRadialGradient( m, m, 10, m, m, m ); g.addColorStop( 0, '#dcc19a' ); g.addColorStop( 1, '#cfae80' );
	x.fillStyle = g; x.fillRect( 0, 0, S, S );
	x.strokeStyle = 'rgba(120,90,55,0.55)'; x.lineWidth = 3; x.beginPath(); x.arc( m, m, m - 14, 0, 2 * Math.PI ); x.stroke();		// (a rim line)
	x.fillStyle = 'rgba(95,70,45,0.75)'; x.textAlign = 'center'; x.textBaseline = 'middle';
	x.beginPath(); x.arc( m, m - 150, 16, 0, 2 * Math.PI ); x.fill();		// (the logo: a small mark)
	x.font = '600 30px serif'; x.fillText( 'LUMINARA', m, m - 105 );
	x.font = '22px serif'; x.fillText( 'SIDE A  ·  33⅓ RPM', m - 110, m, 150 ); x.fillText( 'STEREO', m + 120, m );
	x.font = 'italic 24px serif'; x.fillText( 'Nocturne in E-flat', m, m + 80 );
	x.font = '18px serif'; x.fillText( 'Op. 9 No. 2', m, m + 112 ); x.fillText( '— 1 —', m, m + 160 );
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

/** A tube along points (rounded bends), a wire's. */
const wire = ( pts, r = 0.00175 ) => new THREE.TubeGeometry( new THREE.CatmullRomCurve3( pts.map( p => new THREE.Vector3( ...p ) ), false, 'catmullrom', 0.02 ), Math.max( 24, pts.length * 12 ), r, 8, false );

export function build() {

	const { an, ro } = grooveMaps();
	const vinyl = phys( { color: '#161412', metalness: 0, roughness: 0.42, roughnessMap: ro, anisotropy: 0.95, anisotropyRotation: 0, anisotropyMap: an,
		clearcoat: 0.15, clearcoatRoughness: 0.35, specularIntensity: 0.85, envMapIntensity: 0.7, side: THREE.DoubleSide } );
	const edge = phys( { color: '#101011', roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.5 } );
	const paper = phys( { color: '#ffffff', map: labelTexture(), roughness: 0.6, sheen: 0.2, sheenColor: new THREE.Color( '#fff2dc' ) } );
	const hole = phys( { color: '#1a1712', roughness: 0.6 } );
	const brass = phys( { color: '#d9b77c', metalness: 1, roughness: 0.3 } );
	const group = new THREE.Group(), add = ( g, m, to = group ) => { const o = new THREE.Mesh( g, m ); o.castShadow = o.receiveShadow = true; to.add( o ); return o; };
	// the disc, built round +z, then leant back and stood in the cradle
	const disc = new THREE.Group();
	add( discGeometry( RL, RD ), vinyl, disc );
	add( new THREE.CylinderGeometry( RD, RD, TH, 192, 1, true ).rotateX( Math.PI / 2 ), edge, disc );
	add( new THREE.CylinderGeometry( RD - 0.0025, RD - 0.0025, TH + 0.0008, 192, 1, true ).rotateX( Math.PI / 2 ), edge, disc );		// (the rim's bead, a hair proud)
	for ( const side of [ 1, - 1 ] ) {

		const lab = new THREE.RingGeometry( 0.0036, RL, 96, 2 ).translate( 0, 0, side * ( TH / 2 + 0.00015 ) );
		if ( side < 0 ) lab.rotateY( Math.PI );
		add( lab, paper, disc );
		add( new THREE.RingGeometry( 0.0036, 0.0058, 32 ).translate( 0, 0, side * ( TH / 2 + 0.0003 ) ).rotateY( side < 0 ? Math.PI : 0 ), brass, disc );		// (the eyelet)

	}
	add( new THREE.CylinderGeometry( 0.0036, 0.0036, TH + 0.001, 24, 1, true ).rotateX( Math.PI / 2 ), hole, disc );
	const tilt = THREE.MathUtils.degToRad( 8 ), foot = 0.017, zc = 0.0, r0 = () => 0.0018;		// (leant back; its foot in the cradle, 17 mm up)
	disc.rotation.x = - tilt;
	disc.position.set( 0, foot + RD * Math.cos( tilt ), zc - RD * Math.sin( tilt ) );
	group.add( disc );
	// the stand, an easel of 3.5 mm brass wire (the close-up's, 8× crop): at the front a frame, its legs splaying out to
	// the foot, its top a lip bar bowed forward just before the disc's lower edge; from each front leg a side rail back
	// to a rear leg, which props the disc's back at its top and splays back to the shelf; a cradle bar under the
	// disc's foot between the side rails; floor rails along each side
	const backAt = y => zc - ( y - foot ) * Math.tan( tilt ) - TH / 2 - 0.002;		// (the disc's back face's z at height y, a hair behind)
	const W = 0.05, Wf = 0.068, zf = 0.016, yl = 0.072, yr = 0.06, zr = - 0.085, ys = 0.028;
	add( wire( [ [ - Wf, r0(), zf + 0.006 ], [ - W - 0.002, yl - 0.012, zf ], [ - W + 0.003, yl - 0.002, zf + 0.002 ], [ - W + 0.012, yl, zf + 0.006 ], [ 0, yl + 0.001, zf + 0.012 ], [ W - 0.012, yl, zf + 0.006 ], [ W - 0.003, yl - 0.002, zf + 0.002 ], [ W + 0.002, yl - 0.012, zf ], [ Wf, r0(), zf + 0.006 ] ] ), brass );		// (the front frame: splayed legs, the bowed lip)
	for ( const s of [ 1, - 1 ] ) {

		const xf = s * ( W + ( Wf - W ) * ys / yl );		// (the front leg's x at the side rail's height)
		add( wire( [ [ xf, ys, zf + 0.004 ], [ s * W * 0.98, ys, backAt( ys ) - 0.004 ], [ s * W * 1.02, ys, zr * 0.55 ] ], 0.0016 ), brass );		// (a side rail back to the rear leg)
		add( wire( [ [ s * W * 0.95, yr, backAt( yr ) ], [ s * W * 1.02, ys, zr * 0.55 ], [ s * W * 1.08, r0(), zr ] ] ), brass );		// (the rear leg: the disc's back on its top, splaying back)
		add( new THREE.SphereGeometry( 0.0024, 12, 8 ).translate( s * W * 0.95, yr, backAt( yr ) ), brass );
		add( wire( [ [ s * Wf, r0(), zf + 0.006 ], [ s * W * 1.08, r0(), zr ] ], 0.0015 ), brass );		// (a floor rail)
		add( new THREE.SphereGeometry( 0.0027, 12, 8 ).translate( s * Wf, 0.0027, zf + 0.006 ), brass );		// (the feet)
		add( new THREE.SphereGeometry( 0.0027, 12, 8 ).translate( s * W * 1.08, 0.0027, zr ), brass );

	}
	add( wire( [ [ - W * 0.98, foot - 0.0018, zc + 0.006 ], [ - W * 0.6, foot - 0.0018, zc + 0.008 ], [ W * 0.6, foot - 0.0018, zc + 0.008 ], [ W * 0.98, foot - 0.0018, zc + 0.006 ] ], 0.0016 ), brass );		// (the cradle under its foot)
	add( wire( [ [ - W * 0.98, foot - 0.0018, zc + 0.006 ], [ - W * 0.99, ys, backAt( ys ) - 0.004 ] ], 0.0014 ), brass );		// (the cradle's hangers to the side rails)
	add( wire( [ [ W * 0.98, foot - 0.0018, zc + 0.006 ], [ W * 0.99, ys, backAt( ys ) - 0.004 ] ], 0.0014 ), brass );
	// centred in x and z
	const b = new THREE.Box3().setFromObject( group ), c = b.getCenter( new THREE.Vector3() );
	for ( const o of group.children ) o.position.x -= c.x, o.position.z -= c.z;
	group.userData.size = b.getSize( new THREE.Vector3() ).toArray();
	return group;

}
