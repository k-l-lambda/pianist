/**
 * One of Luminara's procedural ornaments (src/luminara-ornaments/<o>.js) alone on a shelf in a warm neutral studio,
 * lit as the close-up 22a45a68's shelves are: a strip above (an area light), a soft fill from the front, an
 * environment for the metals and glass. Query: o (name), az / el (deg: the camera round the object, 0 = its front,
 * + to its right; elevation), fov, dist (m; default: framed), y (its target height, a fraction of its height),
 * bg (0: transparent). Sets window.__ready, window.__info ({ size, triangles, materials }).
 * Driven by tools/ornament-shot.mjs.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const q = new URLSearchParams( location.search ), name = q.get( 'o' ) ?? 'headphones';
const renderer = new THREE.WebGLRenderer( { antialias: true, preserveDrawingBuffer: true } );
renderer.setPixelRatio( 1 ); renderer.setSize( innerWidth, innerHeight );
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = Number( q.get( 'exposure' ) ?? 0.72 );
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
document.body.appendChild( renderer.domElement );
RectAreaLightUniformsLib.init();
const scene = new THREE.Scene();
scene.background = new THREE.Color( '#efe4d6' );
const pm = new THREE.PMREMGenerator( renderer );
scene.environment = pm.fromScene( new RoomEnvironment(), 0.04 ).texture; scene.environmentIntensity = 0.55;
// the shelf: a white lacquered board, a cream back 0.3 m behind the object, a board above
const lac = new THREE.MeshPhysicalMaterial( { color: '#f4efe8', roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.15 } );
const wall = new THREE.MeshStandardMaterial( { color: '#efe6da', roughness: 0.9 } );
const board = new THREE.Mesh( new THREE.BoxGeometry( 1.6, 0.045, 0.6 ).translate( 0, - 0.0225, - 0.05 ), lac ); board.receiveShadow = true; scene.add( board );
const back = new THREE.Mesh( new THREE.PlaneGeometry( 1.6, 1.2 ).translate( 0, 0.6, - 0.33 ), wall ); back.receiveShadow = true; scene.add( back );
const top = new THREE.Mesh( new THREE.BoxGeometry( 1.6, 0.045, 0.6 ).translate( 0, 0.56, - 0.05 ), lac ); scene.add( top );
const strip = new THREE.RectAreaLight( '#ffd8ae', 12, 1.4, 0.03 ); strip.position.set( 0, 0.535, - 0.26 ); strip.lookAt( 0, 0, - 0.1 ); scene.add( strip );
const key = new THREE.DirectionalLight( '#fff1e2', 1.4 ); key.position.set( - 1.2, 1.6, 2.2 ); key.castShadow = true;
key.shadow.mapSize.set( 2048, 2048 ); key.shadow.radius = 6; key.shadow.blurSamples = 16;
Object.assign( key.shadow.camera, { left: - 0.5, right: 0.5, top: 0.8, bottom: - 0.2, near: 0.5, far: 5 } );
scene.add( key, new THREE.HemisphereLight( '#fff6ec', '#d8c8b4', 0.6 ) );
const camera = new THREE.PerspectiveCamera( Number( q.get( 'fov' ) ?? 25 ), innerWidth / innerHeight, 0.01, 20 );
const info = { name, size: null, triangles: 0, materials: [] };
try {

	const mod = await import( /* @vite-ignore */ `/src/luminara-ornaments/${ name }.js?t=${ Date.now() }` );
	const g = mod.build();
	if ( ! g ) throw new Error( 'build() returned null' );
	g.traverse( c => { if ( c.isMesh ) { c.castShadow = c.receiveShadow = true; info.triangles += ( c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count ) / 3; for ( const m of [ c.material ].flat() ) if ( ! info.materials.includes( m.name || m.type ) ) info.materials.push( m.name || m.type ); } } );
	scene.add( g );
	const b = new THREE.Box3().setFromObject( g ), sz = b.getSize( new THREE.Vector3() );
	info.size = sz.toArray().map( v => + v.toFixed( 4 ) ); info.min = b.min.toArray().map( v => + v.toFixed( 4 ) );
	const az = THREE.MathUtils.degToRad( Number( q.get( 'az' ) ?? 0 ) ), el = THREE.MathUtils.degToRad( Number( q.get( 'el' ) ?? 5 ) );
	const ty = b.min.y + sz.y * Number( q.get( 'y' ) ?? 0.5 ), R = Math.max( sz.x, sz.y, sz.z );
	const dist = Number( q.get( 'dist' ) ?? 0 ) || 0.85 * R / Math.tan( THREE.MathUtils.degToRad( camera.fov ) / 2 );
	camera.position.set( dist * Math.sin( az ) * Math.cos( el ), ty + dist * Math.sin( el ), dist * Math.cos( az ) * Math.cos( el ) );
	camera.lookAt( 0, ty, 0 );

} catch ( e ) { info.error = e.message; console.error( e ); }
await renderer.compileAsync( scene, camera );		// (every program compiled before the shot: else whole materials missed it)
for ( let i = 0; i < 4; ++ i ) { renderer.render( scene, camera ); await new Promise( r => requestAnimationFrame( r ) ); }
window.__info = info; window.__ready = true;
