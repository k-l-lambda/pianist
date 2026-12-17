// The Berlin hall's two stage doors made real: in the scan each is only painted on the stage's side
// wall (a cream panelled leaf in a 3.6 cm reveal between two marble pilasters, beside the side
// terraces, ~2.2 m from the back of the stage). Its painted leaf (the wall's two triangles) is cut
// out and becomes a leaf on hinges, with raised painted panels, walnut veneer and brass handles; behind it a
// lined opening through the wall and a short corridor (warm, dim, a ceiling lamp) for a shot that
// starts outside. The leaves swing into the hall (pushed open from the corridor), hinged on the
// side towards the audience.
//
// In the hall's world frame (hall.js: y 0 the stage floor, +x towards the audience); `stage-right`
// is the +z door (stage right, facing the audience), `stage-left` the -z one. setDoor( which, open
// 0..1 ): 1 is 90 degrees open. floorAt( x, z ): the corridor's floor (the terrace's level) there,
// else null (hall.js floorHeight: the floor map has no floor beyond the wall).
//
// The corridor-facing (outer) door face: a walnut veneer (textures.js doorWalnut, its grain up the
// leaf) with its panels and mouldings as real geometry (panelledFace), matched to the door in
// render/berlinhall-intro/photoreal/01-corridor-door-ajar.jpg: broad bolection mouldings rolling up
// to a proud crest, a shadow line onto the recessed field, brass lever, rosette and key plate.

import * as THREE from 'three';

// (?doorgeo=0: the corridor face flat, with no panel geometry, as before the panels were real: to compare)
const DOOR_FLAT = typeof location !== 'undefined' && new URLSearchParams( location.search ).get( 'doorgeo' ) === '0';

// measured on the scan's wall (buehne-wand): the painted leaf, its reveal's depth, the terrace's floor
const LEAF = { x0: - 2.725, x1: - 1.754, y0: 0.417, y1: 2.536, z: 8.19 };
const FLOOR_Y = 0.346;
const WALL = 0.21;				// the opening's lining: from the leaf's plane back through the wall (to z 8.40)
const THICK = 0.04;				// the leaf
const GAP = 0.003;				// round the leaf in its opening
// the corridor behind (free of the scan: the stalls' side wall's back at x -1.72, the gallery's floor at y 3.55)
const CORR = { x0: - 4.6, x1: - 1.725, z1: 10.6, y1: 2.95 };		// (x1: flush with the hinge side's jamb)
const OPEN_MAX = Math.PI / 2;	// (any further and the leaf meets the pilaster beside it)

export const DOOR_NAMES = [ 'stage-right', 'stage-left' ];

/** The doors in `group` (the Berlin hall's, world-space meshes): cut, built and closed. Returns their controller. */
export function addStageDoors( group, baker ) {

	const wall = group.children.find( o => o.isMesh && /buehne-wand$/.test( o.name ) );
	if ( ! wall ) { console.warn( 'stagedoors: no stage wall' ); return null; }
	const mats = doorMaterials( baker );
	const doors = {};
	for ( const [ name, s ] of [ [ 'stage-right', 1 ], [ 'stage-left', - 1 ] ] ) {

		const leafTris = cutLeaf( wall.geometry, s );
		if ( ! leafTris ) { console.warn( `stagedoors: ${ name }: its painted leaf not found` ); continue; }
		const d = buildDoor( name, s, leafTris, wall.material, mats );
		group.add( d.root );
		doors[ name ] = d;

	}

	return {
		doors,
		names: Object.keys( doors ),
		/** Resolves when the corridor faces are ready (their veneer is baked synchronously). */
		ready: Promise.resolve(),
		/** Open `which` (a name, or 'both') to `open` (0 closed .. 1 at 90 degrees). */
		set( which, open ) {

			for ( const n of which === 'both' ? Object.keys( doors ) : [ which ] ) {

				const d = doors[ n ];
				if ( ! d ) throw new Error( `door ${ n }: no such door (${ Object.keys( doors ).join( ', ' ) })` );
				d.open = THREE.MathUtils.clamp( Number( open ) || 0, 0, 1 );
				d.pivot.rotation.y = - d.s * OPEN_MAX * d.open;
				d.pivot.updateMatrixWorld( true );

			}

		},
		get( which ) { return doors[ which === 'both' ? 'stage-right' : which ]?.open ?? 0; },
		/** The corridors' floor (world y) at world x, z, else null. */
		floorAt( x, z ) {

			if ( x < CORR.x0 || x > CORR.x1 ) return null;
			const a = Math.abs( z );
			// (the opening, from the reveal back, and the corridor; the floor map has the terrace up to the wall's face)
			if ( a >= LEAF.z - 0.04 && a <= CORR.z1 && ( a > LEAF.z + WALL || ( x >= LEAF.x0 && x <= LEAF.x1 ) ) ) return FLOOR_Y;
			return null;

		},
	};

}

