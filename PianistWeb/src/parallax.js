// Parallax-corrected environment reflections (after codevember-2026/18's box-projected probe; Lagarde & Zanuttini,
// "Local image-based lighting with parallax-corrected cubemaps", 2012). The room's probe is a cube map captured at one
// point (gi.js GIProbe, main.js probe.position); read along the reflected direction as is, it puts what it mirrors
// at infinity: a lacquered panel 6 m from the probe shows the window and the ceiling's rings where the probe saw
// them, not where this panel would. Instead the reflected ray, from the shaded point, is run out to the room's shell
// (a vertical cylinder with a floor and a ceiling, or a box) and the probe read towards that hit from the probe's
// own centre. Roughness keeps its PMREM level as before. One set of uniforms per venue (its shape, the probe's
// centre, on/off: off where no probe is set, as at the path tracer's), shared by its materials.

import * as THREE from 'three';
import { chainCompile } from './mirror.js';

/**
 * The venue's parallax uniforms. `shape`: { cylinder: { r, y0, y1, cx?, cz? } } or { box: { min: [ x, y, z ], max } }.
 */
export function parallaxUniforms( shape ) {

	const U = { uPxOn: { value: 0 }, uPxCentre: { value: new THREE.Vector3() }, uPxCyl: { value: 0 }, uPxMin: { value: new THREE.Vector3() }, uPxMax: { value: new THREE.Vector3() }, uPxR: { value: 1 } };
	if ( shape.cylinder ) {

		const { r, y0, y1, cx = 0, cz = 0 } = shape.cylinder;
		U.uPxCyl.value = 1; U.uPxR.value = r; U.uPxMin.value.set( cx, y0, cz ); U.uPxMax.value.set( cx, y1, cz );

	} else { U.uPxMin.value.fromArray( shape.box.min ); U.uPxMax.value.fromArray( shape.box.max ); }
	return U;

}

/** `material`'s environment reads (its specular and its clear coat's) parallax-corrected by the venue's uniforms `U`. */
export function addParallax( material, U ) {

	if ( material.userData.parallax ) return;
	material.userData.parallax = true;
	chainCompile( material, shader => {

		Object.assign( shader.uniforms, U );
		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nvarying vec3 vPxWorld;' )
			.replace( '#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPxWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;' );
		shader.fragmentShader = shader.fragmentShader
			.replace( '#include <common>', `#include <common>
			varying vec3 vPxWorld;
			uniform float uPxOn, uPxCyl, uPxR;
			uniform vec3 uPxCentre, uPxMin, uPxMax;
			// the direction from the probe's centre to where the ray from this point along d leaves the room (none: d)
			vec3 pxCorrect( vec3 d ) {
				if ( uPxOn < 0.5 ) return d;
				vec3 p = vPxWorld; float t;
				if ( uPxCyl > 0.5 ) {
					// the wall: the far root of |(p + t d).xz - c| = r; the floor and the ceiling: planes
					vec2 o = p.xz - uPxMin.xz, v = d.xz; float a = dot( v, v ), b = dot( o, v ), c = dot( o, o ) - uPxR * uPxR;
					float disc = b * b - a * c;
					float tw = a > 1e-6 && disc > 0.0 ? ( - b + sqrt( disc ) ) / a : 1e4;
					float ty = d.y > 1e-4 ? ( uPxMax.y - p.y ) / d.y : d.y < - 1e-4 ? ( uPxMin.y - p.y ) / d.y : 1e4;
					t = min( tw, ty );
				} else {
					vec3 far = max( ( uPxMax - p ) / d, ( uPxMin - p ) / d );
					t = min( min( far.x, far.y ), far.z );
				}
				if ( ! ( t > 0.0 ) || t > 1e3 ) return d;		// (outside the shell, or a ray along it)
				return normalize( p + d * t - uPxCentre );
			}` )
			.replace( '#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
				/reflectVec = transformDirectionByInverseViewMatrix\( reflectVec, viewMatrix \);/,
				'reflectVec = pxCorrect( transformDirectionByInverseViewMatrix( reflectVec, viewMatrix ) );' ) );

	}, 'parallax' );
	material.needsUpdate = true;

}

/** Every standard material under `root` (its meshes'), parallax-corrected by `U`. */
export function addParallaxAll( root, U ) {

	root.traverse( o => { if ( o.isMesh ) for ( const m of [ o.material ].flat() ) if ( m?.isMeshStandardMaterial ) addParallax( m, U ); } );

}
