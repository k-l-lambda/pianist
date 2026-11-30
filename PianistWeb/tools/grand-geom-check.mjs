// Geometric checks on the grand, before any render (img2threejs's rule: a pass is checked
// geometrically first, and each change is measured, not eyeballed).
//
//   node tools/grand-geom-check.mjs [--style grand-black|grand-white|grand-crystal] [--json]
//
// Builds the piano in Node with stand-in materials, then reports:
//   - the bounding box against the FIND GF patent's 150 W × 156–160 D × 100 H cm;
//   - per-material triangle counts;
//   - the CASE's hard edges: edges between two faces meeting at more than 60°, not split by a
//     bevel. Lacquer draws a highlight along a rounded edge and a hard aliased line along a sharp
//     one (cutaway's plate(): the border row's normal leans toward the wall for exactly this), so
//     this length is the number to drive down on the case's own panels.
//
// Only the geometry is built: no renderer, no GPU. Runs in a few seconds.
import * as THREE from 'three';

// the one DOM call in grand.js: the speaker grille's canvas texture
const ctx = new Proxy( {}, { get: ( t, k ) => ( k in t ? t[ k ] : () => undefined ), set: ( t, k, v ) => ( t[ k ] = v, true ) } );
globalThis.document = { createElement: () => ( { width: 0, height: 0, getContext: () => ctx } ) };
globalThis.window = globalThis.window ?? { devicePixelRatio: 1 };

const { buildGrand } = await import( '../src/grand.js' );

const argv = process.argv.slice( 2 );
const style = ( argv[ argv.indexOf( '--style' ) + 1 ] ?? 'grand-black' ).replace( /^--/, '' );
const asJson = argv.includes( '--json' );

const { makeMaterials } = await import( '../src/materials.js' );
const { TextureBaker } = await import( '../src/textures.js' ).catch( () => ( {} ) );

// stand-in materials: only their keys matter to the geometry, and the case's for the hard-edge report
const noop = new Proxy( {}, { get: () => undefined } );
let M;
try {

	M = TextureBaker ? makeMaterials( new TextureBaker(), style ) : null;

} catch ( e ) {

	M = null;

}
if ( ! M ) {

	// a baker needs a canvas too; fall back to plain materials under the keys grand.js reads
	const phys = o => new THREE.MeshPhysicalMaterial( o );
	M = { case: phys( { color: '#050505' } ), trim: phys( {} ), spruce: phys( {} ), maple: phys( {} ), plate: phys( {} ),
		brass: phys( {} ), steel: phys( {} ), copper: phys( {} ), keyWhite: phys( {} ), keyBlack: phys( {} ), keybed: phys( {} ),
		redFelt: phys( {} ), panel: phys( {} ), panelBack: phys( {} ), interior: phys( {} ), graphite: phys( {} ), rimInner: phys( {} ) };

}

const piano = buildGrand( M, { lidAngle: 34 } );
piano.group.updateWorldMatrix( true, true );

// ---------------------------------------------------------------- bounding box, in metres
const box = new THREE.Box3().setFromObject( piano.group );
const size = box.getSize( new THREE.Vector3() );
const spec = { W: 1.50, D: 1.58, H: 1.00 };		// FIND GF (grand.js's header): 150 W × 156–160 D × 100 H cm
const r3 = v => +v.toFixed( 3 );
const out = {
	style,
	bbox: { min: box.min.toArray().map( r3 ), max: box.max.toArray().map( r3 ), size: size.toArray().map( r3 ) },
	vsSpec: { W: r3( size.x / spec.W ), D: r3( size.z / spec.D ), H: r3( size.y / spec.H ) },
	trisByMaterial: {},
	hardEdges: {},
};

// ---------------------------------------------------------------- triangles per material
let total = 0;
piano.group.traverse( o => {

	if ( ! o.isMesh ) return;
	const n = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
	total += n;
	const mat = Array.isArray( o.material ) ? o.material[ 0 ] : o.material;
	const name = mat?.name || mat?.uuid?.slice( 0, 6 ) || 'none';
	out.trisByMaterial[ name ] = ( out.trisByMaterial[ name ] ?? 0 ) + n;

} );
out.trisTotal = total;

