// The Konzerthaus Berlin's Großer Saal as the concert hall's shell: tools/hall-asset.mjs's two packs
// (public/berlinhall/{stage,house}.glb; when missing, the hall stays procedural), with their own
// PBR materials (made from the source's baked textures: albedo, ORM, normal; gold leaf metallic,
// velvet with sheen; the chandeliers' and candles' emissive); near the piano, `-near` materials
// whose albedo is a sharper atlas on uv1.
//
// The packs' frame (metres, y up, x across with the audience's right +, z from the stage's front
// edge towards the back of the hall, y 0 at the stalls floor) -> the hall frame (hall.js: y 0 at
// the stage floor, the piano at z = -HALL.pianoAt): the stage's front strip, 0.61 m above the
// stalls and 2.6 m deep before the first riser, is the stage floor; the piano at its middle.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PlaneMirror, chainCompile } from './mirror.js';
import { finishBerlinWalls } from './berlinwalls.js';
import { CHANDELIER_PT_LOD, crystalInstances, crystalLayout, crystalMaterial, crystalMerged, crystalPTMaterial, frameGeometries } from './chandelier.js';

export const BERLIN = {
	apronHeight: 0.61,		// the stage's front strip above the stalls floor (m)
	apronDepth: 2.6,		// from the front edge to the first riser
	stageWidth: 17,		// between the stage's side walls (about)
	pianoAt: 1.3,			// the piano's centre behind the front edge
};

// per look (the packs' material extras): a varnish on the wooden floors and frames; gold leaf
// less than a full metal (a full metal mirrors the dark hall and reads as black)
const FINISH = {
	stageFloor: { tint: '#817a74', roughness: 0.8, clearcoat: 0.84, clearcoatRoughness: 0.21 },
	parquet: { tint: '#b7a99d', clearcoat: 0.48, clearcoatRoughness: 0.26 },
	parquetDark: { clearcoat: 0.32, clearcoatRoughness: 0.3 },
	woodFrame: { tint: '#ad8058', roughness: 0.76, clearcoat: 0.55, clearcoatRoughness: 0.2 },
	velvet: { tint: '#ca9fa8' },
	stagePanel: { tint: '#dfd9d4', clearcoat: 0.32, clearcoatRoughness: 0.29 },
	ivory: { tint: '#e0dddc', roughness: 0.8, clearcoat: 0.16, clearcoatRoughness: 0.34 },
	gilt: { metalness: 0.7 },
	bust: { clearcoat: 0.2, clearcoatRoughness: 0.15 },		// the composers' marble busts: a faint polish
	ivoryGilt: { metalness: 0.63, tint: '#d6d3d0' },
};
// the hall's chandeliers: two rows of seven over the stalls and the stage, their candle rings
// (2.3 m across) at 10.2 m (measured in the packs' frame: x, y, z)
export const BERLIN_CHANDELIERS = [ - 4.75, 4.75 ].flatMap( x => [ - 8.8, - 4.1, 0.5, 5.2, 9.8, 14.4, 19.0 ].map( z => [ x, 10.2, z ] ) );
// emissive materials by what lights them (the source's material names): the chandeliers and the
// wall sconces with the house lights, the candelabras' candles round the stalls with `lamps`
const LAMP_GROUP = { 'kronleuchter': 'house', 'kerzenstaender_klein': 'house', 'kerzen-2-low': 'lamps' };
const LAMP_TINT = '#ffd29a';
const LAMP_EMISSIVE = { house: 14, lamps: 6 };		// emissive intensity per unit of the preset's value (bright: lit bulbs and candles saturate)

// the stage floor's grain (tools/floor-detail.mjs: a generated maple surface, grey about 128; in
// the packs: the stage floor's materials' emissive slot, extras.floorDetail): tiled in world space
// along its boards (the packs' z: the atlas has the boards along u, the packs' z), multiplying the
// albedo on horizontal faces (not the risers' fronts)
const FLOOR_DETAIL = { tile: 0.6, strength: 1, along: [ 0, 0, 1 ], across: [ 1, 0, 0 ] };

