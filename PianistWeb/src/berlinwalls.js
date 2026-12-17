// Großer Saal, in the loaded shell's world frame. The scan has the deep door reveals,
// but each pair of painted leaves is just two triangles, including its gilt hardware.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chainCompile } from './mirror.js';

// Candle clusters measured on kerzen-2-low and kerzenstaender_klein. Evaluate the
// diffuse spill only on the enclosing plaster, rather than adding ~50 point lights
// to every piano string. The two rows of candles beside the stage span both GLBs.
function wallWash( material, levels ) {

	chainCompile( material, shader => {

		shader.uniforms.uBerlinWash = levels;
		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nvarying vec3 vHallWall;' )
			.replace( '#include <project_vertex>', '#include <project_vertex>\nvHallWall = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;' );
		shader.fragmentShader = shader.fragmentShader
			.replace( '#include <common>', `#include <common>
			varying vec3 vHallWall;
			uniform vec2 uBerlinWash;
			float plasterNoise( vec2 p ) {
				vec3 q = fract( p.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
				q += dot( q, q.yzx + 33.33 );
				return fract( ( q.x + q.y ) * q.z );
			}
			float pool( vec2 d ) {
				float r2 = dot( d, d );
				return ( 1.0 - smoothstep( 1.0, 2.5, r2 ) ) / ( 0.125 + 3.6 * r2 );
			}` )
			// Subtle trowel variation on the flat walls, in metres so it does not inherit
			// the atlas seams. Suppress the fine scale where it would shimmer as we walk.
			.replace( '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
			{
				vec2 uv = vec2( vHallWall.x + vHallWall.z, vHallWall.y ) * 28.0;
				vec2 q = floor( uv ), f = smoothstep( 0.0, 1.0, fract( uv ) );
				float grain = mix( mix( plasterNoise( q ), plasterNoise( q + vec2( 1, 0 ) ), f.x ),
					mix( plasterNoise( q + vec2( 0, 1 ) ), plasterNoise( q + 1.0 ), f.x ), f.y ) - 0.5;
				grain *= 1.0 - smoothstep( 0.35, 1.0, length( fwidth( uv ) ) );
				diffuseColor.rgb *= 1.0 + 0.085 * grain;
				roughnessFactor += 0.12 * grain;
			}` )
			.replace( '#include <lights_fragment_maps>', `#include <lights_fragment_maps>
			{
				vec3 p = vec3( vHallWall.xy, abs( vHallWall.z ) );
				float glow = 0.0;
				if ( p.z > 8.6 && p.x < 19.7 && p.y < 2.81 ) {
					float x = abs( mod( p.x - 0.22 + 2.48, 4.96 ) - 2.48 );
					float spot = mod( p.x - 0.22 + 0.827, 1.654 ) - 0.827;
					glow = uBerlinWash.x * pool( vec2( x - 1.09, ( p.y - 1.55 ) * 0.83 ) ) * smoothstep( 9.7, 10.2, p.z );
					glow += uBerlinWash.y * pool( vec2( spot, length( p.yz - vec2( 2.75, 9.15 ) ) ) ) * 0.65;
				} else if ( p.z > 9.7 && p.y > 3.2 && p.y < 6.4 ) {
					float x = abs( mod( p.x + 0.90 + 1.227, 2.454 ) - 1.227 );
					glow = uBerlinWash.y * pool( vec2( x, p.y - 5.49 ) );
				} else if ( p.x > 22.1 && p.y < 2.81 ) {
					float x = min( abs( p.z - 6.88 ), min( abs( p.z - 3.58 ), abs( p.z - 1.38 ) ) );
					glow = uBerlinWash.y * pool( vec2( x, p.y - 1.19 ) );
				}
				irradiance += vec3( 1.0, 0.74, 0.46 ) * glow;
			}` );

	}, 'berlinWallWash' );

}

/** Walnut acoustic lining below the organ. Leave the projecting stone piers, cornice and
 * benches in place. The open joints between the boards reveal a dark felt backing. */
export function organPanelling( group, baker ) {

	const wood = baker.doorWalnut(), slats = [], backing = [];
	const y0 = 1.06, y1 = 2.70, h = y1 - y0, y = ( y0 + y1 ) / 2;
	for ( const [ l, r ] of [ [ -7.99, -6.24 ], [ -5.82, -3.83 ], [ -3.41, -1.41 ], [ -1, 1 ], [ 1.41, 3.41 ], [ 3.83, 5.82 ], [ 6.24, 7.99 ] ] ) {

		backing.push( new THREE.BoxGeometry( 0.016, h, r - l ).translate( - 10.077, y, ( l + r ) / 2 ) );
		const pitch = ( r - l ) / 4;
		for ( let j = 0; j < 4; ++ j ) {

			const board = new THREE.BoxGeometry( 0.025, h, pitch - 0.003 );
			const p = board.attributes.position, uv = board.attributes.uv;
			for ( let i = 0; i < p.count; ++ i ) uv.setXY( i, p.getY( i ) / 2.1 + 0.5, p.getZ( i ) + j * 0.43 + l );
			slats.push( board.translate( - 10.06, y, l + ( j + 0.5 ) * pitch ) );

		}

	}
	const finish = new THREE.MeshPhysicalMaterial( {
		map: wood.map, roughnessMap: wood.roughnessMap, normalMap: wood.normalMap, normalScale: new THREE.Vector2( 0.35, 0.35 ),
		roughness: 1.5, clearcoat: 0.42, clearcoatRoughness: 0.29,
	} );
	const face = new THREE.Mesh( mergeGeometries( slats ), finish );
	face.name = 'berlinHall:organPanelling'; face.receiveShadow = true;
	const felt = new THREE.Mesh( mergeGeometries( backing ), new THREE.MeshStandardMaterial( { color: '#372319' } ) );
	felt.name = 'berlinHall:organBacking'; group.add( face, felt );

}

export function finishBerlinWalls( group ) {

	const levels = group.userData.wallWash = { value: new THREE.Vector2() };
	const trim = [], gilt = [], shadows = [];
	const box = ( x, y, z, w, h, d ) => new THREE.BoxGeometry( w, h, d ).translate( x, y, z );
	for ( const mesh of group.children ) {

		const m = mesh.material;
		if ( ! m ) continue;
		if ( [ 'parkett-waende-tueren_diff', '1er-oberrang-waende', 'decke-parket' ].includes( m.name ) ) wallWash( m, levels );
		if ( m.name !== 'parkett-waende-tueren_diff' ) continue;
		// Locate the 1.35 × 2.48 m double doors by their two full-height triangles;
		// the same leaf is used along both side walls and across the rear of the stalls.
		const g = mesh.geometry, p = g.attributes.position, I = g.index.array;
		const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
		const bounds = new THREE.Box3(), size = new THREE.Vector3();
		for ( let i = 0; i < I.length; i += 3 ) {

			a.fromBufferAttribute( p, I[ i ] ); b.fromBufferAttribute( p, I[ i + 1 ] ); c.fromBufferAttribute( p, I[ i + 2 ] );
			bounds.makeEmpty().expandByPoint( a ).expandByPoint( b ).expandByPoint( c ).getSize( size );
			if ( Math.abs( size.y - 2.48 ) > 0.01 || Math.abs( Math.max( size.x, size.z ) - 1.35 ) > 0.01 ) continue;
			if ( a.y + b.y + c.y > 3 * ( bounds.min.y + size.y / 2 ) ) continue; // lower triangle only
			const centre = bounds.getCenter( new THREE.Vector3() );
			const frame = new THREE.Matrix4().makeRotationY( size.z > size.x ? - Math.PI / 2 : centre.z > 0 ? Math.PI : 0 ).setPosition( centre );
			shadows.push( box( 0, 0, 0.003, 0.008, size.y, 0.004 ).applyMatrix4( frame ) );
			for ( const s of [ - 1, 1 ] ) {

				const x = s * Math.max( size.x, size.z ) / 4;
				// Leave the photographed rosette visible between the turned rims.
				for ( const r of [ 0.126, 0.154 ] ) gilt.push( new THREE.TorusGeometry( r, 0.009, 6, 36 ).translate( x, 0.11, 0.008 ).applyMatrix4( frame ) );
				gilt.push( new THREE.SphereGeometry( 0.035, 12, 8 ).scale( 1, 1, 0.65 ).translate( x, 0.11, 0.01 ).applyMatrix4( frame ) );
				for ( const j of [ - 1, 1 ] ) {

					trim.push( box( x + j * 0.254, 0, 0.01, 0.019, 2.23, 0.018 ).applyMatrix4( frame ) );
					trim.push( box( x, j * 1.115, 0.01, 0.526, 0.019, 0.018 ).applyMatrix4( frame ) );

				}

			}
			gilt.push( box( - 0.055, 0.36, 0.025, 0.021, 0.21, 0.047 ).applyMatrix4( frame ) );

		}

	}
	// Small recessed lights centred between the gallery brackets, on the house dimmer.
	const bulbs = [];
	for ( const s of [ - 1, 1 ] ) for ( let i = 0; i < 12; ++ i ) {

		const x = 0.22 + i * 1.654, z = s * 9.15;
		gilt.push( new THREE.CylinderGeometry( 0.107, 0.094, 0.022, 24 ).translate( x, 2.766, z ) );
		bulbs.push( new THREE.SphereGeometry( 0.076, 16, 8 ).scale( 1, 0.46, 1 ).translate( x, 2.755, z ) );

	}
	const lens = new THREE.MeshStandardMaterial( { color: '#30271d', emissive: '#ffdfae', roughness: 0.35 } );
	lens.userData.lampGroup = 'house'; lens.userData.lamp = true;
	group.userData.lamps.push( lens );
	const lights = new THREE.Mesh( mergeGeometries( bulbs ), lens );
	lights.name = 'berlinHall:galleryLights'; lights.userData.ptNoOccluder = true;
	group.add( lights );

	for ( const [ parts, name, params ] of [
		[ trim, 'doorBeading', { color: '#c4ae93', roughness: 0.39, clearcoat: 0.35 } ],
		[ gilt, 'doorBrass', { color: '#c89450', metalness: 0.78, roughness: 0.31 } ],
		[ shadows, 'doorJoint', { color: '#3e291c', roughness: 0.8 } ],
	] ) {

		if ( ! parts.length ) continue;
		const mesh = new THREE.Mesh( mergeGeometries( parts ), new THREE.MeshPhysicalMaterial( params ) );
		mesh.name = `berlinHall:${ name }`; mesh.castShadow = mesh.receiveShadow = true;
		group.add( mesh );

	}

}