// ---------------------------------------------------------------- the case's hard edges
// Edges shared by two triangles whose normals differ by more than 60° are creases. Those on a
// bevel are many short ones on a ring of rounded faces; a plain box's are four long ones. Only
// the case (the lacquer) is reported, colour-agnostic; the clear parts are measured too, as their
// edges show just as much.
const HARD = 60 * Math.PI / 180;
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3(), n2a = new THREE.Vector3(), n2b = new THREE.Vector3(), n2c = new THREE.Vector3();
// Two lengths per mesh, both in metres:
//   geo  — edges where the two faces meet at more than 60°: the shape's own corners;
//   shade— edges where the two faces' SHADING normals (the normal attribute, which a bevel's lean
//          rewrites) disagree by more than 60°: the lines the coat will draw as an aliased edge
//          rather than a rounded highlight. cutaway's plate() leans the border row's normals for
//          exactly this, so `shade` is the number an edge treatment has to bring down.
function meshCreases( mesh ) {

	const pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal;
	if ( ! pos ) return { geo: 0, shade: 0 };
	const seen = new Map(), tri = pos.count / 3;
	for ( let t = 0; t < tri; ++ t ) {

		const i0 = 3 * t, i1 = 3 * t + 1, i2 = 3 * t + 2;
		a.fromBufferAttribute( pos, i0 ).applyMatrix4( mesh.matrixWorld );
		b.fromBufferAttribute( pos, i1 ).applyMatrix4( mesh.matrixWorld );
		c.fromBufferAttribute( pos, i2 ).applyMatrix4( mesh.matrixWorld );
		n.copy( c ).sub( b ).cross( a.clone().sub( b ) ).normalize();
		if ( nor ) { na.fromBufferAttribute( nor, i0 ); nb.fromBufferAttribute( nor, i1 ); nc.fromBufferAttribute( nor, i2 ); }
		else { na.copy( n ); nb.copy( n ); nc.copy( n ); }
		const P = [ a.clone(), b.clone(), c.clone() ], N = [ na.clone(), nb.clone(), nc.clone() ];
		for ( let i = 0; i < 3; ++ i ) {

			const j = ( i + 1 ) % 3, p = P[ i ], q = P[ j ];
			const key = [ p, q ].map( v => `${v.x.toFixed( 4 )},${v.y.toFixed( 4 )},${v.z.toFixed( 4 )}` ).sort().join( '|' );
			const hit = seen.get( key );
			if ( ! hit ) seen.set( key, { n: n.clone(), nv: [ N[ i ].clone(), N[ j ].clone() ], len: p.distanceTo( q ), order: [ p.clone(), q.clone() ] } );
			else {

				if ( hit.n.dot( n ) < Math.cos( HARD ) ) hit.geo = true;
				// compare the shading normals at the same two points
				const flip = hit.order[ 0 ].distanceToSquared( p ) > hit.order[ 0 ].distanceToSquared( q );
				const A = flip ? N[ j ] : N[ i ], B = flip ? N[ i ] : N[ j ];
				if ( A.dot( hit.nv[ 0 ] ) < Math.cos( HARD ) || B.dot( hit.nv[ 1 ] ) < Math.cos( HARD ) ) hit.shade = true;

			}

		}

	}
	let geo = 0, shade = 0;
	for ( const e of seen.values() ) {

		if ( ! Number.isFinite( e.len ) ) continue;		// (a degenerate triangle: NaN normals, not an edge)
		if ( e.geo ) geo += e.len;
		if ( e.shade ?? e.geo ) shade += e.len;

	}
	return { geo, shade };

}

// per mesh, so the length points at the parts that need an edge treatment
const parts = [];
piano.group.traverse( o => {

	if ( ! o.isMesh || ! o.geometry.attributes.position ) return;
	const mat = Array.isArray( o.material ) ? o.material[ 0 ] : o.material;
	if ( mat !== M.case && mat !== M.rimInner && mat !== M.plate ) return;
	const L = meshCreases( o ), B = new THREE.Box3().setFromObject( o ), bb = B.getSize( new THREE.Vector3() );
	parts.push( { mesh: o.name || o.parent?.name || '-', len: +L.shade.toFixed( 2 ), geo: +L.geo.toFixed( 2 ), size: bb.toArray().map( r3 ), lo: B.min.toArray().map( r3 ), hi: B.max.toArray().map( r3 ), key: mat === M.case ? 'case' : mat === M.plate ? 'plate' : 'rimInner' } );

} );
parts.sort( ( x, y ) => y.len - x.len );
out.parts = parts.slice( 0, 12 );
out.hardEdges.case = r3( parts.filter( p => p.key === 'case' ).reduce( ( s, p ) => s + p.len, 0 ) );
out.hardEdges.caseGeo = r3( parts.filter( p => p.key === 'case' ).reduce( ( s, p ) => s + p.geo, 0 ) );
if ( M.plate ) out.hardEdges.plate = r3( parts.filter( p => p.key === 'plate' ).reduce( ( s, p ) => s + p.len, 0 ) );

if ( asJson ) console.log( JSON.stringify( out, null, 2 ) );
else {

	console.log( `style ${style}` );
	console.log( `bbox  ${out.bbox.size.join( ' × ' )} m   (min ${out.bbox.min.join( ', ' )} / max ${out.bbox.max.join( ', ' )})` );
	console.log( `vs spec 150 W × 158 D × 100 H:   W ×${out.vsSpec.W}  D ×${out.vsSpec.D}  H ×${out.vsSpec.H}` );
	console.log( `triangles ${out.trisTotal}` );
	const top = Object.entries( out.trisByMaterial ).sort( ( x, y ) => y[ 1 ] - x[ 1 ] ).slice( 0, 8 );
	console.log( '  ' + top.map( ( [ k, v ] ) => `${k} ${v}` ).join( ', ') );
	console.log( `hard shading edges, case (m)  ${out.hardEdges.case} shading / ${out.hardEdges.caseGeo} geometric; plate ${out.hardEdges.plate}` );
	for ( const p of out.parts.slice( 0, 8 ) ) console.log( `  ${p.key.padEnd( 8 )} shade ${String( p.len ).padStart( 6 )} geo ${String( p.geo ).padStart( 6 )}  ${p.size.join( ' × ' )}  at ${p.lo.join( ', ' )} .. ${p.hi.join( ', ' )}` );

}
