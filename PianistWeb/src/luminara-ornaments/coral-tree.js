/**
 * The silver coral tree on a gold drum, as the close-up 22a45a68 (the right one's cabinet top; its detail inventory:
 * Footages.local/render/luminara-ornaments-1201/coral-tree): a polished pale-gold drum (Ø 0.133 m, 0.036 m high), a
 * single slender trunk splitting ~0.07 m above it, a rounded open crown of wiggly coral twigs (seeded recursive
 * branching, flattened towards the viewer), knobbed tips; satin silver. 0.354 m high, 0.25 m wide.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { phys } from './common.js';

const H = 0.354, W = 0.25, BASE_R = 0.0665, BASE_H = 0.036;

/** A tube along points with a radius per point (tapered), `radial` sides, open ends. */
function taperTube( pts, radii, radial = 5 ) {

	const P = [], I = [], n = pts.length, T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3();
	for ( let i = 0; i < n; ++ i ) {

		T.subVectors( pts[ Math.min( i + 1, n - 1 ) ], pts[ Math.max( i - 1, 0 ) ] ).normalize();
		up.set( 0, 0, 1 ); if ( Math.abs( T.z ) > 0.9 ) up.set( 1, 0, 0 );
		N.crossVectors( T, up ).normalize(); B.crossVectors( T, N );
		for ( let k = 0; k < radial; ++ k ) { const a = 2 * Math.PI * k / radial, c = Math.cos( a ) * radii[ i ], s = Math.sin( a ) * radii[ i ]; P.push( pts[ i ].x + c * N.x + s * B.x, pts[ i ].y + c * N.y + s * B.y, pts[ i ].z + c * N.z + s * B.z ); }

	}
	for ( let i = 0; i < n - 1; ++ i ) for ( let k = 0; k < radial; ++ k ) { const a = i * radial + k, b = i * radial + ( k + 1 ) % radial; I.push( a, b, b + radial, a, b + radial, a + radial ); }
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setIndex( I ); g.computeVertexNormals();
	return g;

}

/** The skeleton: branches as polylines with radii, from a seeded recursion; tips listed. */
function skeleton( seed ) {

	let sd = seed;
	const rnd = () => ( sd = ( sd * 16807 ) % 2147483647 ) / 2147483647;
	const branches = [], tips = [];
	const grow = ( p0, dir, len, r0, depth ) => {

		const segs = depth < 2 ? 6 : 4, pts = [ p0.clone() ], radii = [ r0 ], d = dir.clone(), p = p0.clone(), r1 = Math.max( r0 * 0.84, 0.0016 );		// (twigs ~3-4 mm across: the close-up's coral, not hair)
		for ( let i = 1; i <= segs; ++ i ) {

			// a coral's wiggle: the direction turned a little at each joint, drawn back up
			d.x += ( rnd() - 0.5 ) * 0.45; d.z += ( rnd() - 0.5 ) * 0.25; d.y += ( rnd() - 0.5 ) * 0.3 + 0.1; d.normalize();
			p.addScaledVector( d, len / segs ); pts.push( p.clone() ); radii.push( r0 + ( r1 - r0 ) * i / segs );

		}
		branches.push( { pts, radii } );
		if ( depth >= 5 + ( rnd() < 0.3 ? 1 : 0 ) - ( rnd() < 0.15 ? 1 : 0 ) ) { tips.push( { p: p.clone(), r: r1 * ( 0.8 + 0.6 * rnd() ) } ); return; }		// (tips at irregular depths)
		// two or three children, spread out from the parent's line; a side twig now and then part way along
		const kids = depth < 1 ? 3 : rnd() < 0.3 ? 3 : 2;
		for ( let k = 0; k < kids; ++ k ) {

			const spread = ( depth < 1 ? 0.8 : 0.62 ) * ( kids === 2 ? ( k ? 1 : - 1 ) : k - 1 ) + ( rnd() - 0.5 ) * 0.35;
			const nd = d.clone().applyAxisAngle( new THREE.Vector3( 0, 0, 1 ), spread ).applyAxisAngle( new THREE.Vector3( 0, 1, 0 ), ( rnd() - 0.5 ) * 1.6 );
			nd.z *= 0.55; nd.normalize();
			grow( p, nd, len * ( 0.68 + 0.3 * rnd() ), r1, depth + 1 );

		}
		for ( let t = 0, nt = depth >= 1 && depth <= 4 ? ( rnd() < 0.75 ? 1 : 0 ) + ( rnd() < 0.35 ? 1 : 0 ) : 0; t < nt; ++ t ) {		// (a short side twig from the middle)

			const j = 1 + Math.floor( rnd() * ( segs - 1 ) ), at = pts[ j ], nd = d.clone().applyAxisAngle( new THREE.Vector3( 0, 0, 1 ), ( rnd() < 0.5 ? 1 : - 1 ) * ( 0.7 + 0.4 * rnd() ) );
			nd.z *= 0.6; nd.normalize();
			grow( at, nd, len * ( 0.35 + 0.3 * rnd() ), radii[ j ] * 0.8, Math.max( depth + 2, 4 ) );

		}

	};
	// the trunk to its split, then three main limbs: the outer two low and wide (the crown's level lower branches)
	const trunk = [ new THREE.Vector3( 0, 0, 0 ) ], tr = [ 0.0055 ];
	for ( let i = 1; i <= 6; ++ i ) { trunk.push( new THREE.Vector3( 0.004 * Math.sin( i * 0.9 ), 0.05 * i / 6, 0.002 * Math.sin( i * 1.7 ) ) ); tr.push( 0.0055 - 0.0008 * i / 6 ); }
	branches.push( { pts: trunk, radii: tr } );
	const top = trunk[ trunk.length - 1 ];
	// (the lowest two spread wide and flat, nearly level, then turn up: the close-up's)
	grow( top, new THREE.Vector3( - 1, 0.22, 0.05 ).normalize(), 0.07, 0.0044, 1 );
	grow( top, new THREE.Vector3( - 0.25, 1, - 0.06 ).normalize(), 0.09, 0.0046, 1 );
	grow( top, new THREE.Vector3( 0.2, 1, 0.04 ).normalize(), 0.095, 0.0048, 1 );
	grow( top, new THREE.Vector3( 1, 0.25, 0.1 ).normalize(), 0.07, 0.0044, 1 );
	grow( trunk[ 4 ], new THREE.Vector3( - 0.8, 0.6, - 0.2 ).normalize(), 0.05, 0.003, 2 );
	grow( trunk[ 5 ], new THREE.Vector3( 0.75, 0.65, 0.25 ).normalize(), 0.05, 0.003, 2 );
	return { branches, tips };

}