// the floor's vents (tools/floor-grille.mjs; in the packs: a decal mesh per kind, extras.grille):
// alpha blended over the baked ones, drawn in front of the floor (polygon offset)
const GRILLE_OFFSET = { polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 4 };

/** `material` with the floor's grain detail (`tex`; `along`, `across`: world directions). */
function addFloorDetail( material, tex, along, across ) {

	const u = { uFloorDetail: { value: tex }, uFloorAlong: { value: along }, uFloorAcross: { value: across }, uFloorTile: { value: FLOOR_DETAIL.tile }, uFloorStrength: { value: FLOOR_DETAIL.strength } };
	material.userData.floorDetail = u;
	chainCompile( material, shader => {

		Object.assign( shader.uniforms, u );
		shader.vertexShader = shader.vertexShader
			.replace( '#include <common>', '#include <common>\nvarying vec3 vFloorPos;\nvarying float vFloorUp;' )
			.replace( '#include <project_vertex>', '#include <project_vertex>\nvFloorPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvFloorUp = normalize( mat3( modelMatrix ) * objectNormal ).y;' );
		shader.fragmentShader = shader.fragmentShader
			.replace( '#include <common>', '#include <common>\nuniform sampler2D uFloorDetail;\nuniform vec3 uFloorAlong, uFloorAcross;\nuniform float uFloorTile, uFloorStrength;\nvarying vec3 vFloorPos;\nvarying float vFloorUp;' )
			// A staggered maple floor, not a repeated image of the whole stage. Keep the scan's
			// actual panel breaks and vent locations. Filter the fine joints at grazing angles.
			.replace( '#include <map_fragment>', `#include <map_fragment>
			vec2 boardPos = vec2( dot( vFloorPos, uFloorAlong ), dot( vFloorPos, uFloorAcross ) );
			vec2 footprint = max( fwidth( boardPos ), vec2( 0.0001 ) );
			float row = floor( boardPos.y / 0.137 );
			float phase = fract( row * 0.618034 + 0.3 );
			vec2 pitch = vec2( 1.85, 0.137 );
			vec2 cell = boardPos / pitch + vec2( phase, 0.0 );
			float board = fract( sin( dot( floor( cell ), vec2( 17.13, 73.57 ) ) ) * 3724.35 );
			vec2 dist = ( 0.5 - abs( fract( cell ) - 0.5 ) ) * pitch;
			vec2 edge = ( 1.0 - smoothstep( vec2( 0.0 ), footprint + 0.001, dist ) ) * 0.001 / ( footprint + 0.001 );
			float horizontal = smoothstep( 0.7, 0.95, abs( vFloorUp ) );
			float joint = max( edge.x, edge.y ) * horizontal;
			float variation = ( board - 0.5 ) * horizontal * ( 1.0 - smoothstep( 0.018, 0.1, footprint.y ) );
			vec2 fuv = boardPos / uFloorTile;
			float grain = textureGrad( uFloorDetail, fuv + vec2( phase, board ), dFdx( fuv ), dFdy( fuv ) ).r / 0.502;
			diffuseColor.rgb *= mix( 1.0, grain, uFloorStrength * horizontal ) * ( 1.0 - 0.75 * joint + 0.32 * variation );` )
			.replace( '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
			roughnessFactor = clamp( roughnessFactor + 0.11 * variation + 0.28 * joint, 0.18, 1.0 );` )
			.replace( '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
			material.clearcoatRoughness += 0.09 * variation + 0.22 * joint;` );

	}, 'berlinFloorDetail' );
	material.needsUpdate = true;

}

/** Attribute -> plain Float32 (the packs are quantised: normalised integers). */
function toFloat( attr ) {

	const n = attr.count, s = attr.itemSize, out = new Float32Array( n * s );
	for ( let i = 0; i < n; ++ i ) for ( let c = 0; c < s; ++ c ) out[ i * s + c ] = attr.getComponent( i, c );
	return new THREE.BufferAttribute( out, s );

}

