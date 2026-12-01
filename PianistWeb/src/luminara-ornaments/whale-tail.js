/**
 * The whale tail: a polished gold whale's tail rising from a white marble block, as the close-up 22a45a68 (the right
 * panel's top shelf, right). Its inventory: Footages.local/render/luminara-ornaments-1201/whale-tail/inventory.md.
 * The tail one continuous solid (tailGeometry): its outline as the close-up's (the right lobe higher and broader, a
 * shallow notch, the left lobe's tip curling back), inflated to a lens (thick along the stem, thinning to the tips,
 * rounded to its rim: welded, smooth normals); the block a shallow marble slab with rounded edges, its veins a canvas
 * texture. Base on y 0, centred, front +z; about 0.31 m high, 0.30 wide (the venue scales it: PROC_SCALE).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { phys } from './common.js';

const S = 0.0021, KX = S * 1.05 * 1.02, KY = S * 1.1, BLOCK = { w: 0.21, h: 0.055, d: 0.1 };		// (m per px in the close-up; the span a little narrower, the tail taller: the whole's w/h as the room's view of the close-up)
// the close-up's pixels (its crop x 1480, y 170): the stem's centre at x 91, the block's top at y 116
const P = ( x, y ) => new THREE.Vector2( ( x - 91 ) * KX, BLOCK.h + ( 116 - y ) * KY );
// the whole tail's outline (px, clockwise from the stem's right foot, down in the block): its stem, the right lobe's
// lower edge to its tip, its upper edge back to the shallow notch, the left lobe's upper edge to its tip, its lower
// edge back down the stem
const OUTLINE = [
	[ 102, 121 ], [ 101, 108 ], [ 102, 96 ], [ 106, 83 ], [ 114, 71 ], [ 126, 58 ], [ 140, 43 ], [ 151, 26 ], [ 158, 12 ], [ 161, 4 ],
	[ 150, 10 ], [ 132, 18 ], [ 113, 25 ], [ 96, 32 ], [ 85, 40 ], [ 80, 49 ],
	[ 72, 48 ], [ 56, 45 ], [ 36, 43 ], [ 16, 41 ], [ 4, 41 ],
	[ 8, 47 ], [ 22, 55 ], [ 38, 63 ], [ 52, 70 ], [ 64, 79 ], [ 73, 89 ], [ 79, 99 ], [ 80, 108 ], [ 80, 121 ],
];

/** Distance from p to segment ab, and the nearest point. */
function toSegment( p, a, b ) {

	const ab = b.clone().sub( a ), t = Math.max( 0, Math.min( 1, p.clone().sub( a ).dot( ab ) / ab.lengthSq() ) ), q = a.clone().addScaledVector( ab, t );
	return [ p.distanceTo( q ), q ];

}

/**
 * The tail, one closed smooth solid: its outline (resampled smooth) filled by a grid, the grid's two faces lifted
 * either side of a bent mid-surface by a lens profile (its half thickness T, thickest along the stem, thinning to the
 * lobes' tips; rounded over D to zero at the outline: its rim's normals in the plane, no edge), the grid's points just
 * outside the outline snapped onto it and shared by both faces (welded: smooth normals everywhere).
 */