/**
 * The corridor's own environment for the door's reflections (the corridor is outside the hall's probe, so
 * the varnish would otherwise have nothing but the lamp's point highlight to show). Equirectangular, in
 * linear values (the lamp above 1): the warm walls, a dark floor, the ceiling lamp's glow and the warm
 * wash of the hall through the opening. three.js PMREMs it the first time a material uses it.
 */
function corridorEnvironment() {

	const W = 128, H = 64, data = new Float32Array( W * H * 4 );
	for ( let y = 0; y < H; ++ y ) {

		const v = ( y + 0.5 ) / H;				// 0: down, 1: up
		for ( let x = 0; x < W; ++ x ) {

			const u = ( x + 0.5 ) / W, i = ( y * W + x ) * 4;
			// the walls' warm paint, brighter towards the ceiling and the far wall
			const k = 0.045 + 0.04 * THREE.MathUtils.smoothstep( v, 0.3, 0.8 );
			let r = k * 1.35, g = k * 1.0, b = k * 0.7;
			// the floor: darker, a little reflective of the hall's pool of light
			if ( v < 0.35 ) {

				const f = 1 - v / 0.35;
				r = r * ( 1 - 0.7 * f ) + 0.035 * f;
				g = g * ( 1 - 0.7 * f ) + 0.03 * f;
				b = b * ( 1 - 0.7 * f ) + 0.025 * f;

			}
			// the ceiling lamp over the corridor's middle: a warm glow, broad enough for a satin sheen
			const du = Math.min( Math.abs( u - 0.5 ), 1 - Math.abs( u - 0.5 ) ) / 0.16;
			const dv = ( v - 0.92 ) / 0.14;
			const glow = Math.exp( - ( du * du + dv * dv ) );
			r += 3.4 * glow; g += 2.3 * glow; b += 1.25 * glow;
			// the hall through the opening: a warm bright wedge at the horizon, a side
			const du2 = Math.min( Math.abs( u - 0.02 ), 1 - Math.abs( u - 0.02 ) ) / 0.2;
			const dv2 = ( v - 0.52 ) / 0.2;
			const door2 = Math.exp( - ( du2 * du2 + dv2 * dv2 ) );
			// The deep jamb cuts the doorway reflection into narrow vertical strips. Their
			// bright edges stay legible along the curved lever and the lacquered mouldings.
			const strip = ( Math.exp( - ( ( ( u - 0.18 ) / 0.021 ) ** 2 ) ) + Math.exp( - ( ( ( u - 0.78 ) / 0.028 ) ** 2 ) ) ) * Math.exp( - ( ( ( v - 0.56 ) / 0.22 ) ** 2 ) );
			r += 0.75 * door2 + 1.35 * strip; g += 0.55 * door2 + 1.14 * strip; b += 0.35 * door2 + 0.93 * strip;
			data[ i ] = r; data[ i + 1 ] = g; data[ i + 2 ] = b; data[ i + 3 ] = 1;

		}

	}
	const tex = new THREE.DataTexture( data, W, H, THREE.RGBAFormat, THREE.FloatType );
	tex.mapping = THREE.EquirectangularReflectionMapping;
	tex.minFilter = tex.magFilter = THREE.LinearFilter;
	tex.needsUpdate = true;
	return tex;

}

