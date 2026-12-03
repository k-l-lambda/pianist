// Caustics for the path tracer: a floor photon map, traced on the CPU once per scene state and read by the path
// tracer's shader as the floor's emission (ptpatch.js patchCaustics). The path tracer finds the light a curved
// glass or acrylic body focuses onto the floor only by a diffuse bounce's BSDF ray that happens to refract through
// it into the sun's 0.5° disc: one sample in thousands, so it sparkled at any sample count and the denoiser smeared
// it away. Here that light is traced the other way, from the sun, and the path tracer's own share of it is dropped.
//
//   emission     the sun (a directional light with a disc: scene.userData.ptSun) as a parallel beam over the
//                transmissive bodies' box (`target`, a Box3, expanded) seen along its direction, in cells; each
//                photon's direction jittered within the disc's angular radius (the caustic as soft as the sun's
//                shadows). Two passes: an even one, then most photons into the cells whose photons were recorded
//                (a thin case's edges bend light, its faces barely); each photon its cell's flux / the cell's count
//   the trace    one BVH (three-mesh-bvh) of the scene's visible meshes, opaque ones occluders (a hit ends the
//                photon); at a transmissive surface Snell and Schlick: the photon refracts carrying ( 1 − F ) (the
//                reflected share is not followed), total internal reflection keeps it; inside a body the
//                absorption by its attenuationColor over attenuationDistance (Beer); shading normals
//                interpolated (a faceted body's own facets: flatShading); entering, its colour × transmission; at
//                most MAX_BOUNCES interactions
//   recorded     a photon that passed through a transmissive body and lands on a receiver (an opaque surface
//                facing up within RECEIVER_DY of the floor, y = target.min.y) where its direction differs from the
//                beam's by more than MIN_DEFLECT. A flat sheet's light, barely bent, is left to the path tracer: its
//                shadow rays through glass are attenuated, not blocked, so that light is already in its direct light
//   the map      irradiance (W/m² as the light's units: the path tracer adds albedo × E / π) on the floor plane over
//                the target's shadow on it, at most maxExtent m (or `extent` m around the target's centre), `res`²
//                texels; each photon spread by a Gaussian of `sigma` m (no finer than the texels) at its sub-texel position (no snapping: the map does not crawl under a moving camera; it is in
//                world space, so it does not move at all)
// Deterministic: a seeded generator, the meshes in a fixed order; the same scene state gives the same map. The
// caller caches by causticKey() and traces again only when it changes.

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const MAX_BOUNCES = 12, MAX_TRANSMIT = 6;
export const MIN_DEFLECT = 5 * Math.PI / 180;		// (rad: less bent, left to the path tracer)
const RECEIVER_DY = 0.03;		// (m)
const FIRST = 0.25, EVEN = 0.2;		// (the first pass's share of the photons; the second's share spread evenly)

function mulberry32( seed ) {

	let a = seed >>> 0;
	return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul( a ^ a >>> 15, 1 | a ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; };

}

/** A mesh's material for photons: transmissive (refracts), or an occluder; null: ignored (no shadow, a backdrop, a light's own fixture). */
function photonMaterial( m ) {

	if ( ! m || m.visible === false ) return null;
	if ( m.isMeshBasicMaterial || m.isShaderMaterial || m.isLineBasicMaterial || m.isPointsMaterial ) return null;
	if ( m.blending === THREE.AdditiveBlending ) return null;
	if ( ( m.transmission ?? 0 ) > 0 ) return { transmit: true, ior: m.ior ?? 1.5, att: m.attenuationColor ?? new THREE.Color( 1, 1, 1 ), attDist: m.attenuationDistance ?? Infinity, flat: !! m.flatShading, tint: ( m.color ?? new THREE.Color( 1, 1, 1 ) ).clone().multiplyScalar( m.transmission ) };
	if ( m.transparent && ( m.opacity ?? 1 ) < 0.5 ) return null;
	if ( m.castShadow === false ) return null;
	return { transmit: false };

}

/**
 * The scene's photon geometry: the visible meshes' triangles in world space (vertex normals with them), each with
 * its photon material; meshes larger than `maxSize` m (a sky dome, the sea) and the ones photonMaterial ignores left
 * out. Returns { bvh, normals, triMat: material index per original triangle, mats, receivers: meshes hit }.
 */