/** The pack's material as ours: physical (clearcoat, sheen), double-sided, sharp at grazing angles. */
function hallMaterial( m, anisotropy ) {

	const look = m.userData.look ?? '', f = FINISH[ look ] ?? {};
	const grain = m.userData.floorDetail ? m.emissiveMap : null;		// (its emissive slot carries the grain: not an emissive)
	const p = new THREE.MeshPhysicalMaterial( {
		name: m.name, color: m.color, map: m.map, roughness: m.roughness, metalness: f.metalness ?? m.metalness, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap,
		aoMap: m.aoMap, aoMapIntensity: m.aoMapIntensity, normalMap: m.normalMap, normalScale: m.normalScale,
		normalMapType: m.userData.objectNormal ? THREE.ObjectSpaceNormalMap : THREE.TangentSpaceNormalMap,		// (a bust's: its own frame)
		emissive: m.emissive, emissiveMap: grain ? null : m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
		transparent: m.transparent, depthWrite: m.depthWrite, ...( m.userData.grille ? GRILLE_OFFSET : {} ),
		clearcoat: f.clearcoat ?? 0, clearcoatRoughness: f.clearcoatRoughness ?? 0, side: m.userData.grille ? THREE.FrontSide : THREE.DoubleSide,
	} );
	if ( f.tint ) p.color.multiply( new THREE.Color( f.tint ) );
	if ( f.roughness ) p.roughness *= f.roughness;
	if ( look === 'stageFloor' ) p.normalScale.multiplyScalar( 0.55 );
	if ( m.name === 'buehne-platten' ) p.color.set( '#b09b87' );		// pale riser faces under the maple nosings
	if ( m.name === 'decke' || m.name === '2ter-oberrang' ) p.color.multiplyScalar( 0.72 );
	if ( look === 'organ' ) { p.color.multiply( new THREE.Color( '#babec6' ) ); p.roughness *= 1.25; }
	if ( m.sheen ) Object.assign( p, { sheen: m.sheen, sheenColor: m.sheenColor, sheenRoughness: m.sheenRoughness } );
	for ( const t of [ p.map, p.normalMap, p.roughnessMap, p.emissiveMap ] ) if ( t ) t.anisotropy = anisotropy;
	p.userData = { look, bust: !! m.userData.objectNormal, lamp: !! m.userData.lamp, lampGroup: m.userData.lamp ? LAMP_GROUP[ m.name.replace( /-near$/, '' ) ] ?? 'lamps' : null, grille: m.userData.grille ?? null, grain };
	if ( grain ) { grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.colorSpace = THREE.NoColorSpace; grain.anisotropy = anisotropy; grain.needsUpdate = true; }
	if ( p.userData.lamp ) p.emissive.set( LAMP_TINT );		// candle-warm, not white
	return p;

}

/** The packs' frame -> the hall frame (`pianoZ`: the piano's spot in the hall frame). */
export function berlinToHall( pianoZ ) {

	return new THREE.Matrix4().makeTranslation( 0, - BERLIN.apronHeight, pianoZ + BERLIN.pianoAt );

}

// the chandeliers (src/chandelier.js): their frame's gilt, the candles' wax; the crystals' glow from their
// candles per unit of `house` (the crystal material's uLamp)
const CHANDELIER_GILT = { color: '#d6ad5e', metalness: 0.85, roughness: 0.28 };
const CRYSTAL_GLOW = 2.2;

/**
 * The procedural chandeliers at BERLIN_CHANDELIERS (`M`: the packs' frame -> the world), in `group`
 * (userData.chandeliers: { crystal, raster: [ groups ], pt: [ groups ] }). Each: its frame (gilt, wax,
 * flames: a lamp of the `house` group), its crystals instanced (raster) and merged as glass (the path
 * tracer's, shown by setBerlinChandelierMode; coarser beyond CHANDELIER_PT_LOD.near of the piano).
 */