/** The outer-face (corridor side) material: walnut veneer, satin varnish over it. */
function outerLeafMaterial( baker, env ) {

	const veneer = baker.doorWalnut();
	return new THREE.MeshPhysicalMaterial( {
		name: 'stageDoorOuter', color: '#d6d3d1',
		map: veneer.map,
		roughnessMap: veneer.roughnessMap,
		normalMap: veneer.normalMap,
		normalScale: new THREE.Vector2( 0.35, 0.35 ),
		roughness: 1,
		metalness: 0,
		// the varnish: a satin coat, its highlight across the mouldings' crests, reflecting the corridor
		clearcoat: 1.0,
		clearcoatRoughness: 0.16,
		clearcoatNormalMap: veneer.normalMap,
		clearcoatNormalScale: new THREE.Vector2( 0.28, 0.28 ),
		envMap: env,
		envMapIntensity: 1.08,
	} );

}

function doorMaterials( baker ) {

	const std = ( o ) => new THREE.MeshStandardMaterial( o );
	const env = corridorEnvironment();
	return {
		// the leaf's edges and the lining: the leaf's cream paint (the hall side of the scan)
		paint: new THREE.MeshPhysicalMaterial( { color: '#bcab98', roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.34 } ),
		// the edges of the wooden leaf (seen edge-on from the corridor, and from the hall)
		edge: new THREE.MeshPhysicalMaterial( { color: '#5b3c26', roughness: 0.46, clearcoat: 0.7, clearcoatRoughness: 0.2, envMap: env, envMapIntensity: 0.6 } ),
		// brass: a warm antique alloy, dark in itself (the corridor's light does the shining), satin on the
		// rose and the key plate
		handle: new THREE.MeshPhysicalMaterial( { name: 'stageDoorBrass', color: '#785320', metalness: 1, roughness: 0.145, envMap: env, envMapIntensity: 0.56 } ),
		handleSatin: new THREE.MeshPhysicalMaterial( { name: 'stageDoorBrassSatin', color: '#674520', metalness: 1, roughness: 0.27, envMap: env, envMapIntensity: 0.51 } ),
		dark: std( { color: '#211812', roughness: 0.75 } ),				// the keyholes' shadow
		// the corridor: dimmed to ~60 % of the first version (its own glow; the lamp, which lights it in the path tracer)
		wall:     std( { color: '#a8977e', roughness: 0.85, emissive: new THREE.Color( '#8a6a44' ), emissiveIntensity: 0.095 } ),
		ceiling:  std( { color: '#9a9080', roughness: 0.9,  emissive: new THREE.Color( '#8a6a44' ), emissiveIntensity: 0.085 } ),
		skirting: std( { color: '#3d3128', roughness: 0.6,  emissive: new THREE.Color( '#20160c' ), emissiveIntensity: 0.06 } ),
		floor:    std( { color: '#5b4330', roughness: 0.55, emissive: new THREE.Color( '#4a3018' ), emissiveIntensity: 0.085 } ),
		lamp:     std( { color: '#f4e6cc', roughness: 0.6,  emissive: new THREE.Color( '#ffd9a6' ), emissiveIntensity: 1.3 } ),
		lampRim:  std( { color: '#6a5a44', metalness: 0.8, roughness: 0.4 } ),
		// the outer face of the leaf: walnut veneer, its panels and mouldings geometry
		outerFace: outerLeafMaterial( baker ),
	};

}

/**
 * The painted leaf's triangles on the wall (all three corners on its plane, inside its rectangle) taken
 * out of `geo` (indexed); returned as a non-indexed geometry with all of the wall's attributes.
 */