/** An icosphere welded, its normals smooth. */
const mergeVerticesOf = g => { const m = mergeVertices( g ); m.computeVertexNormals(); return m; };

export function build() {

	const silver = phys( { color: '#f4f1ec', metalness: 1, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.15 } );		// (a pale bright silver: it catches the strips)
	const gold = phys( { color: '#ecdcb8', metalness: 1, roughness: 0.3 } );
	silver.name = 'coral-silver'; gold.name = 'coral-gold';
	const group = new THREE.Group();
	// the drum: a flat top, crisp small round edges
	const prof = [ [ 0, 0 ], [ BASE_R - 0.002, 0 ], [ BASE_R, 0.002 ], [ BASE_R, BASE_H - 0.002 ], [ BASE_R - 0.002, BASE_H ], [ 0.012, BASE_H ], [ 0, BASE_H ] ].map( ( [ r, y ] ) => new THREE.Vector2( r, y ) );
	group.add( new THREE.Mesh( new THREE.LatheGeometry( prof, 96 ), gold ) );
	// the tree: its skeleton fitted to the measured crown (height above the drum, width), then tubes and knobs
	const { branches, tips } = skeleton( 20261201 );
	const box = new THREE.Box3();
	for ( const b of branches ) for ( const p of b.pts ) box.expandByPoint( p );
	const sy = ( H - BASE_H ) / ( box.max.y - box.min.y ), sx = W / ( box.max.x - box.min.x ), cx = ( box.min.x + box.max.x ) / 2, cz = ( box.min.z + box.max.z ) / 2;
	const fit = p => new THREE.Vector3( ( p.x - cx ) * sx, BASE_H - 0.004 + ( p.y - box.min.y ) * sy, ( p.z - cz ) * sx * 0.9 );
	const geos = branches.map( b => taperTube( b.pts.map( fit ), b.radii, b.radii[ 0 ] > 0.0025 ? 7 : 5 ) );
	for ( const t of tips ) { const k = new THREE.IcosahedronGeometry( Math.max( t.r * 1.15, 0.0014 ), 1 ).translate( ...fit( t.p ).toArray() ); k.deleteAttribute( 'uv' ); geos.push( mergeVerticesOf( k ) ); }
	const tree = mergeGeometries( geos );		// (each piece smooth on its own)
	group.add( new THREE.Mesh( tree, silver ) );
	group.userData.tips = tips.length;
	return group;

}