function addChandeliers( group, M ) {

	const F = frameGeometries();
	const gilt = new THREE.MeshStandardMaterial( CHANDELIER_GILT ), wax = new THREE.MeshStandardMaterial( { color: '#f3ede1', roughness: 0.45, emissive: '#ffd9a8', emissiveIntensity: 0.15 } );
	const flame = new THREE.MeshStandardMaterial( { color: '#000000', emissive: LAMP_TINT, emissiveIntensity: LAMP_EMISSIVE.house } );
	flame.userData.lamp = true; flame.userData.lampGroup = 'house';
	group.userData.lamps.push( flame );
	const crystal = crystalMaterial(), glass = crystalPTMaterial();
	const full = crystalLayout( { seed: 7 } );
	const ptGeo = { near: crystalMerged( crystalLayout( { seed: 7, pitchK: CHANDELIER_PT_LOD.nearPitch, scaleK: 1.15 } ) ), far: crystalMerged( crystalLayout( { seed: 7, pitchK: CHANDELIER_PT_LOD.pitch, scaleK: CHANDELIER_PT_LOD.scale } ) ) };
	const C = group.userData.chandeliers = { crystal, raster: [], pt: [], tris: { raster: 0, pt: 0, ptNear: ptGeo.near.attributes.position.count / 3, ptFar: ptGeo.far.attributes.position.count / 3, frame: ( F.gilt.attributes.position.count + F.wax.attributes.position.count + F.flame.attributes.position.count ) / 3 } };
	for ( const p of BERLIN_CHANDELIERS ) {

		const at = new THREE.Vector3( ...p ).applyMatrix4( M );
		const g = new THREE.Group();
		g.name = 'berlinHall:chandelier';
		g.position.copy( at );
		for ( const [ geo, mat ] of [ [ F.gilt, gilt ], [ F.wax, wax ], [ F.flame, flame ] ] ) {

			const m = new THREE.Mesh( geo, mat );
			m.castShadow = false; m.receiveShadow = mat !== flame;
			m.userData.ptNoOccluder = true;		// (round the chandelier's own light: pathtracer.js)
			m.userData.noAO = true;
			g.add( m );

		}
		const raster = new THREE.Group(), pt = new THREE.Group();
		for ( const im of crystalInstances( full, crystal ) ) { im.castShadow = false; im.userData.noAO = true; raster.add( im ); C.tris.raster += im.count * im.geometry.attributes.position.count / 3; }
		const lod = Math.hypot( at.x, at.z ) < CHANDELIER_PT_LOD.near ? 'near' : 'far';		// (the piano: the world's origin)
		C.tris.pt += ptGeo[ lod ].attributes.position.count / 3;
		const gm = new THREE.Mesh( ptGeo[ lod ], glass );
		pt.add( gm );
		pt.visible = false;
		raster.name = 'chandelier:crystals'; pt.name = 'chandelier:crystalsPT';
		g.add( raster, pt );
		C.raster.push( raster ); C.pt.push( pt );
		group.add( g );

	}

}

/** The chandeliers' crystals for the renderer: instanced (raster) or merged glass (the path tracer). */
export function setBerlinChandelierMode( group, mode ) {

	const C = group?.userData.chandeliers;
	if ( ! C ) return;
	for ( const g of C.raster ) g.visible = mode !== 'pathtrace';
	for ( const g of C.pt ) g.visible = mode === 'pathtrace';

}