function cutLeaf( geo, s ) {

	const P = geo.attributes.position, I = geo.index.array, keep = [], cut = [];
	const inLeaf = i => Math.abs( P.getZ( i ) - s * LEAF.z ) < 0.008 && P.getX( i ) > LEAF.x0 - 0.01 && P.getX( i ) < LEAF.x1 + 0.01 && P.getY( i ) > LEAF.y0 - 0.01 && P.getY( i ) < LEAF.y1 + 0.01;
	for ( let t = 0; t < I.length; t += 3 ) ( inLeaf( I[ t ] ) && inLeaf( I[ t + 1 ] ) && inLeaf( I[ t + 2 ] ) ? cut : keep ).push( I[ t ], I[ t + 1 ], I[ t + 2 ] );
	if ( ! cut.length ) return null;
	geo.setIndex( keep );
	const out = new THREE.BufferGeometry();
	for ( const [ k, a ] of Object.entries( geo.attributes ) ) {

		const arr = new Float32Array( cut.length * a.itemSize );
		cut.forEach( ( i, j ) => { for ( let c = 0; c < a.itemSize; ++ c ) arr[ j * a.itemSize + c ] = a.getComponent( i, c ); } );
		out.setAttribute( k, new THREE.BufferAttribute( arr, a.itemSize ) );

	}
	return out;

}

/** A box between two corners (world), as a geometry. */
function box( x0, y0, z0, x1, y1, z1 ) {

	return new THREE.BoxGeometry( Math.abs( x1 - x0 ), Math.abs( y1 - y0 ), Math.abs( z1 - z0 ) ).translate( ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 );

}

/** A flat quad facing `n` ([nx, ny, nz]) at the centre `c` with half sizes along two axes. */
function quad( c, u, v, n ) {

	const g = new THREE.PlaneGeometry( 1, 1 );
	const m = new THREE.Matrix4().makeBasis( new THREE.Vector3( ...u ), new THREE.Vector3( ...v ), new THREE.Vector3( ...n ) ).setPosition( ...c );
	return g.applyMatrix4( m );

}

// The corridor face's panels (measured on the earlier painted texture, 1024 x 2048 over the leaf, rows from
// its top), as cast: per side of each panel the moulding's outer edge (E), the groove at its inner foot (G),
// where the raised field's bevel meets the flat (F), read off the painted lines (their brightness across them;
// the generated image is not quite symmetric)
const PANEL_PX = [
	// x: left E, G, F; right F, G, E; y: top E, G, F; bottom F, G, E (image rows)
	{ x: [ 134, 156, 194, 830, 864, 892 ], y: [ 113, 140, 177, 921, 957, 1014 ] },
	{ x: [ 134, 156, 194, 830, 864, 892 ], y: [ 1126, 1149, 1186, 1841, 1877, 1934 ] },
];
// the section, from the frame's plane (0) outward (+), along E -> G -> F: a quirk at the panel's edge, a
// broad bolection rolling up to its crest 13 mm proud (the photo's rounded face catches the light down the
// middle of the moulding), a fillet back, then a shadow line and the field's bevel in, the field recessed
// 10 mm. [ where (0: E, 1: G; 1..2: G -> F), height (m) ]
const PANEL_SECTION = [
	[ 0, - 0.0004 ], [ 0.025, 0.0028 ], [ 0.07, 0.0066 ], [ 0.13, 0.0098 ], [ 0.21, 0.0119 ], [ 0.31, 0.0129 ],
	[ 0.43, 0.0127 ], [ 0.55, 0.0115 ], [ 0.66, 0.0093 ], [ 0.76, 0.0067 ], [ 0.85, 0.0041 ], [ 0.92, 0.0019 ], [ 1, - 0.0012 ],
	[ 1, - 0.010 ], [ 1.035, - 0.010 ], [ 1.13, - 0.0091 ], [ 2, - 0.0084 ],
];

/**
 * The leaf's corridor face with its panels (pivot frame: x lx..rx, y y0..y1; the face THICK out from the hall's,
 * along s z): the frame flat (with holes), each panel's rings by the section, mitred at the corners, the field flat;
 * uv the leaf's 0..1 (as the flat face had), facets flat-shaded (the bevels' planes read).
 */
