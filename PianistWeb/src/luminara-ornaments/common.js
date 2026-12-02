/**
 * Shared by Luminara's procedural ornaments (src/luminara-ornaments/*.js) and the venue: a physical material,
 * a leather grain, sweep and oval-lathe geometry.
 */
import * as THREE from 'three';
import { chainCompile } from '../mirror.js';

export const phys = p => new THREE.MeshPhysicalMaterial( p );

/**
 * A leather's fine grain on `material`, without UVs (TRELLIS's meshes have none): its normal (and its
 * coat's) tilted by a little value noise in the object's own space, a few mm across, so the coat's
 * highlight breaks up as on hide.
 */
export function leather( material, { scale = 260, amount = 0.05, coat = 0.035 } = {} ) {

	chainCompile( material, shader => {

		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nvarying vec3 vGrainPos;' )
			.replace( '#include <begin_vertex>', '#include <begin_vertex>\nvGrainPos = position;' );
		shader.fragmentShader = shader.fragmentShader
			.replace( '#include <common>', `#include <common>
			varying vec3 vGrainPos;
			float gHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
			float gNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
				return mix( mix( mix( gHash( i ), gHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( gHash( i + vec3( 0, 1, 0 ) ), gHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
					mix( mix( gHash( i + vec3( 0, 0, 1 ) ), gHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( gHash( i + vec3( 0, 1, 1 ) ), gHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
			vec3 gGrad( vec3 p ) { const float e = 0.15; return vec3( gNoise( p + vec3( e, 0, 0 ) ) - gNoise( p - vec3( e, 0, 0 ) ), gNoise( p + vec3( 0, e, 0 ) ) - gNoise( p - vec3( 0, e, 0 ) ), gNoise( p + vec3( 0, 0, e ) ) - gNoise( p - vec3( 0, 0, e ) ) ) / ( 2.0 * e ); }` )
			.replace( '#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
			{		// (after both normals are set: the coat's declared in clearcoat_normal_fragment_begin)
				vec3 gp = vGrainPos * ${ scale.toFixed( 1 ) }, gv = ( viewMatrix * vec4( gGrad( gp ) + 0.5 * gGrad( gp * 2.3 ), 0.0 ) ).xyz;
				normal = normalize( normal - ${ amount.toFixed( 3 ) } * ( gv - dot( gv, normal ) * normal ) );
				#ifdef USE_CLEARCOAT
					clearcoatNormal = normalize( clearcoatNormal - ${ coat.toFixed( 3 ) } * ( gv - dot( gv, clearcoatNormal ) * clearcoatNormal ) );
				#endif
			}` );

	}, `leatherGrain${ scale }-${ amount }-${ coat }` );
	return material;

}

/** A closed loop of a rounded rectangle (a across, b up; corner radius r), counter-clockwise: a sweep's cross-section. */
export function rrectLoop( a, b, r, n = 4 ) {

	const out = [], cx = a / 2 - r, cy = b / 2 - r;
	for ( const [ sx, sy, q0 ] of [ [ 1, 1, 0 ], [ - 1, 1, 0.5 ], [ - 1, - 1, 1 ], [ 1, - 1, 1.5 ] ] ) for ( let k = 0; k <= n; ++ k ) { const q = ( q0 + 0.5 * k / n ) * Math.PI; out.push( [ sx * cx + r * Math.cos( q ), sy * cy + r * Math.sin( q ) ] ); }
	return out;

}

/**
 * A cross-section (a closed loop of [ a, b ]) swept along points `path` (Vector3), a along `side` (a vector per
 * point, or one for all), b along tangent × side; its ends capped flat. Indexed round the loop (no seam).
 */
export function sweep( path, side, loop, caps = true ) {

	const P = [], I = [], m = loop.length, T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
	path.forEach( ( p, i ) => {

		T.subVectors( path[ Math.min( i + 1, path.length - 1 ) ], path[ Math.max( i - 1, 0 ) ] ).normalize();
		N.copy( Array.isArray( side ) ? side[ i ] : side ).addScaledVector( T, - N.copy( Array.isArray( side ) ? side[ i ] : side ).dot( T ) ).normalize();
		B.crossVectors( T, N );
		for ( const [ a, b ] of loop ) P.push( p.x + a * N.x + b * B.x, p.y + a * N.y + b * B.y, p.z + a * N.z + b * B.z );

	} );
	for ( let i = 0; i < path.length - 1; ++ i ) for ( let k = 0; k < m; ++ k ) { const a = i * m + k, b = i * m + ( k + 1 ) % m, c = b + m, d = a + m; I.push( a, b, c, a, c, d ); }
	if ( caps ) for ( const [ i, flip ] of [ [ 0, true ], [ path.length - 1, false ] ] ) {

		const c = P.length / 3, p = path[ i ];
		P.push( p.x, p.y, p.z );
		for ( let k = 0; k < m; ++ k ) { const a = i * m + k, b = i * m + ( k + 1 ) % m; if ( flip ) I.push( c, b, a ); else I.push( c, a, b ); }

	}
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setIndex( I ); g.computeVertexNormals();
	return g;

}

/**
 * A lathe round +z, oval (its normalised radius r scaled by su across, x, and sv up, y): `profile` [ r, z ], each
 * point a ring; `bump( θ, j )`: an offset along the surface's normal (a cushion's creases). Indexed round (no seam).
 */
export function ovalLathe( profile, su, sv, seg = 96, bump = null ) {

	const P = [], I = [], n = profile.length;
	for ( let j = 0; j < n; ++ j ) for ( let i = 0; i < seg; ++ i ) {

		const q = 2 * Math.PI * i / seg, [ r, z ] = profile[ j ];
		P.push( r * su * Math.cos( q ), r * sv * Math.sin( q ), z );

	}
	for ( let j = 0; j < n - 1; ++ j ) for ( let i = 0; i < seg; ++ i ) { const a = j * seg + i, b = j * seg + ( i + 1 ) % seg; I.push( a, b, b + seg, a, b + seg, a + seg ); }
	let g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setIndex( I ); g.computeVertexNormals();
	if ( bump ) {

		const pos = g.attributes.position, nor = g.attributes.normal;
		for ( let j = 0; j < n; ++ j ) for ( let i = 0; i < seg; ++ i ) { const k = j * seg + i, h = bump( 2 * Math.PI * i / seg, j ); pos.setXYZ( k, pos.getX( k ) + h * nor.getX( k ), pos.getY( k ) + h * nor.getY( k ), pos.getZ( k ) + h * nor.getZ( k ) ); }
		g.computeVertexNormals();

	}
	return g;

}

/**
 * `material`'s environment read as if it were at least `min` rough (its specular lobe from the lights unchanged):
 * a polished curved object (a gold dome, a crystal ball) mirrors the room's probe, a 256 cube map of a room whose
 * ceiling is thin rings of light; at roughness 0 those rings came out as sharp concentric lines across it, where a
 * photo of such an object shows broad soft highlights (its own slight haze, a lens's depth of field, a real room's
 * rings wider than its probe resolves). Blurring the env read only keeps the lights' crisp glints. The clear coat's
 * read too (its `coat`, default the same).
 */
export function envBlur( material, min = 0.18, coat = min ) {

	chainCompile( material, shader => {

		// (the chunk spelled out first: its text replaced, as the others' are)
		shader.fragmentShader = shader.fragmentShader.replace( '#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps )
			.replace( 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
				`vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, max( material.roughness, ${ min.toFixed( 3 ) } ) );` )
			.replace( 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );',
				`clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, max( material.clearcoatRoughness, ${ coat.toFixed( 3 ) } ) );` );

	}, `envBlur${ min }-${ coat }` );
	return material;

}