/** The lamps' glow: the chandeliers and sconces at `house`, the candelabras at `lamps`; the chandeliers' crystals at house × `crystal` (the preset's). */
export function setBerlinLamps( group, { house, lamps, crystal = 1 } ) {

	for ( const m of group?.userData.lamps ?? [] ) {

		const v = m.userData.lampGroup === 'house' ? house : lamps;
		m.emissiveIntensity = LAMP_EMISSIVE[ m.userData.lampGroup ] * v;

	}
	// Warm incandescent lamps still give a little diffuse light at the low entrance
	// setting. Fade continuously to black and keep the house and candle circuits separate.
	group?.userData.wallWash?.value.set( 1.12 * Math.pow( lamps, 0.68 ), 0.61 * Math.pow( house, 0.68 ) );
	const C = group?.userData.chandeliers;
	if ( C ) C.crystal.userData.u.uLamp.value = CRYSTAL_GLOW * house * crystal;		// (`crystal`: the crystals' own glow over the room's light, the preset's 'crystal')

}

// ---- loading: the packs' bytes fetched as early as the page knows it needs them (prefetchBerlinHall),
// then parsed, built, their textures uploaded and their shaders compiled a frame at a time, so the
// page keeps drawing (and the progress bar moving) in between ----

const PACKS = [ 'stage', 'house' ];

/** Loading state of the packs, for the UI. phase: idle | download | build | upload | compile | ready | failed */
export const berlinStatus = { phase: 'idle', received: 0, total: 0 };

/** 0..1 through the loading (the download most of it: what takes long on a real connection). */
export function berlinProgress() {

	const s = berlinStatus;
	switch ( s.phase ) {

		case 'download': return s.total ? 0.85 * Math.min( 1, s.received / s.total ) : 0;
		case 'build': return 0.87;
		case 'upload': return 0.87 + 0.08 * ( s.uploaded ?? 0 );
		case 'compile': return 0.96;
		case 'ready': return 1;
		default: return 0;

	}

}

/** A short line for the progress bar. */
export function berlinStatusText() {

	const s = berlinStatus, mb = b => ( b / 1048576 ).toFixed( 1 );
	switch ( s.phase ) {

		case 'download': return s.total ? `Loading the hall · ${ mb( s.received ) } / ${ mb( s.total ) } MB` : `Loading the hall · ${ mb( s.received ) } MB`;
		case 'build': return 'Building the hall';
		case 'upload': return 'Preparing textures';
		case 'compile': return 'Preparing materials';
		case 'failed': return 'The hall failed to load';
		default: return '';

	}

}

let prefetch = null;

/** Start fetching the packs (safe to call repeatedly); resolves to their bytes, in PACKS' order. */
export function prefetchBerlinHall() {

	if ( prefetch ) return prefetch;
	const base = new URL( 'berlinhall/', new URL( import.meta.env.BASE_URL, location.href ) );
	berlinStatus.phase = 'download';
	const got = PACKS.map( () => 0 ), size = PACKS.map( () => 0 );
	const sum = a => a.reduce( ( x, y ) => x + y, 0 );
	prefetch = Promise.all( PACKS.map( async ( name, i ) => {

		const res = await fetch( new URL( `${ name }.glb`, base ), { priority: 'high' } );
		if ( ! res.ok ) throw new Error( `${ name }.glb: HTTP ${ res.status }` );
		// (a compressed response's length is not the body's: then no total, only the bytes so far)
		size[ i ] = res.headers.get( 'content-encoding' ) ? 0 : Number( res.headers.get( 'content-length' ) ) || 0;
		if ( size.every( v => v ) ) berlinStatus.total = sum( size );
		if ( ! res.body ) return res.arrayBuffer();
		const reader = res.body.getReader(), chunks = [];
		for ( ;; ) {

			const { done, value } = await reader.read();
			if ( done ) break;
			chunks.push( value );
			got[ i ] += value.length;
			berlinStatus.received = sum( got );

		}
		const out = new Uint8Array( got[ i ] );
		let o = 0;
		for ( const c of chunks ) { out.set( c, o ); o += c.length; }
		return out.buffer;

	} ) );
	prefetch.catch( () => { berlinStatus.phase = 'failed'; } );
	return prefetch;

}