function panelledFace( lx, rx, y0, y1, s ) {

	const W = rx - lx, H = y1 - y0;
	const X = c => lx + c / 1024 * W, Y = r => y0 + ( 1 - r / 2048 ) * H;
	const tris = [];		// [ [ x, y, h ] x 3 ] wound counter-clockwise seen from outside (+h)
	// the frame: the leaf's rectangle less the panels' outer edges
	const shape = new THREE.Shape( [ new THREE.Vector2( lx, y0 ), new THREE.Vector2( rx, y0 ), new THREE.Vector2( rx, y1 ), new THREE.Vector2( lx, y1 ) ] );
	const rects = PANEL_PX.map( p => ( { E: [ X( p.x[ 0 ] ), X( p.x[ 5 ] ), Y( p.y[ 5 ] ), Y( p.y[ 0 ] ) ], G: [ X( p.x[ 1 ] ), X( p.x[ 4 ] ), Y( p.y[ 4 ] ), Y( p.y[ 1 ] ) ], F: [ X( p.x[ 2 ] ), X( p.x[ 3 ] ), Y( p.y[ 3 ] ), Y( p.y[ 2 ] ) ] } ) );
	for ( const r of rects ) {

		const [ a, b, c, d ] = r.E;
		shape.holes.push( new THREE.Path( [ new THREE.Vector2( a, c ), new THREE.Vector2( a, d ), new THREE.Vector2( b, d ), new THREE.Vector2( b, c ) ] ) );

	}
	const fg = new THREE.ShapeGeometry( shape ), fp = fg.attributes.position, fi = fg.index.array;
	for ( let i = 0; i < fi.length; i += 3 ) tris.push( [ 0, 1, 2 ].map( k => [ fp.getX( fi[ i + k ] ), fp.getY( fi[ i + k ] ), 0 ] ) );
	fg.dispose();
	// the panels: rings (rectangles at a height) from the outer edge in, joined side by side
	const lerp = ( A, B, t ) => A.map( ( v, k ) => v + ( B[ k ] - v ) * t );
	const quad = ( p, q, r, t, cx, cy ) => {

		// p q r t round the quad; its facing: outward (+h), or for an upright step towards the panel's middle
		const e1 = [ q[ 0 ] - p[ 0 ], q[ 1 ] - p[ 1 ], q[ 2 ] - p[ 2 ] ], e2 = [ r[ 0 ] - p[ 0 ], r[ 1 ] - p[ 1 ], r[ 2 ] - p[ 2 ] ];
		const n = [ e1[ 1 ] * e2[ 2 ] - e1[ 2 ] * e2[ 1 ], e1[ 2 ] * e2[ 0 ] - e1[ 0 ] * e2[ 2 ], e1[ 0 ] * e2[ 1 ] - e1[ 1 ] * e2[ 0 ] ];
		const mx = ( p[ 0 ] + r[ 0 ] ) / 2, my = ( p[ 1 ] + r[ 1 ] ) / 2;
		const flip = n[ 2 ] < - 1e-12 || ( Math.abs( n[ 2 ] ) <= 1e-12 && n[ 0 ] * ( cx - mx ) + n[ 1 ] * ( cy - my ) < 0 );
		if ( flip ) tris.push( [ p, r, q ], [ p, t, r ] ); else tris.push( [ p, q, r ], [ p, r, t ] );

	};
	for ( const r of rects ) {

		const ring = ( [ w, h ] ) => [ ...( w <= 1 ? lerp( r.E, r.G, w ) : lerp( r.G, r.F, w - 1 ) ), h ];
		const rings = PANEL_SECTION.map( ring );		// [ x0, x1, yb, yt, h ]
		const cx = ( r.F[ 0 ] + r.F[ 1 ] ) / 2, cy = ( r.F[ 2 ] + r.F[ 3 ] ) / 2;
		for ( let k = 0; k + 1 < rings.length; ++ k ) {

			const [ a0, a1, ab, at, ah ] = rings[ k ], [ b0, b1, bb, bt, bh ] = rings[ k + 1 ];
			quad( [ a0, at, ah ], [ a1, at, ah ], [ b1, bt, bh ], [ b0, bt, bh ], cx, cy );		// top
			quad( [ a1, ab, ah ], [ a0, ab, ah ], [ b0, bb, bh ], [ b1, bb, bh ], cx, cy );		// bottom
			quad( [ a0, ab, ah ], [ a0, at, ah ], [ b0, bt, bh ], [ b0, bb, bh ], cx, cy );		// left
			quad( [ a1, at, ah ], [ a1, ab, ah ], [ b1, bb, bh ], [ b1, bt, bh ], cx, cy );		// right

		}
		const [ f0, f1, fb, ft, fh ] = rings[ rings.length - 1 ];
		quad( [ f0, fb, fh ], [ f1, fb, fh ], [ f1, ft, fh ], [ f0, ft, fh ], cx, cy );		// the field

	}
	// out: the face THICK + h along s z; mirrored (s -1), wound the other way to keep facing the corridor
	const pos = new Float32Array( tris.length * 9 ), uv = new Float32Array( tris.length * 6 );
	tris.forEach( ( t, i ) => {

		const o = s < 0 ? [ t[ 0 ], t[ 2 ], t[ 1 ] ] : t;
		o.forEach( ( [ x, y, h ], k ) => {

			pos.set( [ x, y, s * ( THICK + h ) ], i * 9 + k * 3 );
			// (u up the leaf, v across it: the veneer's grain runs up the door)
			uv.set( [ ( y - y0 ) / H, ( x - lx ) / W ], i * 6 + k * 2 );

		} );

	} );
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) );
	g.computeVertexNormals();		// (not indexed: each facet's own, flat)
	return g;

}