function tailGeometry( step = 0.6 ) {

	const curve = new THREE.CatmullRomCurve3( OUTLINE.map( ( [ x, y ] ) => { const p = P( x, y ); return new THREE.Vector3( p.x, p.y, 0 ); } ), true, 'centripetal', 0.5 );
	const ring = curve.getSpacedPoints( 1200 ).slice( 0, 1200 ).map( v => new THREE.Vector2( v.x, v.y ) );
	const inside = p => { let c = false; for ( let i = 0, j = ring.length - 1; i < ring.length; j = i ++ ) { const a = ring[ i ], b = ring[ j ]; if ( ( a.y > p.y ) !== ( b.y > p.y ) && p.x < ( b.x - a.x ) * ( p.y - a.y ) / ( b.y - a.y ) + a.x ) c = ! c; } return c; };
	const nearest = p => { let best = [ Infinity, null ]; for ( let i = 0; i < ring.length; ++ i ) { const r = toSegment( p, ring[ i ], ring[ ( i + 1 ) % ring.length ] ); if ( r[ 0 ] < best[ 0 ] ) best = r; } return best; };
	const foot0 = P( 91, 121 ), foot1 = P( 91, 76 );		// (the stem's axis: thickest along it)
	const T = p => { const [ r ] = toSegment( p, foot0, foot1 ); return 0.004 + 0.0095 * Math.exp( - ( ( r / 0.075 ) ** 2 ) ); };
	const D = 0.022;
	const bend = p => { const u = p.x / 0.15; return u > 0 ? 0.012 * u * u : - 0.024 * u * u; };		// (the right lobe's face a little concave to the viewer, the left's tip curling back)
	// the grid (px steps), each point: inside (two vertices, front and back) or snapped (one, shared)
	const b = new THREE.Box2().setFromPoints( ring ), dx = step * KX, dy = step * KY;
	const NX = Math.ceil( ( b.max.x - b.min.x ) / dx ) + 3, NY = Math.ceil( ( b.max.y - b.min.y ) / dy ) + 3, x0 = b.min.x - dx, y0 = b.min.y - dy;
	const kind = new Int8Array( NX * NY ), pts = [];
	for ( let j = 0; j < NY; ++ j ) for ( let i = 0; i < NX; ++ i ) { const p = new THREE.Vector2( x0 + i * dx, y0 + j * dy ); pts.push( p ); kind[ j * NX + i ] = inside( p ) ? 1 : 0; }
	for ( let j = 0; j < NY; ++ j ) for ( let i = 0; i < NX; ++ i ) {

		const k = j * NX + i;
		if ( kind[ k ] ) continue;
		let near = false;
		for ( let a = - 1; a <= 1 && ! near; ++ a ) for ( let c = - 1; c <= 1; ++ c ) { const ii = i + a, jj = j + c; if ( ii >= 0 && jj >= 0 && ii < NX && jj < NY && kind[ jj * NX + ii ] === 1 ) { near = true; break; } }
		if ( near ) { pts[ k ] = nearest( pts[ k ] )[ 1 ]; kind[ k ] = 2; }

	}
	const pos = [], front = new Int32Array( NX * NY ).fill( - 1 ), back = new Int32Array( NX * NY ).fill( - 1 );
	for ( let k = 0; k < NX * NY; ++ k ) {

		if ( ! kind[ k ] ) continue;
		const p = pts[ k ], z = bend( p );
		if ( kind[ k ] === 2 ) { front[ k ] = back[ k ] = pos.length / 3; pos.push( p.x, p.y, z ); continue; }
		const d = nearest( p )[ 0 ], e = 1 - Math.min( d / D, 1 ), h = T( p ) * Math.sqrt( 1 - e * e );
		front[ k ] = pos.length / 3; pos.push( p.x, p.y, z + h );
		back[ k ] = pos.length / 3; pos.push( p.x, p.y, z - h );

	}
	const idx = [];
	for ( let j = 0; j < NY - 1; ++ j ) for ( let i = 0; i < NX - 1; ++ i ) {

		const a = j * NX + i, c = [ a, a + 1, a + NX + 1, a + NX ];
		if ( c.some( k => ! kind[ k ] ) || c.every( k => kind[ k ] === 2 ) ) continue;
		const [ f0, f1, f2, f3 ] = c.map( k => front[ k ] ), [ b0, b1, b2, b3 ] = c.map( k => back[ k ] );
		// (split along the diagonal not joining two rim points: no slivers, no teeth along the outline)
		if ( kind[ c[ 0 ] ] === 2 && kind[ c[ 2 ] ] === 2 ) idx.push( f0, f1, f3, f1, f2, f3, b0, b3, b1, b1, b3, b2 );
		else idx.push( f0, f1, f2, f0, f2, f3, b0, b2, b1, b0, b3, b2 );

	}
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) ); g.setIndex( idx ); g.computeVertexNormals();
	return g;

}

/** White marble: faint grey veins on near-white (a canvas, sRGB). */
function marbleTexture( seed = 5 ) {

	const N = 512, cv = document.createElement( 'canvas' ); cv.width = cv.height = N;
	const g = cv.getContext( '2d' );
	g.fillStyle = '#f4f2ee'; g.fillRect( 0, 0, N, N );
	let sd = seed;
	const rnd = () => ( sd = ( sd * 16807 ) % 2147483647 ) / 2147483647;
	for ( let k = 0; k < 900; ++ k ) { g.fillStyle = `rgba(${ 200 + 40 * rnd() | 0 },${ 200 + 40 * rnd() | 0 },${ 205 + 40 * rnd() | 0 },0.05)`; g.beginPath(); g.arc( N * rnd(), N * rnd(), 6 + 30 * rnd(), 0, 2 * Math.PI ); g.fill(); }		// (clouding)
	for ( let k = 0; k < 9; ++ k ) {		// (veins: wandering lines, thin and faint, a few branching)

		let x = N * rnd(), y = N * rnd(), a = 2 * Math.PI * rnd();
		g.strokeStyle = `rgba(110,108,112,${ 0.22 + 0.25 * rnd() })`; g.lineWidth = 0.6 + 1.4 * rnd();
		g.beginPath(); g.moveTo( x, y );
		for ( let s = 0; s < 70; ++ s ) { a += ( rnd() - 0.5 ) * 0.7; x += 6 * Math.cos( a ); y += 6 * Math.sin( a ); g.lineTo( x, y ); }
		g.stroke();

	}
	const t = new THREE.CanvasTexture( cv );
	t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
	return t;

}

export function build() {

	const gold = phys( { color: '#ffe3b0', metalness: 1, roughness: 0.25, side: THREE.DoubleSide } );		// (satin-polished pale gold)
	gold.name = 'whale-gold';
	const marble = phys( { color: '#ffffff', map: marbleTexture(), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.12 } );
	marble.name = 'whale-marble';
	const group = new THREE.Group();
	const mesh = ( g, m ) => { const o = new THREE.Mesh( g, m ); o.castShadow = o.receiveShadow = true; group.add( o ); return o; };
	mesh( new RoundedBoxGeometry( BLOCK.w, BLOCK.h, BLOCK.d, 3, 0.005 ).translate( 0, BLOCK.h / 2, 0 ), marble );
	mesh( tailGeometry(), gold );
	return group;

}