function photonScene( scene, maxSize = 200 ) {

	const meshes = [];
	scene.updateMatrixWorld( true );
	scene.traverseVisible( o => { if ( o.isMesh && ! o.isInstancedMesh && o.geometry?.attributes?.position ) meshes.push( o ); } );
	meshes.sort( ( a, b ) => ( a.name + a.id ).localeCompare( b.name + b.id ) );		// (a fixed order: the same map every time)
	const pos = [], nor = [], triMat = [], mats = [], matIndex = new Map(), triMesh = [];
	const box = new THREE.Box3(), size = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
	for ( const o of meshes ) {

		const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index;
		if ( ! g.boundingBox ) g.computeBoundingBox();
		box.copy( g.boundingBox ).applyMatrix4( o.matrixWorld );
		if ( box.getSize( size ).length() > maxSize ) continue;
		nm.getNormalMatrix( o.matrixWorld );
		const groups = g.groups.length ? g.groups : [ { start: 0, count: I ? I.count : P.count, materialIndex: 0 } ];
		for ( const gr of groups ) {

			const m = Array.isArray( o.material ) ? o.material[ gr.materialIndex ] : o.material;
			const pm = photonMaterial( m );
			if ( ! pm ) continue;
			if ( ! matIndex.has( m ) ) { matIndex.set( m, mats.length ); mats.push( pm ); }
			const mi = matIndex.get( m ), end = Math.min( gr.start + gr.count, I ? I.count : P.count );
			for ( let k = gr.start; k + 2 < end; k += 3 ) {

				for ( let j = 0; j < 3; ++ j ) {

					const idx = I ? I.getX( k + j ) : k + j;
					v.fromBufferAttribute( P, idx ).applyMatrix4( o.matrixWorld );
					pos.push( v.x, v.y, v.z );
					if ( N ) n.fromBufferAttribute( N, idx ).applyMatrix3( nm ).normalize(); else n.set( 0, 0, 0 );
					nor.push( n.x, n.y, n.z );

				}
				triMat.push( mi ); triMesh.push( o );

			}

		}

	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	// (an explicit index: the BVH reorders it; a hit's original triangle: its first vertex / 3, triOf())
	const tri = pos.length / 9, idx = new Uint32Array( 3 * tri );
	for ( let i = 0; i < idx.length; ++ i ) idx[ i ] = i;
	geo.setIndex( new THREE.BufferAttribute( idx, 1 ) );
	const bvh = new MeshBVH( geo, { maxLeafSize: 8 } );
	return { bvh, geo, normals: new Float32Array( nor ), positions: geo.attributes.position.array, triMat: new Uint16Array( triMat ), triMesh, mats, triangles: tri };

}

/** The shading normal at a hit (barycentric over the vertex normals; the face normal for a flat material or none). */
/** A hit's triangle in photonScene's order (the BVH reorders the index: faceIndex is not it; the vertices are). */
const triOf = hit => Math.floor( hit.face.a / 3 );

function hitNormal( S, hit, out ) {

	const f = triOf( hit ), P = S.positions, N = S.normals, m = S.mats[ S.triMat[ f ] ];
	const a = 9 * f;
	const e1 = new THREE.Vector3( P[ a + 3 ] - P[ a ], P[ a + 4 ] - P[ a + 1 ], P[ a + 5 ] - P[ a + 2 ] );
	const e2 = new THREE.Vector3( P[ a + 6 ] - P[ a ], P[ a + 7 ] - P[ a + 1 ], P[ a + 8 ] - P[ a + 2 ] );
	const face = e1.cross( e2 ).normalize();
	const nx = N[ a ], ny = N[ a + 1 ], nz = N[ a + 2 ];
	if ( m.flat || ( nx === 0 && ny === 0 && nz === 0 ) ) return out.copy( face );
	// (barycentric weights of the hit point)
	const p = hit.point, v0 = new THREE.Vector3( P[ a ], P[ a + 1 ], P[ a + 2 ] );
	const f1 = new THREE.Vector3( P[ a + 3 ] - P[ a ], P[ a + 4 ] - P[ a + 1 ], P[ a + 5 ] - P[ a + 2 ] ), f2 = new THREE.Vector3( P[ a + 6 ] - P[ a ], P[ a + 7 ] - P[ a + 1 ], P[ a + 8 ] - P[ a + 2 ] ), d = p.clone().sub( v0 );
	const d00 = f1.dot( f1 ), d01 = f1.dot( f2 ), d11 = f2.dot( f2 ), d20 = d.dot( f1 ), d21 = d.dot( f2 ), den = d00 * d11 - d01 * d01 || 1;
	const w1 = ( d11 * d20 - d01 * d21 ) / den, w2 = ( d00 * d21 - d01 * d20 ) / den, w0 = 1 - w1 - w2;
	out.set( w0 * N[ a ] + w1 * N[ a + 3 ] + w2 * N[ a + 6 ], w0 * N[ a + 1 ] + w1 * N[ a + 4 ] + w2 * N[ a + 7 ], w0 * N[ a + 2 ] + w1 * N[ a + 5 ] + w2 * N[ a + 8 ] ).normalize();
	if ( out.dot( face ) < 0 ) out.negate();		// (wound the other way: the face's side)
	return out;

}

/**
 * Trace the map. `scene` (as the path tracer will see it), `sun` { direction (towards the sun, unit), color (Color:
 * the light's colour × intensity: irradiance), omc (1 − cos of the disc's angular radius) }, `target` (a Box3: the
 * transmissive bodies whose caustics are wanted; the floor at its min.y). Returns { data: Float32Array RGBA res²,
 * res, center (x, z), extent, stats }.
 */
export function traceCaustics( scene, sun, target, { photons = 300000, res = 1024, extent = null, maxExtent = 6, sigma = 0.025, seed = 7 } = {} ) {

	const t0 = performance.now();
	const S = photonScene( scene );
	const tBvh = performance.now() - t0;
	const rand = mulberry32( seed );
	const floorY = target.min.y, dirIn = sun.direction.clone().normalize().negate();		// (the photons' direction: away from the sun)
	// the map's square: the target's shadow on the floor (its box's corners along the light), at most maxExtent m
	// (a low sun's long shadow: the nearer part), 10 % more; or `extent` m round the box's centre
	const c = target.getCenter( new THREE.Vector3() );
	if ( ! extent ) {

		const lo = new THREE.Vector2( Infinity, Infinity ), hi = new THREE.Vector2( - Infinity, - Infinity ), q = new THREE.Vector3();
		for ( let i = 0; i < 8; ++ i ) {

			q.set( i & 1 ? target.max.x : target.min.x, i & 2 ? target.max.y : target.min.y, i & 4 ? target.max.z : target.min.z );
			const t = ( q.y - floorY ) / Math.max( - dirIn.y, 0.05 );
			lo.min( new THREE.Vector2( q.x + dirIn.x * t, q.z + dirIn.z * t ) ); hi.max( new THREE.Vector2( q.x + dirIn.x * t, q.z + dirIn.z * t ) );

		}
		extent = Math.min( maxExtent, 1.1 * Math.max( hi.x - lo.x, hi.y - lo.y ) );
		const m = lo.clone().add( hi ).multiplyScalar( 0.5 ), near = new THREE.Vector2( c.x, c.z );
		// (clipped: the square towards the box, its centre no further than half the square past the box's own)
		const d = m.clone().sub( near ), L = d.length(), lim = Math.max( 0, ( Math.max( hi.x - lo.x, hi.y - lo.y ) - extent ) / 2 );
		if ( L > 0 && lim > 0 ) m.sub( d.multiplyScalar( Math.min( L, lim ) / L ) );
		c.x = m.x; c.z = m.y;

	}
	sigma = Math.max( sigma, 0.75 * extent / res );		// (no finer than the texels)
	// the beam: a square perpendicular to it covering the target's box (expanded 5 %), far enough up to start outside
	// everything nearby, in G × G cells. Two passes: `photons` × FIRST spread evenly over the cells, then the rest
	// mostly into the cells whose photons were recorded (and their neighbours: a thin case's edges bend light, its
	// faces barely, so most of the beam records nothing), a share evenly still. Within a cell its photons are
	// uniform, so each carries the cell's flux over the cell's count, both passes': unbiased wherever pass one or
	// the even share reached (a cell neither did contributes nothing; with an even share in both passes, ~0)
	const box = target.clone().expandByScalar( 0.05 * target.getSize( new THREE.Vector3() ).length() );
	const radius = box.getSize( new THREE.Vector3() ).length() / 2;
	const basis = new THREE.Matrix4().lookAt( new THREE.Vector3(), dirIn, Math.abs( dirIn.y ) > 0.99 ? new THREE.Vector3( 1, 0, 0 ) : new THREE.Vector3( 0, 1, 0 ) );
	const ux = new THREE.Vector3().setFromMatrixColumn( basis, 0 ), uy = new THREE.Vector3().setFromMatrixColumn( basis, 1 );
	const start0 = box.getCenter( new THREE.Vector3() ).addScaledVector( dirIn, - ( radius + 30 ) );
	const G = 64, cell = 2 * radius / G, cellFlux = sun.color.clone().multiplyScalar( cell * cell );
	const cosMax = 1 - ( sun.omc ?? 0 ), sinMax = Math.sqrt( Math.max( 0, 1 - cosMax * cosMax ) );
	const ray = new THREE.Ray(), nrm = new THREE.Vector3(), col = new THREE.Color();
	let transmitted = 0;
	/** One photon from the beam's cell ( i, j ): where it lands on the floor bent enough, and its transmittance; else null. */
	const trace = ( i, j ) => {

		const origin = start0.clone().addScaledVector( ux, ( i + rand() ) * cell - radius ).addScaledVector( uy, ( j + rand() ) * cell - radius );
		let dir = dirIn.clone();
		if ( sinMax > 0 ) {		// (a direction in the sun's cone, uniform in solid angle)

			const ct = 1 - rand() * ( 1 - cosMax ), st = Math.sqrt( Math.max( 0, 1 - ct * ct ) ), ph = 2 * Math.PI * rand();
			dir = dirIn.clone().multiplyScalar( ct ).addScaledVector( ux, st * Math.cos( ph ) ).addScaledVector( uy, st * Math.sin( ph ) ).normalize();

		}
		const dir0 = dir.clone();
		col.setRGB( 1, 1, 1 );
		let inside = null, insideFrom = null, passed = false;
		ray.set( origin, dir );
		for ( let b = 0, tr = 0; b < MAX_BOUNCES; ++ b ) {

			const hit = S.bvh.raycastFirst( ray, THREE.DoubleSide );
			if ( ! hit ) return null;
			const m = S.mats[ S.triMat[ triOf( hit ) ] ];
			// (absorption over the way through a body)
			if ( inside && Number.isFinite( inside.attDist ) && inside.attDist > 0 ) {

				const d = hit.point.distanceTo( insideFrom ) / inside.attDist;
				col.setRGB( col.r * Math.pow( Math.max( inside.att.r, 1e-4 ), d ), col.g * Math.pow( Math.max( inside.att.g, 1e-4 ), d ), col.b * Math.pow( Math.max( inside.att.b, 1e-4 ), d ) );

			}
			hitNormal( S, hit, nrm );
			if ( ! m.transmit ) {

				// a receiver: the floor (facing up, at its height), the photon bent enough on its way
				if ( passed && Math.abs( hit.point.y - floorY ) < RECEIVER_DY && nrm.y > 0.9 && dir.angleTo( dir0 ) > MIN_DEFLECT ) return [ hit.point.x, hit.point.z, col.r, col.g, col.b ];
				return null;

			}
			// a transmissive surface: refract (Snell), carrying 1 − F (Schlick); total internal reflection reflects
			const entering = dir.dot( nrm ) < 0;
			const n = entering ? nrm.clone() : nrm.clone().negate();
			const eta = entering ? 1 / m.ior : m.ior;
			const cosi = - dir.dot( n ), k2 = 1 - eta * eta * ( 1 - cosi * cosi );
			if ( k2 < 0 ) dir = dir.clone().addScaledVector( n, 2 * cosi ).normalize();		// (total internal reflection: still inside)
			else {

				const f0 = ( ( 1 - m.ior ) / ( 1 + m.ior ) ) ** 2, cosT = Math.sqrt( k2 ), cosF = entering ? cosi : cosT;
				col.multiplyScalar( 1 - ( f0 + ( 1 - f0 ) * Math.pow( 1 - cosF, 5 ) ) );
				if ( entering ) col.multiply( m.tint );		// (the body's colour × its transmission, once a passage: three's)
				dir = dir.clone().multiplyScalar( eta ).addScaledVector( n, eta * cosi - cosT ).normalize();
				inside = entering ? m : null;
				passed = true;
				++ transmitted;
				if ( ++ tr > MAX_TRANSMIT ) return null;

			}
			if ( inside ) insideFrom = hit.point.clone();
			ray.set( hit.point.clone().addScaledVector( dir, 1e-4 ), dir );

		}
		return null;

	};
	const count = new Uint32Array( G * G ), hits = new Uint32Array( G * G ), landed = [];		// (landed: [ x, z, r, g, b, cell ] each)
	const shoot = ( k, n ) => { for ( let q = 0; q < n; ++ q ) { const L = trace( k % G, Math.floor( k / G ) ); if ( L ) { L.push( k ); landed.push( L ); ++ hits[ k ]; } } count[ k ] += n; };
	// pass one: even
	const first = Math.max( 1, Math.round( photons * FIRST / ( G * G ) ) );
	for ( let k = 0; k < G * G; ++ k ) shoot( k, first );
	// pass two: by the recorded (each cell's and its 8 neighbours' hits), EVEN of it evenly
	const rest = Math.max( 0, photons - first * G * G ), score = new Float64Array( G * G );
	let total = 0;
	for ( let k = 0; k < G * G; ++ k ) {

		const i = k % G, j = Math.floor( k / G );
		for ( let dj = - 1; dj <= 1; ++ dj ) for ( let di = - 1; di <= 1; ++ di ) { const a = i + di, b = j + dj; if ( a >= 0 && b >= 0 && a < G && b < G ) score[ k ] += hits[ b * G + a ] * ( di || dj ? 0.5 : 1 ); }
		total += score[ k ];

	}
	for ( let k = 0; k < G * G; ++ k ) shoot( k, Math.round( rest * ( EVEN / ( G * G ) + ( total > 0 ? ( 1 - EVEN ) * score[ k ] / total : ( 1 - EVEN ) / ( G * G ) ) ) ) );
	// the map: each landed photon's flux (its cell's over the cell's count × its transmittance) as a Gaussian
	const data = new Float32Array( 4 * res * res ), texel = extent / res, inv = 1 / texel;
	const x0 = c.x - extent / 2, z0 = c.z - extent / 2;
	const R = Math.ceil( 3 * sigma / texel ), norm = 1 / ( 2 * Math.PI * sigma * sigma );
	let recorded = 0;
	for ( const [ x, z, r, g, b, k ] of landed ) {

		const fx = ( x - x0 ) * inv - 0.5, fz = ( z - z0 ) * inv - 0.5, ix = Math.round( fx ), iz = Math.round( fz );
		if ( ix + R < 0 || iz + R < 0 || ix - R >= res || iz - R >= res ) continue;
		const f = 1 / count[ k ], fr = cellFlux.r * r * f, fg = cellFlux.g * g * f, fb = cellFlux.b * b * f;
		for ( let dz = - R; dz <= R; ++ dz ) for ( let dx = - R; dx <= R; ++ dx ) {

			const tx = ix + dx, tz = iz + dz;
			if ( tx < 0 || tz < 0 || tx >= res || tz >= res ) continue;
			const ex = ( tx - fx ) * texel, ez = ( tz - fz ) * texel;		// (sub-texel: from the photon's own position)
			const w = norm * Math.exp( - ( ex * ex + ez * ez ) / ( 2 * sigma * sigma ) ), t = 4 * ( tz * res + tx );
			data[ t ] += fr * w; data[ t + 1 ] += fg * w; data[ t + 2 ] += fb * w;

		}
		++ recorded;

	}
	S.geo.dispose();
	let shot = 0;
	for ( let k = 0; k < G * G; ++ k ) shot += count[ k ];
	const ms = performance.now() - t0;
	return { data, res, center: new THREE.Vector2( c.x, c.z ), extent, floorY,
		stats: { photons: shot, recorded, transmitted, triangles: S.triangles, bvhMs: Math.round( tBvh ), ms: Math.round( ms ), beam: + ( 2 * radius ).toFixed( 2 ), extent: + extent.toFixed( 2 ) } };

}

/** The scene state the map depends on: the sun, and the transmissive meshes' places (the lid's angle, the piano's pose). */
export function causticKey( scene, sun, target ) {

	const parts = [ sun.direction.toArray().map( v => v.toFixed( 4 ) ).join( ',' ), sun.color.toArray().map( v => v.toFixed( 4 ) ).join( ',' ), ( sun.omc ?? 0 ).toFixed( 6 ), target.min.toArray().concat( target.max.toArray() ).map( v => v.toFixed( 3 ) ).join( ',' ) ];
	scene.traverseVisible( o => { if ( o.isMesh && [ o.material ].flat().some( m => ( m?.transmission ?? 0 ) > 0 ) ) parts.push( o.geometry.uuid + ':' + o.matrixWorld.elements.map( v => v.toFixed( 4 ) ).join( ',' ) ); } );
	let h = 2166136261;
	const s = parts.join( ';' );
	for ( let i = 0; i < s.length; ++ i ) h = Math.imul( h ^ s.charCodeAt( i ), 16777619 ) >>> 0;
	return h.toString( 16 );

}