function buildDoor( name, s, leafTris, wallMaterial, M ) {

	const root = new THREE.Group();
	root.name = `stageDoor:${ name }`;
	const mesh = ( geo, mat, parent = root, shadow = true ) => {

		const m = new THREE.Mesh( geo, mat );
		m.castShadow = shadow; m.receiveShadow = true;
		m.name = `${ root.name }:${ mat.name || mat.type }`;
		parent.add( m );
		return m;

	};
	const Z = v => s * v;			// (the -z door: the +z one's mirror)
	const zf = LEAF.z, zb = LEAF.z + WALL;

	// The pivot is on the hall-side edge of the hinge stile.
	const hx = LEAF.x1 - GAP, pivot = new THREE.Group();
	pivot.position.set( hx, 0, Z( zf ) );
	root.add( pivot );
	const lx0 = LEAF.x0 + GAP, ly0 = LEAF.y0 + GAP, ly1 = LEAF.y1 - GAP;
	{

		if ( DOOR_FLAT ) {

			// Keep the scan's original UVs on the flat interior comparison face.
			const p = leafTris.attributes.position;
			for ( let i = 0; i < p.count; ++ i ) {

				const u = ( p.getX( i ) - LEAF.x0 ) / ( LEAF.x1 - LEAF.x0 );
				const v = ( p.getY( i ) - LEAF.y0 ) / ( LEAF.y1 - LEAF.y0 );
				p.setXYZ( i, ( 1 - u ) * ( lx0 - hx ), ly0 + v * ( ly1 - ly0 ), 0 );

			}
			mesh( leafTris, wallMaterial, pivot );
			const back = new THREE.PlaneGeometry( hx - lx0, ly1 - ly0 );
			const uv = back.attributes.uv;
			for ( let i = 0; i < uv.count; ++ i ) uv.setXY( i, uv.getY( i ), s > 0 ? uv.getX( i ) : 1 - uv.getX( i ) );
			if ( s < 0 ) back.rotateY( Math.PI );
			mesh( back.translate( ( lx0 - hx ) / 2, ( ly0 + ly1 ) / 2, Z( THICK ) ), M.outerFace, pivot );

		} else {

			const outside = panelledFace( lx0 - hx, 0, ly0, ly1, s );
			const inside = panelledFace( lx0 - hx, 0, ly0, ly1, - s );
			mesh( outside, M.outerFace, pivot );
			mesh( inside.translate( 0, 0, Z( THICK ) ), M.paint, pivot );

		}
		// Only the four edges. The caps of a solid box would cover the recessed walnut
		// fields with untextured edge paint, as the fields sit 8–10 mm behind the stiles.
		const edges = box( lx0 - hx, ly0, 0, 0, ly1, Z( THICK ) );
		edges.setIndex( new THREE.BufferAttribute( edges.index.array.slice( 0, 24 ), 1 ) ); // ±x and ±y faces
		edges.clearGroups();
		mesh( edges, M.edge, pivot );
		// lever handles on both faces, at the free stile, 1.05 m up
		const hy = FLOOR_Y + 1.05;
		for ( const side of [ - 1, 1 ] ) {

			const hxl = lx0 - hx + ( DOOR_FLAT ? 0.13 : 0.07 );
			const zs = side < 0 ? 0 : Z( THICK ), out = side < 0 ? - s : s;
			const rose = new THREE.CylinderGeometry( 0.029, 0.031, 0.012, 40 ).rotateX( out * Math.PI / 2 ).translate( hxl, hy, zs + out * 0.006 );
			mesh( rose, M.handleSatin, pivot );
			mesh( new THREE.TorusGeometry( 0.026, 0.0026, 8, 40 ).translate( hxl, hy, zs + out * 0.012 ), M.handle, pivot );
			mesh( new THREE.CylinderGeometry( 0.013, 0.018, 0.009, 32 ).rotateX( out * Math.PI / 2 ).translate( hxl, hy, zs + out * 0.016 ), M.handle, pivot );
			const neck = new THREE.CylinderGeometry( 0.009, 0.009, 0.05, 20 ).rotateX( Math.PI / 2 ).translate( hxl, hy, zs + out * 0.03 );
			mesh( neck, M.handle, pivot );
			// the lever: towards the hinge, its end turned in a little (a flat-sided bar, not a rod)
			const lever = new THREE.CapsuleGeometry( 0.0095, 0.115, 6, 16 ).scale( 1, 1, 0.8 ).rotateZ( Math.PI / 2 ).translate( hxl + 0.065, hy, zs + out * 0.055 );
			mesh( lever, M.handle, pivot );
			// the key plate below the rose: an oval brass plate (a capsule flattened to 4 mm), its keyhole dark
			const py = hy - 0.105;
			mesh( new THREE.CapsuleGeometry( 0.0165, 0.03, 6, 16 ).scale( 1, 1, 0.12 ).translate( hxl, py, zs + out * 0.0055 ), M.handleSatin, pivot );
			mesh( new THREE.CapsuleGeometry( 0.014, 0.03, 6, 16 ).scale( 1, 1, 0.13 ).translate( hxl, py, zs + out * 0.007 ), M.handle, pivot );
			mesh( new THREE.CylinderGeometry( 0.0052, 0.0052, 0.0015, 16 ).rotateX( Math.PI / 2 ).translate( hxl, py + 0.007, zs + out * 0.009 ), M.dark, pivot );
			mesh( box( hxl - 0.0022, py - 0.009, 0, hxl + 0.0022, py + 0.006, out * 0.0018 ).translate( 0, 0, zs + out * 0.008 ), M.dark, pivot );

		}

	}

	// the opening through the wall: its lining (jambs, head, a sill to the terrace's level), from the reveal back
	{

		const x0 = LEAF.x0, x1 = LEAF.x1, y0 = LEAF.y0, y1 = LEAF.y1, t = 0.025;
		mesh( box( x0 - t, FLOOR_Y, Z( zf ), x0, y1 + t, Z( zb ) ), M.paint );
		mesh( box( x1, FLOOR_Y, Z( zf ), x1 + t, y1 + t, Z( zb ) ), M.paint );
		mesh( box( x0 - t, y1, Z( zf ), x1 + t, y1 + t, Z( zb ) ), M.paint );
		mesh( box( x0, FLOOR_Y, Z( zf ), x1, y0, Z( zb ) ), M.skirting );
		// Threshold wear strips and a stepped casing hide the plaster-to-lining joint.
		for ( const z of [ zf + 0.068, zb - 0.025 ] ) mesh( box( x0, y0, Z( z ), x1, y0 + 0.002, Z( z + 0.016 ) ), M.handleSatin );
		for ( const [ w, d ] of [ [ 0.074, 0.013 ], [ 0.05, 0.021 ], [ 0.018, 0.03 ] ] ) {

			mesh( box( x0 - w, FLOOR_Y, Z( zb ), x0, y1 + w, Z( zb + d ) ), M.paint );
			mesh( box( x1, FLOOR_Y, Z( zb ), x1 + w, y1 + w, Z( zb + d ) ), M.paint );
			mesh( box( x0, y1, Z( zb ), x1, y1 + w, Z( zb + d ) ), M.paint );

		}

	}

	// the corridor: inward-facing walls (unseen from the hall), the wall towards the hall with the opening in it
	{

		const { x0, x1, z1, y1 } = CORR, y0 = FLOOR_Y, cx = ( x0 + x1 ) / 2, cz = ( zb + z1 ) / 2, w = x1 - x0, d = z1 - zb, h = y1 - y0, cy = ( y0 + y1 ) / 2;
		// (each quad's two axes crossed along its normal, for either door: else its triangles face away)
		mesh( quad( [ cx, y0, Z( cz ) ], [ w, 0, 0 ], [ 0, 0, - d ], [ 0, 1, 0 ] ), M.floor );
		mesh( quad( [ cx, y1, Z( cz ) ], [ w, 0, 0 ], [ 0, 0, d ], [ 0, - 1, 0 ] ), M.ceiling );
		mesh( quad( [ cx, cy, Z( z1 ) ], [ - s * w, 0, 0 ], [ 0, h, 0 ], [ 0, 0, - s ] ), M.wall );		// the far wall
		mesh( quad( [ x0, cy, Z( cz ) ], [ 0, 0, - d ], [ 0, h, 0 ], [ 1, 0, 0 ] ), M.wall );
		mesh( quad( [ x1, cy, Z( cz ) ], [ 0, 0, d ], [ 0, h, 0 ], [ - 1, 0, 0 ] ), M.wall );
		// the wall towards the hall, round the opening (four quads)
		const ox0 = LEAF.x0 - 0.025, ox1 = LEAF.x1 + 0.025, oy1 = LEAF.y1 + 0.025;
		const near = ( a, b, c, e ) => b - a > 0.005 && mesh( quad( [ ( a + b ) / 2, ( c + e ) / 2, Z( zb ) ], [ s * ( b - a ), 0, 0 ], [ 0, e - c, 0 ], [ 0, 0, s ] ), M.wall );
		near( x0, ox0, y0, y1 );
		near( ox1, x1, y0, y1 );
		near( ox0, ox1, oy1, y1 );
		// skirting along the walls
		const sk = 0.1, st = 0.015;
		mesh( box( x0, y0, Z( z1 - st ), x1, y0 + sk, Z( z1 ) ), M.skirting );
		mesh( box( x0, y0, Z( zb ), x0 + st, y0 + sk, Z( z1 ) ), M.skirting );
		mesh( box( x1 - st, y0, Z( zb ), x1, y0 + sk, Z( z1 ) ), M.skirting );
		mesh( box( x0, y0, Z( zb ), ox0, y0 + sk, Z( zb + st ) ), M.skirting );
		mesh( box( ox1, y0, Z( zb ), x1, y0 + sk, Z( zb + st ) ), M.skirting );
		// a round ceiling lamp, over the corridor's middle in front of the door
		const lx = ( LEAF.x0 + LEAF.x1 ) / 2 - 0.4, lz = Z( ( zb + z1 ) / 2 );
		mesh( new THREE.CylinderGeometry( 0.17, 0.15, 0.06, 32 ).translate( lx, y1 - 0.045, lz ), M.lamp, root, false );
		mesh( new THREE.CylinderGeometry( 0.18, 0.18, 0.015, 32 ).translate( lx, y1 - 0.008, lz ), M.lampRim, root, false );
		// the lamp's own light: the corridor is outside the hall's lights and its probe, and the emissive alone
		// lights nothing in the raster path, so the door's face would stay black there (the veneer and its
		// mouldings read only with the lamp on them, as in the corridor's reference photograph)
		// No hard range cutoff: even the dim reflected corridor light needs to reach
		// the terrace when the house is dark and the door swings open.
		const lamp = new THREE.PointLight( '#fff0df', 3.6, 0, 2 );
		lamp.name = `${ root.name }:lampLight`;
		lamp.position.set( lx, y1 - 0.12, lz );
		root.add( lamp );

	}

	return { name, s, root, pivot, open: 0 };

}