/** Let a frame be drawn (or, in a hidden tab, where frames wait, go on after a moment). */
const nextFrame = () => new Promise( r => { const t = setTimeout( r, 100 ); requestAnimationFrame( () => { clearTimeout( t ); setTimeout( r, 0 ); } ); } );

/** Upload the group's textures to the GPU a few at a time (`renderer.initTexture`), drawing frames between. */
async function uploadTextures( group, renderer ) {

	const tex = new Set();
	group.traverse( o => {

		const m = o.material;
		if ( ! m ) return;
		for ( const k of [ 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap' ] ) if ( m[ k ] ) tex.add( m[ k ] );
		if ( m.userData.grain ) tex.add( m.userData.grain );

	} );
	let done = 0, t = performance.now();
	for ( const x of tex ) {

		renderer.initTexture( x );
		berlinStatus.uploaded = ++ done / tex.size;
		if ( performance.now() - t > 30 ) { await nextFrame(); t = performance.now(); }

	}

}

/**
 * Load the packs into one group of merged meshes in world space (`toWorld`: hall frame -> world;
 * `pianoZ`: the piano's spot, hall frame; `anisotropy`: the textures'; `renderer`: if given, the
 * textures are uploaded before it resolves). Resolves to the group, or null when the packs are not
 * there. Its shaders: compile them before showing it (ConcertHall.setModel).
 */
export async function loadBerlinHall( { toWorld, pianoZ, anisotropy = 8, renderer = null } ) {

	const loader = new GLTFLoader().setMeshoptDecoder( MeshoptDecoder );
	const base = new URL( 'berlinhall/', new URL( import.meta.env.BASE_URL, location.href ) ).href;
	const gltfs = [];
	try {

		const bufs = await prefetchBerlinHall();
		berlinStatus.phase = 'build';
		for ( const b of bufs ) { await nextFrame(); gltfs.push( await loader.parseAsync( b, base ) ); }

	} catch ( e ) {

		berlinStatus.phase = 'failed';
		console.warn( `Berlin hall: ${ e.message ?? e } (the packs: tools/hall-asset.mjs)` );
		return null;

	}

	const M = new THREE.Matrix4().multiplyMatrices( toWorld, berlinToHall( pianoZ ) );
	const parts = new Map();		// our material -> geometries (world)
	const busts = [];			// the composers' busts: each its own mesh, its node's transform kept
	const ours = new Map();		// the pack's material -> ours
	const meshes = [];
	for ( const g of gltfs ) { g.scene.updateMatrixWorld( true ); g.scene.traverse( o => { if ( o.isMesh ) meshes.push( o ); } ); }
	let t = performance.now();
	for ( const o of meshes ) {

		if ( performance.now() - t > 30 ) { await nextFrame(); t = performance.now(); }
		if ( o.material.name === 'kronleuchter' ) continue;		// (the scanned chandeliers: ours instead, src/chandelier.js)
		if ( ! ours.has( o.material ) ) ours.set( o.material, hallMaterial( o.material, anisotropy ) );
		const mat = ours.get( o.material );
		const geo = new THREE.BufferGeometry();
		// (uv1: a near material's albedo atlas, tools/hall-asset.mjs --originals)
		for ( const k of [ 'position', 'normal', 'uv', 'uv1' ] ) if ( o.geometry.attributes[ k ] ) geo.setAttribute( k, toFloat( o.geometry.attributes[ k ] ) );
		geo.setIndex( o.geometry.index.clone() );
		const W = new THREE.Matrix4().multiplyMatrices( M, o.matrixWorld );
		if ( mat.userData.bust ) { busts.push( { geo, mat, W } ); continue; }		// (its normal map is in its own frame: not merged)
		geo.applyMatrix4( W );
		if ( W.determinant() < 0 ) {		// a mirrored part: wind its triangles the other way round

			const I = geo.index.array;
			for ( let t = 0; t < I.length; t += 3 ) { const x = I[ t + 1 ]; I[ t + 1 ] = I[ t + 2 ]; I[ t + 2 ] = x; }

		}
		if ( ! parts.has( mat ) ) parts.set( mat, [] );
		parts.get( mat ).push( geo );

	}

	const along = new THREE.Vector3( ...FLOOR_DETAIL.along ).transformDirection( M ), across = new THREE.Vector3( ...FLOOR_DETAIL.across ).transformDirection( M );
	const group = new THREE.Group();
	group.name = 'berlinHall';
	const apron = new PlaneMirror( new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), 0 ), { blur: 0.9 } );
	group.userData.apron = apron;
	group.userData.apronMeshes = [];
	group.userData.lamps = [ ...parts.keys() ].filter( m => m.userData.lamp );
	for ( const [ mat, geos ] of parts ) {

		const geo = mergeGeometries( geos, false );
		geos.forEach( g => g.dispose() );
		// Only the main deck is on y=0. Leave all the higher risers in the reflection,
		// using the ordinary probe on them. Both draws share the pack's vertex buffers.
		if ( mat.userData.grain && mat.name === 'buehnen-parkett-near' ) {

			const y = geo.attributes.position, idx = geo.index.array, deck = [], rest = [];
			for ( let i = 0; i < idx.length; i += 3 ) {

				const a = idx[ i ], b = idx[ i + 1 ], c = idx[ i + 2 ];
				const onDeck = Math.max( Math.abs( y.getY( a ) ), Math.abs( y.getY( b ) ), Math.abs( y.getY( c ) ) ) < 0.005;
				( onDeck ? deck : rest ).push( a, b, c );

			}
			if ( deck.length ) {

				const surface = new THREE.BufferGeometry();
				for ( const [ k, attr ] of Object.entries( geo.attributes ) ) surface.setAttribute( k, attr );
				surface.setIndex( deck ); geo.setIndex( rest );
				const varnish = mat.clone();
				varnish.userData = { look: 'stageFloor', grain: mat.userData.grain };
				const bounds = new THREE.Box3(), corner = new THREE.Vector3();
				for ( const i of deck ) bounds.expandByPoint( corner.fromBufferAttribute( y, i ) );
				surface.boundingBox = bounds;
				addFloorDetail( varnish, mat.userData.grain, along, across );
				apron.addTo( varnish );
				const floor = new THREE.Mesh( surface, varnish );
				floor.name = 'berlinHall:apron'; floor.receiveShadow = true;
				group.userData.apronMeshes.push( floor ); group.add( floor );

			}

		}
		if ( mat.userData.grain ) addFloorDetail( mat, mat.userData.grain, along, across );
		const mesh = new THREE.Mesh( geo, mat );
		mesh.castShadow = ! mat.userData.lamp && ! mat.userData.grille;
		mesh.userData.ptNoOccluder = ! mesh.castShadow;		// (the path tracer too: pathtracer.js withPTMaterials; the chandeliers round their own lights)
		mesh.receiveShadow = true;
		if ( mat.userData.grille ) { mesh.userData.noAO = true; mesh.renderOrder = 1; }		// (transparent: not in GTAO's depth; after the floor)
		mesh.name = `berlinHall:${ mat.name }`;
		group.add( mesh );

	}
	for ( const { geo, mat, W } of busts ) {

		const mesh = new THREE.Mesh( geo, mat );
		mesh.matrixAutoUpdate = false; mesh.matrix.copy( W );		// (the dequantisation and its place: a uniform scale and a turn)
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.name = `berlinHall:${ mat.name }`;
		group.add( mesh );

	}
	await nextFrame();
	finishBerlinWalls( group );
	addChandeliers( group, M );
	for ( const g of gltfs ) g.scene.traverse( o => o.geometry?.dispose() );		// (the materials' textures: now ours)
	if ( renderer ) { berlinStatus.phase = 'upload'; await nextFrame(); await uploadTextures( group, renderer ); }
	return group;

}
