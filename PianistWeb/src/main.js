import * as THREE from 'three';
import { toneMix, TONE_ID, withToneMix } from './tonemix.js';		// (first: it patches three's tone mapping chunk)
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import GUI from 'lil-gui';

import { TextureBaker } from './textures.js';
import { makeMaterials, STYLES, applyGlass } from './materials.js';
import { buildUpright } from './upright.js';
import { buildGrand } from './grand.js';
import { Room } from './room.js';
import { ConcertHall } from './hall.js';
import { Luminara, prefetchLuminara, luminaraStatus, luminaraPhase, luminaraProgress, luminaraStatusText } from './luminara.js';
import { Azurea, prefetchAzurea, azureaStatus, azureaPhase, azureaProgress, azureaStatusText } from './azurea.js';
import { CameraConfine, insideVolume } from './camclamp.js';
import { berlinProgress, berlinStatus, berlinStatusText, prefetchBerlinHall } from './berlinhall.js';
import { GIProbe } from './gi.js';
import { PlaneMirror, chainCompile } from './mirror.js';
import { PathTracer, fitTextureSize } from './pathtracer.js';
import { PTSnapshot } from './ptsnapshot.js';
import { PTPost, makeHDRClamp } from './ptpost.js';
import { captureScreen } from './ptscreen.js';
import { captureState, applyState } from './scenestate.js';
import { KeyShadow } from './keyshadow.js';
import { HandheldMode } from './handheldmode.js';
import { Synth } from './synth.js';
import { prefetchSoundfont, soundfontStatus } from './soundfont.js';
import { MidiFilePlayer } from './midi.js';
import { ScriptPlayer } from './script.js';
import { PianoRoll, excludeFromGTAO } from './pianoroll.js';
import { PITCH_MIN, PITCH_MAX } from './keyboard.js';
import { RENDER, RENDER_OPTS, clock, reseedRandom } from './rendermode.js';
import { OfflineFrame, toBase64, halton2, METER_W, METER_H } from './offline.js';
import { AudioLog, renderAudio, roomAPI } from './renderaudio.js';

const HQ_OFFLINE = RENDER && RENDER_OPTS.hq;		// the offline quality profile (rendermode.js `hq`): finer mirrors, probe and AO

// start downloading the piano sound right away, in parallel with building the scene
prefetchSoundfont();

// let the loading screen paint before the (blocking) scene build starts
await new Promise( r => requestAnimationFrame( () => setTimeout( r, 0 ) ) );

// scene parameters from the URL: the query (?gi&style=grand-black) and/or the hash, which wins:
//   #?gi&grand-black&pathtrace&handheld&screen&script=path/to/scene.yaml
// Bare words in the hash: a piano style id, `realtime` / `pathtrace`, or a flag (gi, handheld,
// screen, loading, capture). key=value: style, mode, gi=0|1, exposure, tone=AgX|ACES|Neutral,
// shadow=vsm, preset, shake, hall=procedural, venue=room|hall|luminara|azurea (a grand's, over its style's), script (a name in public/scripts/, a path from the
// site root, or a URL), at (start the script that far in: 95, 1:35, 1:35.5; the part before runs
// silently at once). Changing the hash reloads the scene with the new parameters.
const params = new URLSearchParams( location.search );
for ( const [ key, value ] of new URLSearchParams( location.hash.replace( /^#\??/, '' ) ) ) {

	if ( value === '' && STYLES.some( s => s.id === key ) ) params.set( 'style', key );
	else if ( value === '' && ( key === 'realtime' || key === 'pathtrace' ) ) params.set( 'mode', key );
	else params.set( key, value );

}

window.addEventListener( 'hashchange', () => location.reload() );

const settings = {
	style: params.get( 'style' ) ?? 'upright-oak',
	mode: params.get( 'mode' ) ?? 'realtime',		// 'realtime' | 'pathtrace'
	// global illumination / high quality: off favours frame rate (see applyQuality)
	gi: params.has( 'gi' ) ? params.get( 'gi' ) !== '0' : RENDER,		// offline render (rendermode.js): on
	exposure: Number( params.get( 'exposure' ) ?? 1.7 ),
	toneMapping: params.get( 'tone' ) ?? 'AgX',		// AgX | ACES | Neutral (else the venue preset's)
	ao: true,
	aoRadius: 0.25,
	bloom: 0.12,
	giBounces: 2,
	ptBounces: 8,
	ptSamples: 128,		// a path-traced snapshot's samples per pixel (ptsnapshot.js)
	// the path tracer's lens (a snapshot's, an offline render's): depth of field off, or an f-number and the
	// focus (auto: the piano's centre along the view; else ptFocus m)
	ptDof: false,
	ptFStop: 2.8,
	ptAutoFocus: true,
	ptFocus: 2,
	// the path tracer's image denoised (ptdenoise.js: the illumination filtered, variance-guided)
	ptDenoise: RENDER ? RENDER_OPTS.denoise : params.has( 'denoise' ),
	// ?mask=1: the piano and its bench alone, white on black (the image models' inpainting mask; the
	// camera and framing are the frame's own)
	mask: params.has( 'mask' ) && params.get( 'mask' ) !== '0',
	lidAngle: 34,
	volume: 0.5,
};

// the venue of a style: the uprights in the room, each grand in its own (the black in the
// concert hall, the white in Luminara; ?venue= for another)
const venueOf = style => style.type === 'grand' ? params.get( 'venue' ) ?? style.venue ?? 'hall' : 'room';
// fetch its packs now, while the scene builds
{

	const style = STYLES.find( s => s.id === settings.style );
	if ( style && venueOf( style ) === 'hall' && params.get( 'hall' ) !== 'procedural' && ! RENDER ) prefetchBerlinHall();
	if ( style && venueOf( style ) === 'luminara' ) prefetchLuminara();
	if ( style && venueOf( style ) === 'azurea' ) prefetchAzurea();

}

// ---------------------------------------------------------------------------
// renderer

const renderer = new THREE.WebGLRenderer( { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has( 'capture' ) || RENDER } );
renderer.setPixelRatio( RENDER ? RENDER_OPTS.pixelRatio : Math.min( window.devicePixelRatio, 2 ) );
renderer.setSize( window.innerWidth, window.innerHeight );
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
// shadow maps are re-rendered only when something moved or the lighting changed (see frame)
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = params.get( 'shadow' ) === 'vsm' ? THREE.VSMShadowMap : THREE.PCFShadowMap;
document.body.appendChild( renderer.domElement );

const TONE = { AgX: THREE.AgXToneMapping, ACES: THREE.ACESFilmicToneMapping, Neutral: THREE.NeutralToneMapping };

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera( 36, window.innerWidth / window.innerHeight, 0.03, 60 );

const controls = new OrbitControls( camera, renderer.domElement );
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.35;
controls.maxDistance = 5.0;
controls.maxPolarAngle = Math.PI * 0.53;
const cameraConfine = new CameraConfine();		// (the venue's walls, floor and ceiling: src/camclamp.js)

const baker = new TextureBaker( renderer );
// venues, by the piano's type: uprights in the room, grands in the concert hall
const room = new Room( scene, baker );
const hall = new ConcertHall( scene, baker );
const luminara = new Luminara( scene, baker );
if ( HQ_OFFLINE ) luminara.mirrorScale = 1;		// (its floor's reflection at the frame's size)
const azurea = new Azurea( scene, baker );
if ( HQ_OFFLINE ) azurea.mirrorScale = 1;
const venues = { room, hall, luminara, azurea };
let venue = room;
room.activate();
const probe = new GIProbe( renderer, scene, { size: HQ_OFFLINE ? 512 : 256 } );
const keyShadow = new KeyShadow( renderer );
// offline render: false while frames only advance the timeline (render-audio.mjs, the skip to
// --from): state is updated (script, MIDI, recordings, camera, person, keys, roll), nothing drawn
let drawFrames = true;

const MIRROR_GAIN = 2.5;
const MIRROR_SIZE = 1024;		// mirror cube face (px): at 256 the reflection shows the texels as steps
// Offline render: the screen mirror is read at least this rough (from the blurred PMREM levels),
// so the person shows as a soft ghost rather than a sharp, pixel-stepped outline. Environment
// lookups only (the sun's highlight keeps the lacquer's own roughness). 0.11: fainter; from about
// 0.17 the person is gone
const MIRROR_BLUR = 0.08;
function blurMirror( mat ) {

	if ( mat.userData.mirrorBlur ) return;
	mat.userData.mirrorBlur = true;
	chainCompile( mat, shader => {

		const chunk = THREE.ShaderChunk.lights_fragment_maps
			.replace( 'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )', `getIBLRadiance( geometryViewDir, geometryNormal, max( material.roughness, ${ MIRROR_BLUR.toFixed( 3 ) } ) )` )
			.replace( 'material.clearcoatRoughness )', `max( material.clearcoatRoughness, ${ MIRROR_BLUR.toFixed( 3 ) } ) )` );
		shader.fragmentShader = shader.fragmentShader.replace( '#include <lights_fragment_maps>', chunk );

	}, 'mirrorBlur' );
	mat.needsUpdate = true;

}
// the piano's screen: a planar reflection (src/mirror.js) of the room in its glass, sharp (the probe's
// cube, 256 a face from the room's middle, put a soft, misplaced room in it). Off while the handheld
// camera's own mirror capture (its person in the glass) is in use, in the path tracer, and when the
// screen is out of view
const screenMirror = new PlaneMirror( new THREE.Plane(), { blur: 0.5 } );
let screenMirrorOf = null, screenHide = [], screenBox = new THREE.Box3(), handheldMirror = false;
const _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();
function updateScreenMirror() {

	const panel = piano?.roll?.screen && piano.materials?.panel;
	if ( ! panel || handheldMirror || settings.mode === 'pathtrace' ) { screenMirror.uniforms.uMirrorOn.value = 0; return; }
	if ( screenMirrorOf !== piano ) {		// (a new piano: its panel's material reads it; what lies on the glass hidden from it)

		screenMirrorOf = piano;
		screenMirror.addTo( panel );
		screenHide = [];
		screenBox.makeEmpty();
		piano.group.traverse( o => { if ( o.isMesh && o.material === panel ) { screenHide.push( o ); screenBox.expandByObject( o ); } if ( o.name === 'pianoRoll' ) screenHide.push( o ); } );

	}
	const R = piano.roll;
	piano.group.updateMatrixWorld();
	screenMirror.plane.setFromNormalAndCoplanarPoint( _n.crossVectors( _x, R.up ).normalize(), R.origin ).applyMatrix4( piano.group.matrixWorld );
	screenMirror.update( renderer, scene, camera, screenHide, HQ_OFFLINE ? 1 : settings.gi ? 0.5 : 0.35, cam => {

		_frustum.setFromProjectionMatrix( _pm.multiplyMatrices( cam.projectionMatrix, cam.matrixWorldInverse ) );
		return _frustum.intersectsBox( screenBox );

	} );

}

// the piano's centre (what the phone focuses on), measured once per piano
const _subject = new THREE.Vector3(), _subjectBox = new THREE.Box3();
let _subjectOf = null;
function pianoCentre() {

	if ( ! piano ) return null;
	if ( _subjectOf !== piano.group ) {

		_subjectBox.setFromObject( piano.group ).getCenter( _subject );
		_subjectOf = piano.group;

	}

	return _subject;

}

const screenPlane = new THREE.Plane(), _n = new THREE.Vector3(), _x = new THREE.Vector3( 1, 0, 0 );
// handheld camera mode (handheldmode.js): shake, walking, height cap, FOV zoom, person in reflections
const handheld = new HandheldMode( {
	camera, controls, scene, renderer,
	isPathTracing: () => settings.mode === 'pathtrace',
	specularCapture: ( eye, ahead ) => {

		if ( ! drawFrames ) return;		// offline render, not drawing: no mirror to capture
		const opts = { lights: venue.specularOff, objects: venue.probeHidden };
		const panel = piano?.roll?.screen && piano.materials?.panel;
		venue.capturing = true;
		handheldMirror = !! panel;		// (its own mirror capture in the screen: the planar one off)
		if ( panel ) {

			// a flat screen: exact planar reflection of the person, on the screen only. Lit by the
			// sun as well (sunlit walls and floor belong in a mirror), and brighter than the black
			// panel's 4-8 % reflectance: under AgX that would sink into the shadow toe (a wall at
			// 92/255 came out at 4/255), and the room should read in the screen, the person dark
			// against it
			const R = piano.roll;
			piano.group.updateMatrixWorld();
			screenPlane.setFromNormalAndCoplanarPoint( _n.crossVectors( _x, R.up ).normalize(), R.origin ).applyMatrix4( piano.group.matrixWorld );
			panel.envMap = probe.updateMirror( eye, screenPlane, [ piano.group ], { objects: opts.objects, size: MIRROR_SIZE } );
			// Berlin's illuminated galleries are much brighter than the studio probe. Keep the
			// hall legible in the dark glass without turning the display into a brown light box.
			panel.envMapIntensity = venue === hall && hall.berlinShown ? 0.85 : MIRROR_GAIN;
			if ( RENDER ) blurMirror( panel );

		} else probe.updateSpecular( ahead, piano ? [ piano.group ] : [], opts );
		venue.capturing = false;

	},
	specularRestore: () => {

		if ( piano?.materials?.panel ) piano.materials.panel.envMapIntensity = 1;
		handheldMirror = false;
		applySpecularEnv();

	},
	subject: () => pianoCentre(),
	defocus: ( duration, amount ) => startDefocus( duration, amount ),
	bounds: () => venue.bounds(),
	floorHeight: ( x, z ) => venue.floorHeight?.( x, z ) ?? null,
} );
renderer.debug.onShaderError = ( gl, program, vs, fs ) => {

	const log = gl.getProgramInfoLog( program ) + '\n' + gl.getShaderInfoLog( vs ) + '\n' + gl.getShaderInfoLog( fs );
	console.error( 'Shader build failed:', log );
	if ( keyShadow.enabled ) {

		console.warn( 'Disabling the keyboard shadow map on this GPU' );
		keyShadow.broken = true;
		keyShadow.setEnabled( false );

	}

};
const pathTracer = new PathTracer( renderer );
const synth = new Synth();
const audioLog = RENDER ? new AudioLog() : null;		// offline render: the sound track's events

// ---------------------------------------------------------------------------
// post-processing

const composerTarget = new THREE.WebGLRenderTarget( 1, 1, { type: THREE.HalfFloatType, samples: 4 } );
const composer = new EffectComposer( renderer, composerTarget );
const renderPass = new RenderPass( scene, camera );
const gtaoPass = new GTAOPass( scene, camera, 1, 1 );
excludeFromGTAO( gtaoPass );		// the additive MIDI roll must not occlude
gtaoPass.output = GTAOPass.OUTPUT.Default;
// Bloom after the exposure: its threshold in exposed scene-linear units (what the tone mapping sees, 1 ≈ the curve's
// white), the same whatever the preset's or the auto exposure's adaptation. The buffer stays unexposed (the offline
// accumulation, the meter read it): thresholding the unexposed light at T / exposure and adding it there is the
// same image as bloom on the exposed light (UnrealBloomPass's high pass passes a pixel whole above its threshold, its
// blur is linear), so the pass is given T / renderer.toneMappingExposure at each render. A venue preset's
// bloomThreshold is in these units too.
export const BLOOM_THRESHOLD = 1.6;
const bloomPass = new UnrealBloomPass( new THREE.Vector2( 1, 1 ), settings.bloom, 0.6, BLOOM_THRESHOLD );
bloomPass.exposedThreshold = BLOOM_THRESHOLD;
{

	const render = bloomPass.render.bind( bloomPass );
	bloomPass.render = ( ...a ) => { bloomPass.threshold = bloomPass.exposedThreshold / Math.max( renderer.toneMappingExposure, 1e-4 ); render( ...a ); };

}
/** A bloom threshold in exposed units as the unexposed buffer's (the path tracer's finish, ptpost.js). */
const bloomUnexposed = t => t / Math.max( renderer.toneMappingExposure, 1e-4 );
const outputPass = withToneMix( new OutputPass() );
composer.addPass( renderPass );
composer.addPass( gtaoPass );
// HDR sanitising before bloom and depth of field: the sun's glare in the glossy screen reaches
// ~7000 in the half-float buffer; summed in the bloom's blur that overflowed (Inf, then NaN) and
// the bloom's mips spread it into large black rectangles (offline render, 琴伤 ~72 s). Non-finite
// values to 0, the rest capped at 4096: the glare keeps its halo (256 visibly shrank it), and the
// bloom's sum of five mips stays under half float's 65504
// (and the venue preset's saturation, in linear light before the tone mapping: ACES warms and
// saturates the Berlin hall's gilt and ivory beyond its renders)
const hdrClamp = makeHDRClamp( 4096 );		// (ptpost.js: the path tracer's image gets the same)
composer.addPass( hdrClamp );
// handheld: the frame's light metered (its exposure lags it: updateExposureLag)
const meterPass = new ( class extends Pass {

	constructor() {

		super();
		this.needsSwap = false;
		this.enabled = false;
		this.target = new THREE.WebGLRenderTarget( 1, 1, { type: THREE.FloatType, depthBuffer: false } );
		this.buf = new Float32Array( 4 );
		// the metered light (centre-weighted, a 16 x 32 grid) of the linear frame times the author's exposure:
		//   r the log mean with each sample held within 1 stop under and 0.4 over the first mean (a camera's matrix
		//     metering: a bright minority of the frame, a doorway's gap, a window, pulls it down only so far)
		//   g the highlights' cube mean, log (the light of the bright things, weighted by their area)
		//   b the plain log mean
		this.quad = new FullScreenQuad( new THREE.ShaderMaterial( {
			uniforms: { tDiffuse: { value: null }, uScale: { value: 1 } },
			vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
			fragmentShader: `uniform sampler2D tDiffuse; uniform float uScale;
				const float LN2 = 0.693147;
				void main() {
					float s = 0.0, w = 0.0, h = 0.0;
					for ( int j = 0; j < 32; ++ j ) for ( int i = 0; i < 16; ++ i ) {
						vec2 uv = ( vec2( float( i ), float( j ) ) + 0.5 ) / vec2( 16.0, 32.0 ), d = ( uv - 0.5 ) * 2.0;
						float k = exp( - 1.5 * dot( d, d ) );
						float l = dot( texture2D( tDiffuse, uv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * uScale + 1e-4;
						s += k * log( l ); w += k; h += k * l * l * l;
					}
					float m = s / w, c = 0.0;
					for ( int j = 0; j < 32; ++ j ) for ( int i = 0; i < 16; ++ i ) {
						vec2 uv = ( vec2( float( i ), float( j ) ) + 0.5 ) / vec2( 16.0, 32.0 ), d = ( uv - 0.5 ) * 2.0;
						float k = exp( - 1.5 * dot( d, d ) );
						float l = dot( texture2D( tDiffuse, uv ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * uScale + 1e-4;
						c += k * clamp( log( l ), m - LN2, m + 0.4 * LN2 );
					}
					gl_FragColor = vec4( c / w, log( max( h / w, 1e-12 ) ) / 3.0, m, 1.0 );
				}`,
			depthTest: false, depthWrite: false,
		} ) );

	}

	render( renderer, writeBuffer, readBuffer ) {

		this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
		renderer.setRenderTarget( this.target );
		this.quad.render( renderer );

	}

} )();
composer.addPass( meterPass );
composer.addPass( bloomPass );
// depth of field, only for a lens that loses focus for a moment (scripts: `defocus`); off otherwise
const bokehPass = new BokehPass( scene, camera, { focus: 1, aperture: 0.03, maxblur: 0 } );
bokehPass.enabled = false;
composer.addPass( bokehPass );
composer.addPass( outputPass );

// Focus hunting, like a phone camera's autofocus on a quick move: the focus pulled in front of
// the subject, nearly back, out again, then sharp. `amount` scales the blur (1: DOF_MAXBLUR, in
// screen units). Timed on `clock` (the render clock offline)
const DOF_MAXBLUR = 0.02;
const DOF_KEYS = [ [ 0, 0 ], [ 0.16, 1 ], [ 0.36, 0.35 ], [ 0.56, 0.75 ], [ 1, 0 ] ];		// [ u, blur ]
const defocus = { t0: - 1, duration: 1, amount: 1 };
function startDefocus( duration = 0.9, amount = 1 ) {

	Object.assign( defocus, { t0: clock.now() / 1000, duration: Math.max( 0.1, duration ), amount } );

}

// The lens's focus held by a script (`focus:`, script.js): on a distance (or `near`: the depth at the frame's centre
// when first read, held), the depth of field on all along, a phone's main camera pushed a little (focused at 1.2 m,
// the background at 8 m a few pixels soft: BokehShader's blur is linear in the distance from the focus, factor x
// aperture, capped at maxblur, in screen units); then released over `duration` s: the focus going over in dioptres
// (1 / d) to the autofocus's (the handheld's centre depth, else the piano), the blur down to 0. While held and
// releasing, the centre depth's jumps start no refocus (its smoothed value kept at the depth read)
const LOCK_APERTURE = 0.0021, LOCK_MAXBLUR = 0.016;
const lensLock = { mode: null, d: null, near: false, blur: 1, t0: 0, duration: 0, ease: null, fromD: 1, fromBlur: 0 };
const lensNow = { d: 1, blur: 0 };

/** The script's `focus:` (script.js): { distance: 'near' | m, blur } holds, { auto: true, duration, ease } releases. */
function setFocus( f ) {

	const t = clock.now() / 1000, L = lensLock;
	if ( f.auto ) {

		if ( ! L.mode ) return;
		const cur = lockState( t );		// (from where it is: held, or part way through a release)
		Object.assign( L, { mode: 'release', t0: t, duration: f.duration, ease: f.ease, fromD: cur?.d ?? autoFocusDistance(), fromBlur: cur?.blur ?? 0 } );
		if ( ! ( f.duration > 0 ) ) L.mode = null;
		return;

	}
	Object.assign( L, { mode: 'lock', near: f.distance === 'near', d: f.distance === 'near' ? null : f.distance, blur: f.blur } );

}

/** Where the autofocus would be: the handheld's centre depth, else the piano along the view. */
function autoFocusDistance() {

	if ( handheld.enabled && handheld.refocus && depthProbe.d !== null ) return THREE.MathUtils.clamp( depthProbe.d, 0.3, 30 );
	_dof.copy( pianoCentre() ?? controls.target );
	return THREE.MathUtils.clamp( _dof.sub( camera.position ).dot( camera.getWorldDirection( _dofDir ) ), 0.3, 5 );

}

/** The held focus at `t` ({ d, blur }), or null (the autofocus's). */
function lockState( t ) {

	const L = lensLock;
	if ( L.mode === 'lock' ) {

		// (near: the first centre depth read, held; before one, 1 m)
		if ( L.d === null && L.near && depthProbe.d !== null ) L.d = THREE.MathUtils.clamp( depthProbe.d, 0.2, 30 );
		lensNow.d = L.d ?? 1; lensNow.blur = L.blur;
		return lensNow;

	}
	if ( L.mode === 'release' ) {

		const v = THREE.MathUtils.clamp( ( t - L.t0 ) / L.duration, 0, 1 ), u = L.ease ? L.ease( v ) : v;
		if ( v >= 1 ) { L.mode = null; return null; }
		const dio = ( 1 - u ) / L.fromD + u / autoFocusDistance();
		lensNow.d = 1 / dio; lensNow.blur = L.fromBlur * ( 1 - u );
		return lensNow;

	}
	return null;

}

function updateDefocus() {

	const U = bokehPass.uniforms;
	const held = lockState( clock.now() / 1000 );
	if ( held ) {

		bokehPass.enabled = held.blur > 0.002;
		U.focus.value = held.d;
		U.aperture.value = LOCK_APERTURE * held.blur;
		U.maxblur.value = LOCK_MAXBLUR * held.blur;
		U.aspect.value = camera.aspect;
		return;

	}
	U.aperture.value = 0.03;
	let k = 0;
	const u = defocus.t0 < 0 ? 1 : ( clock.now() / 1000 - defocus.t0 ) / defocus.duration;
	if ( u > 0 && u < 1 ) {

		let i = 1;
		while ( DOF_KEYS[ i ][ 0 ] < u ) ++ i;
		const [ u0, a ] = DOF_KEYS[ i - 1 ], [ u1, b ] = DOF_KEYS[ i ];
		k = a + ( b - a ) * THREE.MathUtils.smoothstep( u, u0, u1 );

	}

	k *= defocus.amount;
	bokehPass.enabled = k > 0.002;
	if ( ! bokehPass.enabled ) return;
	// the subject: the piano, along the view (not the orbit target: in handheld mode that sits
	// just in front of the phone)
	// (handheld: the depth at the frame's centre, where a phone focuses)
	_dof.copy( pianoCentre() ?? controls.target );
	const d = handheld.enabled && handheld.refocus && depthProbe.d !== null ? THREE.MathUtils.clamp( depthProbe.d, 0.3, 30 )
		: THREE.MathUtils.clamp( _dof.sub( camera.position ).dot( camera.getWorldDirection( _dofDir ) ), 0.3, 5 );

	U.focus.value = d * ( 1 - 0.6 * Math.min( 1, k ) );
	U.maxblur.value = DOF_MAXBLUR * k;
	U.aspect.value = camera.aspect;

}

const _dof = new THREE.Vector3(), _dofDir = new THREE.Vector3();

// Handheld: the phone's autofocus refocusing when the depth at the frame's centre jumps (a door opening on a
// hall: 0.6 m to 8 m). The centre's depth from a draw of an 8 x 8 window at the middle of the view (2 % of its
// height: the frustum culls nearly everything) in view depth; its jump in dioptres (1 / d: what a lens has to
// refocus by; 8 m to 18 m beyond the piano is next to nothing) from its smoothed value (0.3 s) over REFOCUS_JUMP
// starts a defocus (at most one per REFOCUS_COOL s); the focus is then on that depth
const REFOCUS_JUMP = 0.35, REFOCUS_COOL = 1.5, REFOCUS_TAU = 0.3, REFOCUS_FAR = 50;
const depthProbe = {
	target: new THREE.WebGLRenderTarget( 8, 8, { type: THREE.FloatType } ),
	cam: new THREE.PerspectiveCamera(),
	mat: new THREE.ShaderMaterial( {
		vertexShader: `varying float vZ;
			void main() {
				vec4 p = vec4( position, 1.0 );
				#ifdef USE_INSTANCING
					p = instanceMatrix * p;
				#endif
				vec4 mv = modelViewMatrix * p;
				vZ = - mv.z;
				gl_Position = projectionMatrix * mv;
			}`,
		fragmentShader: 'varying float vZ; void main() { gl_FragColor = vec4( vZ, 0.0, 0.0, 1.0 ); }',
		side: THREE.DoubleSide,
	} ),
	buf: new Float32Array( 8 * 8 * 4 ), hidden: [], cc: new THREE.Color(),
	d: null, slow: null, last: - 1, cool: - 1, log: [], pending: false, skip: false,
};
// (the readbacks: offline at once, the frame's own (reproducible); real time asynchronous, a frame or two late:
// a synchronous one drained the GPU's queue, ~3-4 ms a frame each)
function probeCentreDepth() {

	const P = depthProbe;
	if ( ! ( handheld.enabled && handheld.refocus ) ) { P.d = P.slow = null; return; }
	if ( P.pending || ( ! RENDER && ( P.skip = ! P.skip ) ) ) return;		// (real time: every other frame)
	const cam = P.cam;
	cam.copy( camera );
	const H = 400, W = Math.round( H * camera.aspect );
	cam.setViewOffset( W, H, W / 2 - 4, H / 2 - 4, 8, 8 );
	cam.updateProjectionMatrix();
	// what does not write depth, and what draws the scene again itself (mirrors), left out
	P.hidden.length = 0;
	scene.traverse( o => {

		if ( o === scene || ! o.visible ) return;
		const m = o.material;
		if ( o.isPoints || o.isLine || o.isSprite || ( m && ! Array.isArray( m ) && ( m.transparent || m.depthWrite === false ) ) || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ) { o.visible = false; P.hidden.push( o ); }

	} );
	const rt = renderer.getRenderTarget(), auto = renderer.autoClear, bg = scene.background, ov = scene.overrideMaterial;
	const smAuto = renderer.shadowMap.autoUpdate, smNeeds = renderer.shadowMap.needsUpdate, ca = renderer.getClearAlpha();
	renderer.getClearColor( P.cc );
	try {

		renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
		scene.background = null; scene.overrideMaterial = P.mat;
		renderer.setRenderTarget( P.target );
		renderer.setClearColor( 0x000000, 0 );
		renderer.clear();
		renderer.render( scene, cam );
		const t = clock.now() / 1000;
		if ( RENDER ) { renderer.readRenderTargetPixels( P.target, 0, 0, 8, 8, P.buf ); refocusFrom( P.buf, t ); }
		else {

			P.pending = true;
			renderer.readRenderTargetPixelsAsync( P.target, 0, 0, 8, 8, P.buf ).then( () => { P.pending = false; if ( handheld.enabled && handheld.refocus ) refocusFrom( P.buf, t ); }, () => { P.pending = false; } );

		}

	} finally {

		for ( const o of P.hidden ) o.visible = true;
		P.hidden.length = 0;
		scene.background = bg; scene.overrideMaterial = ov;
		renderer.shadowMap.autoUpdate = smAuto; renderer.shadowMap.needsUpdate = smNeeds;
		renderer.setClearColor( P.cc, ca );
		renderer.autoClear = auto;
		renderer.setRenderTarget( rt );

	}

}

/** The centre's depth read (8 x 8 view depths, 0: nothing there) at time `t`: a jump starts a defocus. */
function refocusFrom( buf, t ) {

	const P = depthProbe, v = [];
	for ( let i = 0; i < 64; ++ i ) { const z = buf[ 4 * i ]; v.push( z > 0 && Number.isFinite( z ) ? z : REFOCUS_FAR ); }
	v.sort( ( a, b ) => a - b );
	const d = 0.5 * ( v[ 31 ] + v[ 32 ] ), dio = 1 / d;
	// (a first frame, a gap, a seek back; the focus held by the script: no refocus, the smoothed value kept at the
	// depth read, so none on the release's end either)
	if ( P.slow === null || t - P.last > 1 || t < P.last || lensLock.mode ) P.slow = dio;
	else {

		const mag = Math.abs( dio - P.slow );
		if ( mag > REFOCUS_JUMP && t >= P.cool ) {

			const m = Math.min( 1, mag / 1.5 );
			startDefocus( 0.6 + 0.3 * m, Math.min( 1, 0.5 + 0.5 * m ) );
			P.cool = t + REFOCUS_COOL;
			P.log.push( { t, from: 1 / P.slow, to: d } );
			if ( P.log.length > 50 ) P.log.shift();

		}
		P.slow += ( dio - P.slow ) * ( 1 - Math.exp( - ( t - P.last ) / REFOCUS_TAU ) );

	}
	P.last = t;
	P.d = d;

}

// Exposure. A preset's own (venue.light.exposure: the Berlin hall's Spotlight 1.25, House 0.56) is an adaptation set
// by hand per lighting, blind to what the camera sees. With auto exposure (offline renders by default, rendermode `ae`;
// the page: Render/Auto exposure, off by default) the frame's own light decides instead:
//   exposure = settings.exposure x AE_K / L
// L the frame's metered light: linear, before any exposure, the centre-weighted geometric mean of its luminance
// (offline: the frame's own sum, offline.js meter(), the path tracer's image too; the page: meterPass, a frame late).
// AE_K: the Berlin hall at House lights up comes out as its preset had it (berlinhall-intro's frames by the piano,
// lights up: L ~ AE_CAL_L at exposure 0.56). `aeStrength` below 1 mixes it with the preset's, in log; `aeLimit` keeps
// it within that many EV of AE_REF (House's). Without the handheld camera each frame is exposed for its own light;
// the handheld camera's follows the mean light of the past `aeWindow` s (0.8; time weighted, the frame's own
// included): over / under for a moment when the light jumps (the door opening), settled within the window.
// Without auto exposure the handheld camera keeps a lag on the preset's exposure (EXPOSURE_LAG, as before): 1 while
// the light holds, over / under for a moment when it jumps.
const AE_REF = 0.56, AE_CAL_L = 0.0491, AE_K = AE_REF * AE_CAL_L;
settings.autoExposure = RENDER ? RENDER_OPTS.ae : params.get( 'ae' ) === '1';
const AE = { strength: RENDER ? RENDER_OPTS.aeStrength : 1, limit: RENDER ? RENDER_OPTS.aeLimit : 2.5, window: RENDER ? RENDER_OPTS.aeWindow : 0.8,
	highlights: RENDER ? ( RENDER_OPTS.aeHighlights ?? 3.9 ) : Number( params.get( 'aehigh' ) ?? 3.9 ),		// (stops: the highlights over middle grey at most)
	maxEv: RENDER ? ( RENDER_OPTS.aeMaxEv ?? Infinity ) : ( params.has( 'aemax' ) ? Number( params.get( 'aemax' ) ) : Infinity ),		// (EV over the House-lights' metered light: past it, no more darkening)
	last: null };
const EXPOSURE_LAG = 0.6, EXPOSURE_LAG_K = 0.75;
const ae = { factor: 1, hist: [], buf: new Float32Array( 4 ), v: null, pending: false };
// ?fixexp=<v>: the lights' exposure fixed at v whatever the preset (theirs is an adaptation of its own: Spotlight
// 1.25, House 0.56), the scene at its own brightness; for comparisons (with the handheld exposure lag off)
const FIXED_EXPOSURE = params.has( 'fixexp' ) ? Number( params.get( 'fixexp' ) ) : null;
const lightExposure = () => FIXED_EXPOSURE ?? venue.light.exposure;
const baseExposure = () => settings.exposure * lightExposure();
/** A log value `v` at time `t` into the history `H`; its time-weighted mean over the past `win` s (the newest included). */
function windowMean( H, v, t, win ) {

	if ( ! ( win > 0 ) ) { H.length = 0; return v; }
	if ( H.length && ( t - H[ H.length - 1 ].t > 1 || t < H[ H.length - 1 ].t ) ) H.length = 0;		// (a gap, a seek back)
	if ( H.length && t === H[ H.length - 1 ].t ) H[ H.length - 1 ].v = v; else H.push( { t, v } );		// (a frame metered again: the path tracer's image after the raster's)
	while ( H.length > 2 && H[ 1 ].t <= t - win ) H.shift();
	let sum = 0, w = 0;
	for ( let i = 1; i < H.length; ++ i ) {

		const a = Math.max( H[ i - 1 ].t, t - win ), dt = H[ i ].t - a;
		if ( dt > 0 ) { sum += 0.5 * ( H[ i ].v + H[ i - 1 ].v ) * dt; w += dt; }

	}
	return w > 0 ? sum / w : v;

}

function updateExposureLag() {

	if ( RENDER && settings.autoExposure ) return;		// (offline: each frame exposed from its own sum, aeOffline)
	if ( ! meterPass.enabled ) {

		if ( ae.factor !== 1 || ae.hist.length ) { ae.factor = 1; ae.hist.length = 0; ae.v = null; renderer.toneMappingExposure = baseExposure(); }
		return;

	}
	const t = clock.now() / 1000, from = ( v, hi, plain ) => settings.autoExposure ? autoExposureFrom( v, t, hi, plain ) : exposureLagFrom( v, t );
	const m = meterPass.buf;
	if ( RENDER ) { renderer.readRenderTargetPixels( meterPass.target, 0, 0, 1, 1, m ); from( m[ 0 ], m[ 1 ], m[ 2 ] ); }
	else if ( ! ae.pending ) {

		ae.pending = true;
		renderer.readRenderTargetPixelsAsync( meterPass.target, 0, 0, 1, 1, m ).then( () => { ae.pending = false; if ( meterPass.enabled ) from( m[ 0 ], m[ 1 ], m[ 2 ] ); }, () => { ae.pending = false; } );

	}

}

/** The frame's metered light `v` (log, times the preset's exposure) at time `t`: the exposure's lag factor (no auto exposure). */
function exposureLagFrom( v, t ) {

	if ( ! Number.isFinite( v ) ) return;
	const mean = windowMean( ae.hist, v, t, EXPOSURE_LAG );
	ae.v = v;
	ae.factor = THREE.MathUtils.clamp( Math.exp( EXPOSURE_LAG_K * ( v - mean ) ), 0.35, 2.8 );
	renderer.toneMappingExposure = baseExposure() * ae.factor;

}

/**
 * Auto exposure: the frame's metered light `v` (the clipped log mean, before any exposure) at time `t`, its
 * highlights' log cube mean `hi`: the exposure set. The exposure follows the clipped mean (a bright minority of
 * the frame held back), but no brighter than leaves the highlights `AE.highlights` stops over middle grey (the lit
 * spots' area; a frame all of bright light would else pull the whole room under).
 */
function autoExposureFrom( v, t, hi = - Infinity, plain = v ) {

	if ( ! Number.isFinite( v ) ) return null;
	const mean0 = windowMean( ae.hist, v, t, handheld.enabled ? AE.window : 0 );
	const mean = Number.isFinite( hi ) && hi + Math.log( 1e-12 ) < mean0 ? mean0 : Math.max( mean0, hi - AE.highlights * Math.LN2 );
	// (the ceiling on the metered light: a bright hall's walls, a window, a sunlit floor do not darken the frame further)
	const capped = Number.isFinite( AE.maxEv ) ? Math.min( mean, Math.log( AE_CAL_L ) + AE.maxEv * Math.LN2 ) : mean;
	const lim = Math.LN2 * AE.limit, lnRef = Math.log( AE_REF );
	const lnAuto = THREE.MathUtils.clamp( Math.log( AE_K ) - capped, lnRef - lim, lnRef + lim );
	const s = AE.strength, lnE = ( 1 - s ) * Math.log( lightExposure() ) + s * lnAuto;
	ae.v = v;
	ae.factor = Math.exp( lnE ) / lightExposure();
	renderer.toneMappingExposure = baseExposure() * ae.factor;
	return AE.last = { t, L: Math.exp( v ), Lmean: Math.exp( mean ), Lplain: Math.exp( plain ), exposure: Math.exp( lnE ), ev: ( lnE - lnRef ) / Math.LN2 };

}

/** Offline: the frame's sum metered (offline.js meter(): per cell, centre-weighted here) and exposed. */
function aeMeterCells( cells, W, H ) {

	let sum = 0, w = 0;
	for ( let j = 0; j < H; ++ j ) for ( let i = 0; i < W; ++ i ) {

		const v = cells[ j * W + i ];
		if ( ! Number.isFinite( v ) ) continue;
		const dx = ( ( i + 0.5 ) / W - 0.5 ) * 2, dy = ( ( j + 0.5 ) / H - 0.5 ) * 2, k = Math.exp( - 1.5 * ( dx * dx + dy * dy ) );
		sum += k * v; w += k;

	}
	return w > 0 ? sum / w : NaN;

}

function applyAO() {

	gtaoPass.enabled = settings.ao && settings.gi;
	gtaoPass.updateGtaoMaterial( { radius: settings.aoRadius, distanceExponent: 1.5, thickness: 1.0, scale: 1.0, samples: HQ_OFFLINE ? 32 : 16 } );
	gtaoPass.updatePdMaterial( { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: HQ_OFFLINE ? 32 : 16 } );
	gtaoPass.blendIntensity = 1.0;

}

pathTracer.rasterCallback = () => composer.render();
// the path-traced snapshot (the GUI's button): the view at the click, path traced in a corner window while
// the page goes on in real time; the venues in their path-tracing state only while its scene is built
let ptScreen = null, ptKeyGlows = [];
// the key glows' gradient (pianoroll.js keyGradient: its alpha in G) as a linear emissive map
let _ptGlowGradient = null;
function ptGlowGradient() {

	if ( _ptGlowGradient ) return _ptGlowGradient;
	const src = roll.keyGradient.image, n = src.height, d = new Uint8Array( 4 * n );
	for ( let i = 0; i < n; ++ i ) { const a = src.data[ 4 * i + 1 ]; d.set( [ a, a, a, 255 ], 4 * i ); }
	_ptGlowGradient = Object.assign( new THREE.DataTexture( d, 1, n ), { colorSpace: THREE.NoColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true } );
	return _ptGlowGradient;

}
const ptSnapshot = new PTSnapshot( renderer, pathTracer, scene, camera, {
	enterPT: () => {

		// the screen's image as an emitting plate (ptscreen.js: the roll's additive shaders are not the path
		// tracer's), drawn before the roll is hidden; the keys' additive glows hidden too (to the path tracer:
		// tinted films)
		// (the layers' size fitted first, as buildScene will: the capture is made at the layers' own size. Fitted only
		// after it, a fresh page's first capture was at the default 2048 for the hall's 1024: halved when copied into its
		// layer, the 1-texel guides at half a byte, rounded away: every worker's first frame of a job had no lines)
		fitTextureSize( pathTracer.pt, scene );
		ptScreen = captureScreen( renderer, roll, piano?.materials?.panel, { size: pathTracer.pt.textureSize.x, camera } );		// (the camera: the guides' width, ptscreen.js)
		setLightingMode( 'pathtrace' );
		roll.group.visible = false;
		if ( ptScreen ) scene.add( ptScreen );
		// the keys' glows: each additive quad (to the path tracer a tinted film) stood in for by a clear twin
		// (transmission 1, ior 1: light passes as through air) emitting its colour × level along its gradient
		ptKeyGlows = [ ...roll.keyGlows.values() ].filter( g => g.visible && g.material.opacity > 0.002 );
		for ( const g of ptKeyGlows ) {

			g.visible = false;
			const twin = new THREE.Mesh( g.geometry, new THREE.MeshPhysicalMaterial( {
				color: 0xffffff, roughness: 0, metalness: 0, transmission: 1, ior: 1, thickness: 0,
				emissive: g.material.color, emissiveIntensity: g.material.opacity, emissiveMap: ptGlowGradient(),
			} ) );
			twin.castShadow = false;
			twin.userData.ptGlowTwin = true;
			g.parent.add( twin );
			twin.position.copy( g.position ); twin.quaternion.copy( g.quaternion ); twin.scale.copy( g.scale );
			g.userData.ptTwin = twin;

		}

	},
	leavePT: () => {

		setLightingMode( 'raster' );
		scene.environment = probeEnv;		// (the roll shows again at its next update)
		ptScreen?.dispose(); ptScreen = null;		// (the path tracer keeps its own copy)
		for ( const g of ptKeyGlows ) { g.visible = true; const t = g.userData.ptTwin; if ( t ) { t.removeFromParent(); t.material.dispose(); delete g.userData.ptTwin; } }
		ptKeyGlows = [];

	},
	isLive: () => settings.mode === 'pathtrace',
	samples: () => settings.ptSamples,
	bounces: () => settings.ptBounces,
	changed: () => { ptDirty = true; },
	post: () => ptPostParams(),
	lens: cam => ptLensParams( cam ),
	denoise: () => settings.ptDenoise,
} );

/** The raster composer's finish for the path tracer's image (ptpost.js): the venue's saturation and bloom (as applyBloom's), the dither. */
function ptPostParams() {

	// (bloom as applyBloom's: with GI on, or where the venue's preset asks for it; the GI-off raster has none)
	const own = ! bloomChosen && venue?.light.bloom !== undefined, on = settings.gi || own;
	return { saturation: venue?.light.saturation ?? 1, bloom: on ? ( own ? venue.light.bloom : settings.bloom ) : 0, bloomThreshold: bloomUnexposed( venue?.light.bloomThreshold ?? BLOOM_THRESHOLD ), dither: true };

}

/** The path tracer's lens: { fStop, focus } (fStop 0: a pinhole). Auto focus: the piano's centre along the view. */
function ptLensParams( cam ) {

	if ( ! settings.ptDof ) return { fStop: 0 };
	let focus = settings.ptFocus;
	const c = settings.ptAutoFocus ? pianoCentre() : null;
	if ( c ) focus = THREE.MathUtils.clamp( c.clone().sub( cam.position ).dot( cam.getWorldDirection( new THREE.Vector3() ) ), 0.3, 20 );
	return { fStop: settings.ptFStop, focus };

}

// the live path tracing's image to the canvas, finished as a snapshot's (the library draws it with its own
// tone mapping only: no saturation, bloom or dither)
const livePost = new PTPost();
pathTracer.pt.renderToCanvasCallback = ( target, r, quad ) => {

	if ( quad.material.opacity < 1 ) { const a = r.autoClear; r.autoClear = false; quad.render( r ); r.autoClear = a; return; }		// (fading in over the low-res image)
	livePost.render( r, target.texture, null, ptPostParams() );

};

// ---------------------------------------------------------------------------
// piano

let piano = null;

function disposeGroup( group ) {

	group.traverse( o => o.geometry?.dispose() );

}

function setStyle( id ) {

	const style = STYLES.find( s => s.id === id ) ?? STYLES[ 0 ];
	settings.style = style.id;

	if ( piano ) {

		scene.remove( piano.group );
		piano.keyboard.dispose();
		disposeGroup( piano.group );

	}

	const M = makeMaterials( baker, style.id );
	piano = style.type === 'grand' ? buildGrand( M, { lidAngle: settings.lidAngle } ) : buildUpright( M, { renderer } );
	piano.style = style;
	piano.pedalMeshes = [];
	piano.group.traverse( o => o.userData.pedal && piano.pedalMeshes.push( o ) );
	for ( const [ name, holds ] of Object.entries( pedalHolds ) ) if ( holds.size ) piano.action?.setPedal( name, true );
	// its venue, and its place in it
	switchVenue( venues[ venueOf( style ) ] ?? hall );
	venue.place( piano );
	piano.materials = M;
	applyGlass( M.glass, settings.gi || settings.mode === 'pathtrace' );
	scene.add( piano.group );
	keyShadow.attach( piano, [ M.keyWhite, M.keyBlack ], settings.gi && ! keyShadow.broken );
	roll.attach( piano );
	scene.updateMatrixWorld( true );

	// (the piano's own camera, in its frame: placed, and turned if its venue turns it)
	camera.position.copy( piano.group.localToWorld( piano.camera.position.clone() ) );
	controls.target.copy( piano.group.localToWorld( piano.camera.target.clone() ) );
	controls.update();

	probe.position.copy( venue.probePoint( piano ) );
	refreshLighting();

}

// ---------------------------------------------------------------------------
// lighting / GI

let ptDirty = true;
let shadowsDirty = true;

/**
 * Global illumination off (default): device pixel ratio 1, no GTAO and bloom, plain PCF sun
 * shadows from a 2048 map without the keyboard's own shadow map, single-bounce probe, alpha
 * glass instead of transmission. On: full quality (pixel ratio up to 2, GTAO, bloom, PCSS
 * contact-hardening shadows, keyboard shadow map, 2-bounce probe GI, transmissive glass).
 */
function applyQuality( relight = true ) {

	const hq = settings.gi;
	// offline render: the render scale, whatever the quality and the display
	renderer.setPixelRatio( RENDER ? RENDER_OPTS.pixelRatio : Math.min( window.devicePixelRatio, hq ? 2 : 1 ) );
	composer.setPixelRatio( renderer.getPixelRatio() );
	resize();
	applyAO();
	applyBloom();
	// full resolution: the strings and pins behind the glass must stay sharp
	renderer.transmissionResolutionScale = 1.0;
	room.setQuality( hq );
	hall.setQuality( hq );
	luminara.setQuality( hq );
	azurea.setQuality( hq );
	keyShadow.setEnabled( hq && ! keyShadow.broken );
	if ( piano ) applyGlass( piano.materials.glass, hq || venue.mode === 'pathtrace' );
	shadowsDirty = true;
	if ( relight ) refreshLighting();

}
let probeEnv = null;

// raster: prefiltered room probe; path tracer: the venue's environment (the room: the sky, light
// enters through the window; the hall: none)
function setLightingMode( mode ) {

	room.setMode( mode );
	hall.setMode( mode );
	luminara.setMode( mode );
	azurea.setMode( mode );
	if ( piano ) applyGlass( piano.materials.glass, mode === 'pathtrace' || settings.gi );
	shadowsDirty = true;
	scene.environment = mode === 'pathtrace' ? venue.environment : probeEnv;
	scene.environmentIntensity = mode === 'pathtrace' ? 1 : probe.intensity;

}

// mirror-like piano surfaces (screen, lacquer, glass) reflect the probe without sun and sky
// (see gi.js); the window itself then appears once, as the window light's sharp reflection
function applySpecularEnv() {

	if ( ! piano?.materials || ! probe.specular ) return;
	for ( const mat of Object.values( piano.materials ) ) {

		if ( ! mat?.isMeshStandardMaterial || mat.roughnessMap || mat.roughness > 0.2 ) continue;
		if ( ! mat.envMap ) mat.needsUpdate = true;
		mat.envMap = probe.specular;

	}

}

let toneChosen = params.has( 'tone' );		// tone mapping set by hand (?tone= or the GUI)
let bloomChosen = false;		// bloom strength set by hand (the GUI)
/** Bloom: in full quality at the GUI's strength, or wherever the venue's preset asks for it (the
 * Berlin hall's lit chandeliers: also in real time), at its strength and threshold. */
function applyBloom() {

	const own = ! bloomChosen && venue?.light.bloom !== undefined;
	bloomPass.strength = own ? venue.light.bloom : settings.bloom;
	bloomPass.exposedThreshold = venue?.light.bloomThreshold ?? BLOOM_THRESHOLD;		// (exposed units: its render divides by the exposure)
	bloomPass.enabled = ( settings.gi || own ) && bloomPass.strength > 0;

}
function refreshLighting() {

	venue.updateLights();
	renderer.toneMappingExposure = baseExposure() * ae.factor;
	renderer.toneMapping = TONE[ toneChosen ? settings.toneMapping : venue.light.tone ?? settings.toneMapping ];		// (a venue's preset may ask for one)
	// a preset's fade between two tone mappings (script.js): the two curves mixed (tonemix.js)
	const tf = venue.light.toneFade;
	if ( ! toneChosen && tf && tf.t >= 0 && tf.t < 1 ) {		// (from u 0: else its first step drew the new curve alone)

		const a = tf.from ?? settings.toneMapping, b = venue.light.tone ?? settings.toneMapping;
		if ( a !== b && TONE_ID[ a ] && TONE_ID[ b ] ) { toneMix.value.set( TONE_ID[ a ], TONE_ID[ b ], tf.t ); renderer.toneMapping = THREE.CustomToneMapping; }

	}
	hdrClamp.uniforms.uSaturation.value = venue.light.saturation ?? 1;
	applyBloom();
	probe.bounces = settings.gi ? settings.giBounces : 1;
	renderer.shadowMap.needsUpdate = true;
	shadowsDirty = true;
	venue.capturing = true;		// (Luminara: its floor's reflection is the main view's, not the probe's)
	const sm = screenMirror.uniforms.uMirrorOn.value; screenMirror.uniforms.uMirrorOn.value = 0;		// (the screen's likewise)
	probeEnv = probe.update( piano ? [ piano.group ] : [], { lights: venue.specularOff, objects: venue.probeHidden } );
	venue.setProbeCentre?.( probe.position );		// (src/parallax.js: the venue's reflections round where it was taken)
	screenMirror.uniforms.uMirrorOn.value = sm;
	venue.capturing = false;
	// the venue's ambient level (the hall's Spotlight: the dark round the light stays dark)
	probe.intensity = venue.light.env ?? 1;
	if ( settings.mode !== 'pathtrace' ) scene.environmentIntensity = probe.intensity;
	applySpecularEnv();
	if ( settings.mode === 'pathtrace' ) setLightingMode( 'pathtrace' );
	ptDirty = true;

}

function setMode( mode ) {

	settings.mode = mode;
	setLightingMode( mode === 'pathtrace' ? 'pathtrace' : 'raster' );
	if ( mode !== 'pathtrace' ) refreshLighting();
	ptDirty = true;

}

// ---------------------------------------------------------------------------
// input: mouse on keys, computer keyboard, Web MIDI

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerPitch = null;
const keysDown = new Set();

// `sound: false` animates only (MIDI file playback schedules its own sound)
// `live`: played by the user (mouse, computer keys, MIDI keyboard), not the MIDI file
function noteOn( pitch, velocity = 0.8, { sound = true, live = true } = {} ) {

	if ( live ) roll.liveOn( pitch, velocity );

	if ( pitch < PITCH_MIN || pitch > PITCH_MAX ) {

		if ( sound ) synth.noteOn( pitch, velocity );
		return;

	}

	piano.keyboard.press( pitch, velocity );
	piano.action?.press( pitch, velocity );
	if ( sound ) synth.noteOn( pitch, velocity );

}

function noteOff( pitch, { sound = true, live = true } = {} ) {

	if ( live ) roll.liveOff( pitch );

	if ( pitch >= PITCH_MIN && pitch <= PITCH_MAX ) {

		piano.keyboard.release( pitch );
		piano.action?.release( pitch );

	}

	if ( sound ) synth.noteOff( pitch );

}

// pedals: soft (left), sostenuto (middle), sustain (right). Several sources (keyboard,
// pointer, MIDI) may hold one; it is down while any of them is.
const pedalHolds = { soft: new Set(), sostenuto: new Set(), sustain: new Set() };
let pointerPedal = null;

function pedal( name, source, on ) {

	const holds = pedalHolds[ name ];
	const was = holds.size > 0;
	if ( on ) holds.add( source ); else holds.delete( source );
	const now = holds.size > 0;
	if ( was !== now ) applyPedal( name, now );

}

function applyPedal( name, on ) {

	piano.action?.setPedal( name, on );
	if ( name === 'sustain' ) synth.sustain = on;
	if ( name === 'soft' ) synth.soft = on;
	if ( name === 'sostenuto' ) {

		synth.latched.clear();
		if ( on ) for ( const [ p, k ] of piano.keyboard.keys ) if ( k.target > 0 ) synth.latched.add( p );

	}

	// releasing a pedal damps every note whose key is up and that nothing else holds
	if ( ! on && name !== 'soft' ) {

		for ( const p of [ ...synth.voices.keys() ] ) if ( ! piano.keyboard.keys.get( p )?.target ) synth.noteOff( p );

	}

}

function pick( event ) {

	const rect = renderer.domElement.getBoundingClientRect();
	pointer.set( ( event.clientX - rect.left ) / rect.width * 2 - 1, - ( event.clientY - rect.top ) / rect.height * 2 + 1 );
	raycaster.setFromCamera( pointer, camera );
	const hit = raycaster.intersectObjects( [ ...piano.keyboard.pickables, ...piano.pedalMeshes ], false )[ 0 ];
	return hit ? hit.object.userData : null;

}

renderer.domElement.addEventListener( 'pointerdown', event => {

	const hit = pick( event );
	if ( ! hit ) return;
	controls.enabled = false;
	if ( hit.pedal ) {

		pointerPedal = hit.pedal;
		pedal( hit.pedal, 'pointer', true );
		return;

	}

	pointerPitch = hit.pitch;
	noteOn( hit.pitch, 0.8 );

}, { capture: true } );

renderer.domElement.addEventListener( 'pointermove', event => {

	if ( pointerPitch === null ) return;
	const pitch = pick( event )?.pitch ?? null;
	if ( pitch !== null && pitch !== pointerPitch ) {

		noteOff( pointerPitch );
		pointerPitch = pitch;
		noteOn( pitch, 0.7 );

	}

} );

window.addEventListener( 'pointerup', () => {

	if ( pointerPitch !== null ) noteOff( pointerPitch );
	if ( pointerPedal !== null ) pedal( pointerPedal, 'pointer', false );
	pointerPitch = null;
	pointerPedal = null;
	controls.enabled = true;

} );

// two rows mapped like a tracker keyboard, starting at C4
const KEYMAP = 'awsedftgyhujkolp;\'';
let octaveShift = 0;

window.addEventListener( 'keydown', event => {

	if ( event.repeat || event.target.closest?.( '.lil-gui' ) ) return;
	const k = event.key.toLowerCase();
	// F8: the loaded script again from its start (its first events set the scene back: lights, doors, screen, camera)
	if ( event.key === 'F8' ) { event.preventDefault(); if ( ! RENDER && scriptPlayer.script ) synth.resume().then( () => { scriptPlayer.stop(); scriptPlayer.play(); } ); return; }
	if ( event.key === '`' ) { setScreenPower( ! roll.power ); return; }
	if ( k === 'z' ) { octaveShift = Math.max( - 3, octaveShift - 1 ); return; }
	if ( k === 'x' ) { octaveShift = Math.min( 3, octaveShift + 1 ); return; }
	if ( k === ' ' ) { pedal( 'sustain', 'key', true ); event.preventDefault(); return; }
	if ( k === 'q' ) { pedal( 'soft', 'key', true ); return; }
	if ( k === 'r' ) { pedal( 'sostenuto', 'key', true ); return; }
	const i = KEYMAP.indexOf( k );
	if ( i < 0 ) return;
	const pitch = 60 + i + 12 * octaveShift;
	keysDown.add( k + ':' + pitch );
	noteOn( pitch, 0.8 );

} );

window.addEventListener( 'keyup', event => {

	const k = event.key.toLowerCase();
	const pedalKeys = { ' ': 'sustain', q: 'soft', r: 'sostenuto' };
	if ( pedalKeys[ k ] ) {

		pedal( pedalKeys[ k ], 'key', false );
		return;

	}

	for ( const entry of [ ...keysDown ] ) {

		const [ key, pitch ] = entry.split( ':' );
		if ( key === k ) {

			noteOff( Number( pitch ) );
			keysDown.delete( entry );

		}

	}

} );

navigator.requestMIDIAccess?.().then( access => {

	const bind = input => input.onmidimessage = ( { data: [ status, a, b ] } ) => {

		const cmd = status & 0xf0;
		if ( cmd === 0x90 && b > 0 ) noteOn( a, b / 127 );
		else if ( cmd === 0x80 || ( cmd === 0x90 && b === 0 ) ) noteOff( a );
		else if ( cmd === 0xb0 && a === 64 ) pedal( 'sustain', 'midi', b >= 64 );
		else if ( cmd === 0xb0 && a === 66 ) pedal( 'sostenuto', 'midi', b >= 64 );
		else if ( cmd === 0xb0 && a === 67 ) pedal( 'soft', 'midi', b >= 64 );

	};
	access.inputs.forEach( bind );
	access.onstatechange = e => e.port.type === 'input' && e.port.state === 'connected' && bind( e.port );

} ).catch( () => {} );

// ---------------------------------------------------------------------------
// GUI

// screen power: the piano roll (file notes falling, played notes rising in red) only shows
// while the screen is on. Toggled by the power icon (bottom left) or the ` key.
const powerButton = document.getElementById( 'power' );
// power-on chime (public/midi/open.mid) with the boot animation, which plays in the chime's length
// less BOOT_SHORTER (the roll fades in under the chime's tail): sound only, its own player, so no
// keys move and no roll shows
const BOOT_SHORTER = 1.7;		// s: 5.0 s chime -> 3.3 s artwork
const bootSound = new MidiFilePlayer( synth, {
	noteOn: ( pitch, velocity, { sound } ) => sound && synth.noteOn( pitch, velocity ),
	noteOff: ( pitch, { sound } ) => sound && synth.noteOff( pitch ),
	pedal: () => {},
} );
fetch( new URL( 'midi/open.mid', new URL( import.meta.env.BASE_URL, location.href ) ) )
	.then( r => r.ok ? r.arrayBuffer() : Promise.reject( new Error( r.status ) ) )
	.then( buffer => roll.bootLength = Math.max( 1, bootSound.load( buffer, 'open.mid' ).duration / 1000 - BOOT_SHORTER ) )
	.catch( err => console.warn( 'power-on sound unavailable:', err ) );

/** `instant`: on at once, without the boot animation and chime (a script started mid-way). */
function setScreenPower( on, { instant = false } = {} ) {

	if ( instant ) {

		bootSound.stop();
		roll.setPower( on );
		roll.bootT = - 1;
		roll.bootMesh.visible = false;
		roll.powerLevel = on ? 1 : 0;
		powerButton?.setAttribute( 'aria-pressed', String( on ) );
		return;

	}

	if ( on && ! roll.power ) {

		bootSound.stop();
		if ( RENDER ) bootSound.play(); else synth.resume().then( () => bootSound.play() );

	} else if ( ! on && roll.power ) bootSound.stop();
	roll.setPower( on );
	powerButton?.setAttribute( 'aria-pressed', String( on ) );

}

powerButton?.addEventListener( 'click', () => {

	setScreenPower( ! roll.power );
	powerButton.blur();		// keep Space etc. for the piano

} );

const gui = new GUI( { title: 'Pianist' } );

// Watermark: bottom right, its right and bottom edges `right` / `bottom` px in from the view's
// (and left of the Pianist panel while that reaches down to it). On the page an <img> over the
// canvas; offline renders draw it into each frame (startRender: frame()), where the render can
// set its own (render-video.mjs --watermark "opacity=0.12,x=0.75,bottom=64" | off)
const WATERMARK = { src: 'klstudio.png', opacity: 0.06, right: 60, bottom: 60, height: 96 };
function parseWatermark( spec ) {

	const out = {};
	for ( const kv of ( spec ?? '' ).split( ',' ) ) {

		const [ k, v ] = kv.split( '=' ).map( x => x?.trim() );
		if ( k && v !== undefined && [ 'opacity', 'right', 'bottom', 'height', 'x' ].includes( k ) && Number.isFinite( Number( v ) ) ) out[ k ] = Number( v );

	}

	return out;

}

if ( ! RENDER ) {

	const img = Object.assign( document.createElement( 'img' ), { src: new URL( WATERMARK.src, new URL( import.meta.env.BASE_URL, location.href ) ).href, alt: '', draggable: false } );
	img.setAttribute( 'aria-hidden', 'true' );
	Object.assign( img.style, { position: 'fixed', bottom: `${ WATERMARK.bottom }px`, height: `${ WATERMARK.height }px`, width: 'auto', opacity: String( WATERMARK.opacity ), pointerEvents: 'none', userSelect: 'none', zIndex: '5' } );
	document.body.appendChild( img );
	// keep clear of the panel (top right) when it is tall enough to reach the mark
	const place = () => {

		const r = gui.domElement.getBoundingClientRect();
		const top = innerHeight - WATERMARK.bottom - WATERMARK.height;
		const blocked = r.width > 0 && r.bottom > top - 8;
		img.style.right = `${ WATERMARK.right + ( blocked ? innerWidth - r.left : 0 ) }px`;

	};
	place();
	new ResizeObserver( place ).observe( gui.domElement );
	addEventListener( 'resize', place );

}
gui.add( settings, 'style', Object.fromEntries( STYLES.map( s => [ s.name, s.id ] ) ) ).name( 'Piano' ).onChange( setStyle );
gui.add( settings, 'gi' ).name( 'Global illumination' ).onChange( () => applyQuality() );
const fHand = gui.addFolder( 'Handheld camera' );
// Ctrl held while switching it off: the person stays in the scene, to be inspected
let ctrlHeld = false;
for ( const type of [ 'keydown', 'keyup', 'pointerdown' ] ) addEventListener( type, e => ctrlHeld = e.ctrlKey, true );
addEventListener( 'blur', () => ctrlHeld = false );
fHand.add( { on: false }, 'on' ).name( 'Handheld' ).onChange( v => handheld.setEnabled( v, { keepPerson: ctrlHeld } ) );
fHand.add( handheld, 'intensity', 0, 3, 0.05 ).name( 'Shake' );
fHand.add( handheld, 'walk', 0, 2, 0.05 ).name( 'Walking motion' );
fHand.add( handheld, 'drift', 0, 2, 0.05 ).name( 'Operator drift' );
fHand.add( handheld, 'bursts' ).name( 'Operator bursts' );
fHand.add( handheld, 'floor' ).name( 'Follow floor' ).onChange( () => handheld.resetFloor() );
fHand.add( handheld, 'focusHunt', 0, 2, 0.05 ).name( 'Focus hunting' );
fHand.add( handheld, 'refocus' ).name( 'Depth refocus' );
fHand.add( handheld, 'aeLag' ).name( 'Exposure lag' );
fHand.add( handheld, 'showPerson' ).name( 'Person (reflections)' ).onChange( v => handheld.setShowPerson( v ) );
// path tracing: a snapshot of the view (a window in the corner), and the scene's state as JSON (the input
// of an offline path-traced render: tools/render-pt.mjs). (The renderer stays real time; ?mode=pathtrace
// path traces the page itself)
const fPT = gui.addFolder( 'Path tracing' );
fPT.add( { snapshot: () => ptSnapshot.start() }, 'snapshot' ).name( 'Snapshot' );
fPT.add( { save: () => downloadState() }, 'save' ).name( 'Download scene state' );

// lighting: the venue's own presets and controls (rebuilt when the venue changes)
const fLight = gui.addFolder( 'Lighting' );
const relight = () => refreshLighting();
function buildLightFolder() {

	for ( const c of [ ...fLight.controllers ] ) c.destroy();
	fLight.add( venue, 'preset', Object.keys( venue.presets ) ).name( 'Preset' ).onChange( name => {

		Object.assign( venue.light, { tone: undefined, toneFade: undefined, saturation: undefined, bloom: undefined, bloomThreshold: undefined }, venue.presets[ name ] );
		fLight.controllersRecursive().forEach( c => c.updateDisplay() );
		refreshLighting();

	} );
	for ( const [ key, a, b, c, d ] of venue.lightControls() ) {

		if ( a === 'color' ) fLight.addColor( venue.light, key ).name( b ).onFinishChange( relight );
		else if ( Array.isArray( a ) ) fLight.add( venue.light, key, a ).name( b ).onFinishChange( relight );		// (a choice: [ key, options, label ])
		else if ( a === 'bool' ) fLight.add( venue.light, key ).name( b ).onChange( relight );		// (a switch: [ key, 'bool', label ])
		else fLight.add( venue.light, key, a, b, c ).name( d ).onFinishChange( relight );

	}

}

buildLightFolder();

const fRoom = gui.addFolder( 'Room' ).close();
const rebuildRoom = () => {

	room.rebuild();
	refreshLighting();

};
fRoom.add( room.params, 'width', 3.5, 10, 0.1 ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'depth', 3.5, 10, 0.1 ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'height', 2.4, 5, 0.05 ).onFinishChange( rebuildRoom );
fRoom.addColor( room.params, 'wallColor' ).name( 'Wall color' ).onFinishChange( rebuildRoom );
fRoom.addColor( room.params, 'floorColor' ).name( 'Floor color' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'windowWall', [ 'right', 'left', 'front' ] ).name( 'Window wall' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'windowOffset', - 3, 3, 0.05 ).name( 'Window offset' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'windowWidth', 0.5, 3, 0.05 ).name( 'Window width' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'windowHeight', 0.5, 3, 0.05 ).name( 'Window height' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'windowSill', 0, 2, 0.05 ).name( 'Window sill' ).onFinishChange( rebuildRoom );
fRoom.add( room.params, 'foliage' ).name( 'Foliage shadow' ).onChange( relight );

// the hall's viewpoints
const fHall = gui.addFolder( 'Hall' ).close().hide();
const hallView = { view: 'At the piano' };
// the shell: procedural, or the Konzerthaus Berlin's Großer Saal (local packs: src/berlinhall.js)
// (the Berlin hall by default: loaded when the hall is first entered; ?hall=procedural for the other)
const setHallModel = name => hall.setModel( name );
// the Berlin hall's shaders compiled before it shows (with the lights it brings, into the composer's
// target: its programs are keyed on the target's colour space and tone mapping)
hall.precompile = async object => {

	const was = renderer.getRenderTarget();
	renderer.setRenderTarget( composerTarget );
	const ready = renderer.compileAsync( object, camera, scene );
	renderer.setRenderTarget( was );
	await ready;

};
luminara.precompile = hall.precompile;		// (its shell and its pack compiled before they show)
azurea.precompile = hall.precompile;
hall.onModel = () => {		// the shell shown changed (or Berlin finished loading): its presets and lights

	if ( venue === hall ) buildLightFolder();
	if ( piano ) refreshLighting();
	shadowsDirty = true;
	ptDirty = true;

};
fHall.add( hall, 'model', { 'Konzerthaus Berlin': 'berlin', 'Procedural': 'procedural' } ).name( 'Model' ).onChange( setHallModel );
if ( params.get( 'hall' ) === 'procedural' ) hall.model = 'procedural';
fHall.add( hallView, 'view', [ 'At the piano', ...Object.keys( hall.views() ) ] ).name( 'View' ).onChange( name => {

	const v = name === 'At the piano' ? { position: piano.group.localToWorld( piano.camera.position.clone() ), target: piano.group.localToWorld( piano.camera.target.clone() ) } : hall.views()[ name ];
	camera.position.copy( v.position );
	controls.target.copy( v.target );
	controls.update();

} );

// Luminara's viewpoints; its pack (furniture, reliefs, sky, marble) shows when loaded: the probe again
const fLuminara = gui.addFolder( 'Luminara' ).close().hide();
const luminaraView = { view: 'At the piano' };
fLuminara.add( luminaraView, 'view', [ 'At the piano', ...Object.keys( luminara.views() ) ] ).name( 'View' ).onChange( name => {

	const v = name === 'At the piano' ? { position: piano.group.localToWorld( piano.camera.position.clone() ), target: piano.group.localToWorld( piano.camera.target.clone() ) } : luminara.views()[ name ];
	camera.position.copy( v.position );
	controls.target.copy( v.target );
	controls.update();

} );
luminara.onLoad = () => {

	if ( venue === luminara && piano ) refreshLighting();
	shadowsDirty = true;
	ptDirty = true;

};
luminara.onBake = luminara.onLoad;		// (a preset's lightmap come: the probe again, lit by it)

// Azurea's viewpoints (the crystal grand's lobby); its pack (furniture, plants, the sea, the marble) shows when loaded
const fAzurea = gui.addFolder( 'Azurea' ).close().hide();
const azureaView = { view: 'At the piano' };
fAzurea.add( azureaView, 'view', [ 'At the piano', ...Object.keys( azurea.views() ) ] ).name( 'View' ).onChange( name => {

	const v = name === 'At the piano' ? { position: piano.group.localToWorld( piano.camera.position.clone() ), target: piano.group.localToWorld( piano.camera.target.clone() ) } : azurea.views()[ name ];
	camera.position.copy( v.position );
	controls.target.copy( v.target );
	if ( v.fov ) { camera.fov = v.fov; camera.updateProjectionMatrix(); }
	controls.update();

} );
azurea.onLoad = () => {

	if ( venue === azurea && piano ) refreshLighting();
	shadowsDirty = true;
	ptDirty = true;

};

/** The venue for the piano's type: its geometry and lights in the scene, its lighting controls. */
function switchVenue( v ) {

	if ( v === venue && v.active ) return;
	venue.deactivate();
	venue = v;
	venue.activate();
	// (in handheld mode the venue's limits apply when it is switched off)
	if ( handheld.enabled ) handheld.savedLimits = { maxDistance: venue.view.maxDistance, maxPolarAngle: venue.view.maxPolarAngle };
	else {

		controls.maxDistance = venue.view.maxDistance;
		controls.maxPolarAngle = venue.view.maxPolarAngle;

	}
	buildLightFolder();
	fRoom.show( venue === room );
	fHall.show( venue === hall );
	fLuminara.show( venue === luminara );
	fAzurea.show( venue === azurea );
	hallView.view = luminaraView.view = azureaView.view = 'At the piano';
	fLuminara.controllersRecursive().forEach( c => c.updateDisplay() );
	fHall.controllersRecursive().forEach( c => c.updateDisplay() );
	ptDirty = true;
	shadowsDirty = true;

}

const fRender = gui.addFolder( 'Rendering' ).close();
fRender.add( settings, 'exposure', 0.1, 4, 0.01 ).name( 'Exposure' ).onChange( () => renderer.toneMappingExposure = baseExposure() * ae.factor );
fRender.add( settings, 'autoExposure' ).name( 'Auto exposure' ).onChange( () => { ae.hist.length = 0; ae.factor = 1; renderer.toneMappingExposure = baseExposure(); } );		// (the frame's light sets the exposure: autoExposureFrom)
fRender.add( settings, 'toneMapping', Object.keys( TONE ) ).name( 'Tone mapping' ).onChange( v => {

	toneChosen = true;		// from now on the GUI's, over the venues' presets
	renderer.toneMapping = TONE[ v ];
	outputPass.needsUpdate = true;

} );
fRender.add( settings, 'giBounces', 1, 4, 1 ).name( 'Probe GI bounces' ).onFinishChange( relight );
fRender.add( settings, 'ao' ).name( 'GTAO' ).onChange( applyAO );
fRender.add( settings, 'aoRadius', 0.02, 1, 0.01 ).name( 'AO radius' ).onChange( applyAO );
fRender.add( settings, 'bloom', 0, 1, 0.01 ).name( 'Bloom' ).onChange( v => {

	bloomChosen = true;
	applyBloom();

} );
fPT.add( settings, 'ptSamples', 16, 4096, 16 ).name( 'Samples' );
fPT.add( settings, 'ptBounces', 2, 16, 1 ).name( 'Bounces' ).onChange( v => {

	pathTracer.pt.bounces = v;
	pathTracer.pt.reset();

} );
// the lens (snapshots, offline renders: a PhysicalCamera's aperture; the live path tracing stays a pinhole)
fPT.add( settings, 'ptDof' ).name( 'Depth of field' );
fPT.add( settings, 'ptFStop', 0.7, 22, 0.1 ).name( 'Aperture (f/)' );
fPT.add( settings, 'ptAutoFocus' ).name( 'Focus on the piano' );
fPT.add( settings, 'ptFocus', 0.3, 20, 0.01 ).name( 'Focus distance (m)' );
fPT.add( settings, 'ptDenoise' ).name( 'Denoise' );

const fGrand = gui.addFolder( 'Grand' ).close();
fGrand.add( settings, 'lidAngle', 0, 45, 1 ).name( 'Lid angle' ).onFinishChange( () => piano.style.type === 'grand' && setStyle( settings.style ) );

gui.add( settings, 'volume', 0, 1, 0.01 ).name( 'Volume' ).onChange( v => synth.setVolume( v ) );

// ---------------------------------------------------------------------------
// MIDI file player: open / drop a .mid file; playback animates keys, hammers, dampers and pedals

const midiPlayer = new MidiFilePlayer( synth, {
	noteOn: ( pitch, velocity, opts ) => noteOn( pitch, velocity, { ...opts, live: false } ),
	noteOff: ( pitch, opts ) => noteOff( pitch, { ...opts, live: false } ),
	pedal: ( name, on ) => pedal( name, 'midi-file', on ),
	onEnd: () => midiUI.updateDisplay(),
} );

// falling-notes roll drawn while a MIDI file is loaded (raster only; hidden while path tracing)
const roll = new PianoRoll();

const midiState = {
	file: '(none)',
	position: 0,
	tempo: 1,
	open: () => fileInput.click(),
	toggle: () => midiPlayer.playing ? midiPlayer.pause() : playMidi(),
	stop: () => midiPlayer.stop(),
};

async function playMidi() {

	if ( ! RENDER ) await synth.resume();		// offline render: at once, on the render clock
	midiPlayer.play();

}

// load into the player and the GUI (also used by scene scripts)
function loadMidiBuffer( buffer, name ) {

	const { duration, notes } = midiPlayer.load( buffer, name );
	midiState.file = name;
	midiState.position = 0;
	positionCtrl.max( Math.max( 1, duration / 1000 ) );
	console.log( `MIDI: ${ name }, ${ notes } notes, ${ ( duration / 1000 ).toFixed( 1 ) } s` );
	fMidi.controllersRecursive().forEach( c => c.updateDisplay() );

}

async function loadMidiFile( file ) {

	if ( ! file ) return;
	try {

		roll.setMode( 'music' );
		roll.setSubtitle( '' );
		loadMidiBuffer( await file.arrayBuffer(), file.name );
		await playMidi();

	} catch ( err ) {

		midiState.file = `error: ${ err.message }`;
		console.warn( 'MIDI load failed:', err );

	}

	fMidi.controllersRecursive().forEach( c => c.updateDisplay() );

}

const fileInput = Object.assign( document.createElement( 'input' ), { type: 'file', accept: '.mid,.midi,audio/midi' } );
fileInput.style.display = 'none';
document.body.appendChild( fileInput );
fileInput.addEventListener( 'change', () => {

	loadMidiFile( fileInput.files[ 0 ] );
	fileInput.value = '';

} );

const fMidi = gui.addFolder( 'MIDI player' );
fMidi.add( midiState, 'open' ).name( 'Open MIDI file…' );
fMidi.add( midiState, 'file' ).name( 'File' ).disable();
const midiUI = fMidi.add( midiState, 'toggle' ).name( 'Play / pause' );
fMidi.add( midiState, 'stop' ).name( 'Stop' );
let seeking = false;
const positionCtrl = fMidi.add( midiState, 'position', 0, 1, 0.1 ).name( 'Position (s)' )
	.onChange( () => seeking = true )
	.onFinishChange( v => {

		seeking = false;
		midiPlayer.seek( v * 1000 );

	} );
fMidi.add( midiState, 'tempo', 0.25, 2, 0.05 ).name( 'Tempo' ).onChange( v => midiPlayer.setRate( v ) );
fMidi.add( roll, 'enabled' ).name( 'Piano roll' );
fMidi.addColor( { color: '#' + roll.musicColor.getHexString() }, 'color' ).name( 'Roll colour' ).onChange( v => roll.setColor( v ) );
fMidi.add( roll, 'lookahead', 0.8, 6, 0.1 ).name( 'Look-ahead (s)' );
fMidi.add( roll, 'particles' ).name( 'Particles' );
fMidi.add( roll, 'byTimbre' ).name( 'Colour by instrument' ).onChange( v => roll.setByTimbre( v ) );		// (a multi-timbre file: each GM family its colour and particles)

// ---------------------------------------------------------------------------
// scene scripts (script.js): a YAML timeline of camera moves, screen power, MIDI and scene
// parameters. Pick the .yaml together with the MIDI files it names, drop them on the page, or
// load one shipped in public/scripts/ with ?script=name.yaml

const scriptPlayer = new ScriptPlayer( {
	camera, controls, gui, setScreenPower,
	// handheld, following the floor: the camera's y is its height above the floor there (the target's aim from the eye's real height)
	floorOffset: p => handheld.enabled && handheld.floor ? venue.floorHeight?.( p.x, p.z ) ?? 0 : 0,
	// a venue's doors (the Berlin hall's stage doors, src/stagedoors.js); the live path tracer rebuilds its scene
	setDoor: ( which, open ) => { if ( venue.setDoor ) { venue.setDoor( which, open ); ptDirty = true; } },
	getDoor: which => venue.door?.( which ) ?? 0,
	focus: f => setFocus( f ),		// (the script's `focus:`: the lens's focus held / released)
	// what a preset leaves unset is (for a fade's numbers: the Berlin hall's Recital sets them, its Spotlight not)
	lightDefaults: () => ( { saturation: 1, bloom: settings.gi ? settings.bloom : 0, bloomThreshold: BLOOM_THRESHOLD } ),
	setRollMode: mode => roll.setMode( mode ),
	setSubtitle: text => roll.setSubtitle( text ),
	setStatus: ( status, level ) => roll.setStatus( status, level ),
	defocus: ( duration, amount ) => startDefocus( duration, amount ),
	// notes played by hand in a script: like the keyboard (sound, keys, the red rising roll)
	noteOn: ( pitch, velocity ) => noteOn( pitch, velocity, { sound: true, live: true } ),
	noteOff: pitch => noteOff( pitch, { sound: true, live: true } ),
	// power-on: the boot animation and the chime; power-off: the fade
	screenBusy: () => roll.bootT >= 0 || bootSound.playing || ( roll.power ? roll.powerLevel < 1 : roll.powerLevel > 0 ),
	midi: {
		load: loadMidiBuffer,
		play: () => playMidi(),
		pause: () => midiPlayer.pause(),
		resume: () => playMidi(),
		stop: () => midiPlayer.stop(),
		fadeOut: fadeOutMidi,
		seek: ms => midiPlayer.seek( ms ),
		get playing() { return midiPlayer.playing; },
		get position() { return midiPlayer.position; },
	},
	// speech and other recordings, through the same output (volume slider, limiter) as the piano
	audio: {
		decode: data => synth.context().decodeAudioData( data ),
		play: ( buffer, { volume = 1, from = 0, name, position, facing } = {} ) => {

			// offline render: logged for the sound track, `playing` on the render clock (with the
			// voice's place and facing, for the room simulation)
			if ( RENDER ) return audioLog.clip( buffer, { volume, from, name, position, facing } );
			const ctx = synth.context();
			synth.resume();
			const src = ctx.createBufferSource(), gain = ctx.createGain();
			src.buffer = buffer;
			gain.gain.value = volume;
			src.connect( gain ).connect( synth.master );
			const h = { playing: true, stop: () => { try { src.stop(); } catch { /* not started */ } h.playing = false; } };
			src.onended = () => { h.playing = false; gain.disconnect(); };
			src.start( 0, Math.max( 0, from ) );
			return h;

		},
	},
} );

// fade the MIDI file out with channel volume (CC7, every file channel), then stop (or pause:
// the roll stays where it was). Volume goes back to 100 once the sound is off. The built-in
// synth (before the soundfont is in) stops at once.
function fadeOutMidi( seconds, { pause = false } = {} ) {

	const fluid = synth.fluidReady ? synth.fluid : null;
	const end = () => pause ? midiPlayer.pause() : midiPlayer.stop();
	if ( ! fluid || ! midiPlayer.playing || ! ( seconds > 0 ) ) {

		end();
		return Promise.resolve();

	}

	const channels = [ ...midiPlayer._channels ];
	const t0 = clock.now();
	return new Promise( done => {

		const step = () => {

			const u = Math.min( 1, ( clock.now() - t0 ) / ( seconds * 1000 ) );
			const v = Math.round( 100 * ( 1 - u ) ** 2 );		// eases out (perceived loudness)
			for ( const ch of channels ) fluid.synth.midiControl( ch, 7, v );
			if ( u < 1 && midiPlayer.playing ) return clock.setTimeout( step, 20 );
			end();
			for ( const ch of channels ) fluid.synth.midiControl( ch, 7, 100 );
			done();

		};
		step();

	} );

}
const scriptState = {
	file: '(none)',
	state: '',
	open: () => scriptInput.click(),
	toggle: async () => {

		if ( scriptPlayer.playing ) return scriptPlayer.stop();
		await synth.resume();
		scriptPlayer.play();

	},
};
scriptPlayer.onState = text => {

	scriptState.state = text;
	fScript.controllersRecursive().forEach( c => c.updateDisplay() );

};

async function loadScriptFile( file, others = [] ) {

	try {

		await scriptPlayer.load( await file.text(), { name: file.name, files: others.filter( f => f !== file ), midiURL: new URL( 'midi/', new URL( import.meta.env.BASE_URL, location.href ) ), audioURL: new URL( 'audio/', new URL( import.meta.env.BASE_URL, location.href ) ) } );
		scriptState.file = scriptPlayer.title;
		await synth.resume();
		scriptPlayer.play();

	} catch ( err ) {

		scriptState.file = file.name;
		scriptState.state = `error: ${ err.message }`;
		console.warn( 'script load failed:', err );

	}

	fScript.controllersRecursive().forEach( c => c.updateDisplay() );

}

const scriptInput = Object.assign( document.createElement( 'input' ), { type: 'file', multiple: true, accept: '.yaml,.yml,.mid,.midi,.opus,.ogg,.mp3,.m4a,.wav' } );
scriptInput.style.display = 'none';
document.body.appendChild( scriptInput );
scriptInput.addEventListener( 'change', () => {

	const files = [ ...scriptInput.files ];
	const yaml = files.find( f => /\.ya?ml$/i.test( f.name ) );
	if ( yaml ) loadScriptFile( yaml, files );
	scriptInput.value = '';

} );

const fScript = gui.addFolder( 'Script' );
fScript.add( scriptState, 'open' ).name( 'Open script… (+ MIDI)' );
fScript.add( scriptState, 'file' ).name( 'Script' ).disable();
fScript.add( scriptState, 'toggle' ).name( 'Play / stop' );
fScript.add( scriptState, 'state' ).name( 'State' ).disable();

// A script opened from the URL does not start by itself: once loaded, the Play button asks before it does
// (`go`), so opening a link never launches the performance unasked. Browsers allow sound only after a click
// on the page anyway (resume() then never settles).
/** "95", "1:35" or "1:35.5" -> s. */
function parseClock( text ) {

	const p = String( text ).split( ':' ).map( Number );
	const s = p.reduce( ( a, v ) => a * 60 + v, 0 );
	return Number.isFinite( s ) && s > 0 ? s : 0;

}

function startWhenAudible() {

	const ctx = synth.context();
	const overlay = document.getElementById( 'start' );
	// #?script=…&at=95 (or 1:35): start that far into the timeline
	const at = params.has( 'at' ) ? parseClock( params.get( 'at' ) ) : 0;
	const go = () => {

		overlay.classList.remove( 'show' );
		scriptPlayer.playFrom( at );

	};
	let started = false;
	const ask = () => {

		if ( started ) return;
		overlay.querySelector( 'span' ).textContent = scriptPlayer.title ? `Play · ${ scriptPlayer.title }` : 'Play';
		overlay.classList.add( 'show' );
		overlay.querySelector( 'button' ).onclick = () => {

			if ( started ) return;
			started = true;
			synth.resume();		// inside the click: allowed now
			go();

		};

	};
	// a script from the URL: wait for the click, however soon audio could start
	ask();
	if ( ctx.state === 'running' ) return;

}

if ( params.has( 'script' ) && ! RENDER ) {

	// a bare name is one of public/scripts/; a path is from the site root; or a full URL
	const name = params.get( 'script' ), base = new URL( import.meta.env.BASE_URL, location.href );
	const url = new URL( /[/:]/.test( name ) ? name.replace( /^\//, '' ) : 'scripts/' + name, base );
	fetch( url ).then( r => {

		if ( ! r.ok ) throw new Error( `${ url }: ${ r.status }` );
		return r.text();

	} ).then( async text => {

		await scriptPlayer.load( text, { name, baseURL: url, midiURL: new URL( 'midi/', base ), audioURL: new URL( 'audio/', base ) } );
		scriptState.file = scriptPlayer.title;
		fScript.controllersRecursive().forEach( c => c.updateDisplay() );
		startWhenAudible();

	} ).catch( err => {

		scriptState.state = `error: ${ err.message }`;
		console.warn( 'script load failed:', err );

	} ).finally( () => fScript.controllersRecursive().forEach( c => c.updateDisplay() ) );

}

function updateMidiUI() {

	if ( seeking || ! midiPlayer.duration ) return;
	const t = Math.round( Math.min( midiPlayer.position, midiPlayer.duration ) / 100 ) / 10;
	if ( t !== midiState.position ) {

		midiState.position = t;
		positionCtrl.updateDisplay();

	}

}

// drop a MIDI file anywhere on the page
const dropOverlay = document.getElementById( 'drop' );
let dragDepth = 0;
const hasFiles = e => [ ...( e.dataTransfer?.types ?? [] ) ].includes( 'Files' );
window.addEventListener( 'dragenter', e => {

	if ( ! hasFiles( e ) ) return;
	e.preventDefault();
	if ( ++ dragDepth === 1 ) dropOverlay.classList.add( 'show' );

} );
window.addEventListener( 'dragover', e => hasFiles( e ) && e.preventDefault() );
window.addEventListener( 'dragleave', e => {

	if ( ! hasFiles( e ) ) return;
	if ( -- dragDepth <= 0 ) {

		dragDepth = 0;
		dropOverlay.classList.remove( 'show' );

	}

} );
window.addEventListener( 'drop', e => {

	if ( ! hasFiles( e ) ) return;
	e.preventDefault();
	dragDepth = 0;
	dropOverlay.classList.remove( 'show' );
	const files = [ ...e.dataTransfer.files ];
	const yaml = files.find( f => /\.ya?ml$/i.test( f.name ) );
	if ( yaml ) return loadScriptFile( yaml, files );
	const file = files.find( f => /\.midi?$/i.test( f.name ) || /midi/.test( f.type ) );
	if ( file ) loadMidiFile( file );

} );

// start fetching the soundfont piano right away (audio starts on the first gesture)
synth.load();

// ---------------------------------------------------------------------------
// loop

const hud = document.getElementById( 'hud' );

function pianoStatus() {

	const st = soundfontStatus;
	switch ( st.phase ) {

		case 'download': return st.total ? `piano sound ${ Math.floor( 100 * st.received / st.total ) }%` : 'piano sound loading…';
		case 'decode': return 'piano sound decoding…';
		case 'ready': return 'piano ready';
		case 'failed': return 'piano sound failed, using synth';
		default: return 'piano sound loading…';

	}

}
const timer = new THREE.Timer();
let cameraMoving = false;
let fps = 60;
let keysMoving = false;

controls.addEventListener( 'change', () => {

	cameraMoving = true;
	pathTracer.updateCamera();

} );

function resize() {

	const w = window.innerWidth, h = window.innerHeight;
	camera.aspect = w / h;
	camera.updateProjectionMatrix();
	renderer.setSize( w, h );
	composer.setSize( w, h );
	ptDirty = true;

}

window.addEventListener( 'resize', resize );

// the venues' loading bar (the Berlin hall's packs: download, build, textures, shaders; Luminara's:
// download, its room built, its shaders, its furniture), over the loading screen or the scene; its own
// frames, so it moves while the loading screen hides the render loop's
const hallBar = document.getElementById( 'hallbar' ), hallBarFill = hallBar.querySelector( 'i' ), hallBarText = hallBar.querySelector( 'span' );
( function updateHallBar() {

	const berlinOn = [ 'download', 'build', 'upload', 'compile' ].includes( berlinStatus.phase ) || berlinStatus.phase === 'failed' && hall.model === 'berlin' && venue === hall;
	const lp = luminaraPhase(), luminaraOn = venue === luminara && [ 'download', 'build', 'compile', 'failed' ].includes( lp );
	const azureaOn = venue === azurea && [ 'download', 'build', 'compile', 'failed' ].includes( azureaPhase() );
	const on = berlinOn || luminaraOn || azureaOn;
	hallBar.classList.toggle( 'show', on );
	if ( on ) {

		const f = berlinOn ? berlinProgress() : azureaOn ? azureaProgress() : luminaraProgress();
		hallBarFill.style.transform = `scaleX(${ f.toFixed( 4 ) })`;
		hallBar.setAttribute( 'aria-valuenow', String( Math.round( 100 * f ) ) );
		hallBar.setAttribute( 'aria-label', berlinOn ? 'Loading the concert hall' : azureaOn ? 'Loading Azurea' : 'Loading Luminara' );
		hallBarText.textContent = berlinOn ? berlinStatusText() : azureaOn ? azureaStatusText() : luminaraStatusText();

	}
	// (on until both are done with: the Berlin hall's packs, and Luminara's when it is the venue)
	if ( berlinStatus.phase !== 'ready' || luminaraStatus.pack !== 'ready' && ! luminaraStatus.failed || venue === azurea && azureaStatus.pack !== 'ready' && ! azureaStatus.failed ) requestAnimationFrame( updateHallBar );
	else hallBar.classList.remove( 'show' );

} )();

function frame() {

	if ( window.__pianistPaused ) { requestAnimationFrame( frame ); return; }		// (tools/luminara-bake.mjs: the GPU its own)
	updateMidiUI();

	timer.update();
	const raw = timer.getDelta();
	const dt = Math.min( raw, 0.05 );
	if ( raw > 0 ) fps += ( 1 / raw - fps ) * 0.05;
	if ( ! ptSnapshot.exclusive ) frameBody( dt );		// (an exclusive snapshot: the GPU the path tracer's only)
	ptSnapshot.tick();		// (a path-traced snapshot's tile, after the page's frame)
	requestAnimationFrame( frame );

}

// one frame of `dt` s: in real time from frame(), in an offline render from __render.step()
let drawnFrom = null;		// (offline render: the linear HDR texture the frame was drawn into)
function frameBody( dt, scripted = false, jitter = null ) {

	cameraMoving = false;
	drawnFrom = null;
	// offline render: restored and updated in sub-steps by startRender() (restoring again here
	// would put the camera back where it was before the script's move this frame)
	if ( ! scripted ) {

		handheld.restore();
		scriptPlayer.update( dt );

	}
	// the camera kept in its room (src/camclamp.js): a dolly or an orbit stops at the walls, the floor and
	// the ceiling instead of going through them, and only for the frame drawn — the position the controls
	// asked for is put back once it is drawn, so the wall never becomes the orbit's distance and the view
	// comes out again once the wall is behind it. A script's own camera moves are left alone (they may go
	// outside for a shot), and so are the handheld's (its own bounds and a person's height)
	if ( ! scripted && ! handheld.enabled && ! scriptPlayer.playing ) cameraConfine.apply( camera, controls.target, venue.cameraVolume?.(), { minDistance: controls.minDistance } );
	handheld.apply( dt );
	updateDefocus();
	if ( handheld.consumeRebuild() ) ptDirty = true;
	keysMoving = piano.keyboard.update( dt );
	roll.update( midiPlayer, dt, camera, renderer, venue.mode !== 'pathtrace' );
	if ( piano.action?.update( dt ) ) keysMoving = true;
	// an offline sub-frame's jitter: the view shifted by a fraction of a drawn pixel (the projection only:
	// what moves stays where it is), for this draw
	if ( jitter && drawFrames ) {

		const b = renderer.getDrawingBufferSize( new THREE.Vector2() );
		camera.setViewOffset( b.x, b.y, jitter[ 0 ], jitter[ 1 ], b.x, b.y );

	}
	try { drawFrame(); } finally {

		if ( jitter && camera.view?.enabled ) camera.clearViewOffset();
		// the position the controls asked for back, now that the frame is drawn: they read their distance
		// off the camera's own position, in their update() and in the pointer handlers' too, so a wall left
		// on the camera would become the orbit's distance for good
		cameraConfine.restore( camera );

	}

}

// The piano's and bench's silhouette (settings.mask): everything else hidden, the piano drawn white and
// unlit on black — the image models' inpainting mask, at the frame's own camera and size. The bench is
// the grand's (grand.js adds it to its group).
const maskWhite = new THREE.MeshBasicMaterial( { color: 0xffffff } );
function drawMask() {

	if ( ! piano ) return;
	const r = renderer;
	const hidden = [];
	for ( const o of scene.children ) if ( o !== piano.group && o.visible ) { o.visible = false; hidden.push( o ); }
	const bg = scene.background, ov = scene.overrideMaterial, tone = r.toneMapping, exposure = r.toneMappingExposure;
	const passes = [ bloomPass.enabled, gtaoPass.enabled, bokehPass.enabled, meterPass.enabled ];
	try {

		scene.background = MASK_BLACK;
		scene.overrideMaterial = maskWhite;
		r.toneMapping = THREE.NoToneMapping;
		r.toneMappingExposure = 1;
		bloomPass.enabled = gtaoPass.enabled = bokehPass.enabled = meterPass.enabled = false;
		composer.render();

	} finally {

		for ( const o of hidden ) o.visible = true;
		scene.background = bg;
		scene.overrideMaterial = ov;
		r.toneMapping = tone;
		r.toneMappingExposure = exposure;
		[ bloomPass.enabled, gtaoPass.enabled, bokehPass.enabled, meterPass.enabled ] = passes;

	}

}
const MASK_BLACK = new THREE.Color( 0x000000 );

function drawFrame() {

	// re-render shadow maps only when something moved or the lighting changed (offline render:
	// every frame)
	if ( ! drawFrames ) return;		// (in render mode shadows and the mirror are redone every drawn frame)
	if ( keysMoving || shadowsDirty || RENDER ) {

		renderer.shadowMap.needsUpdate = true;
		// the keyboard's own shadow map from the venue's key light (high quality only)
		if ( settings.gi && venue.mode !== 'pathtrace' ) keyShadow.update( scene, venue.keyLight, venue.keyLightRadius() );
		shadowsDirty = false;

	}

	if ( settings.mode === 'pathtrace' ) {

		if ( keysMoving ) {

			// keys can't be refit into the BVH cheaply; show the raster view while they move
			if ( venue.mode !== 'raster' ) setLightingMode( 'raster' );
			venue.beforeRender?.( renderer, camera );		// (Luminara: its floor's reflection)
			updateScreenMirror();
			composer.render();
			drawnFrom = composer.readBuffer.texture;
			ptDirty = true;

		} else {

			if ( venue.mode !== 'pathtrace' ) setLightingMode( 'pathtrace' );
			if ( ptDirty ) {

				pathTracer.setScene( scene, camera );
				ptDirty = false;

			}

			pathTracer.render();
			drawnFrom = pathTracer.pt.target.texture;

		}

		hud.textContent = `Path tracing · ${ Math.floor( pathTracer.samples ) } spp · ${ pianoStatus() } · drag to orbit · keys A–' play · Z/X octave · pedals Q/R/Space`;

	} else if ( settings.mask ) {

		drawMask();		// (a silhouette: the piano and its bench alone, for the image models)
		drawnFrom = composer.readBuffer.texture;
		hud.textContent = 'Mask · piano and bench';

	} else {

		probeCentreDepth();
		// (the meter: auto exposure on the page (offline it meters the frame's own sum), else the handheld camera's lag)
		meterPass.enabled = settings.autoExposure ? ! RENDER : handheld.enabled && handheld.aeLag;
		meterPass.quad.material.uniforms.uScale.value = settings.autoExposure ? 1 : baseExposure();
		venue.beforeRender?.( renderer, camera );		// (Luminara: its floor's reflection)
		updateScreenMirror();
		composer.render();
		updateExposureLag();
		drawnFrom = composer.readBuffer.texture;
		hud.textContent = `Real-time${ settings.gi ? ' · GI' : '' } · ${ Math.round( fps ) } fps · ${ pianoStatus() } · drag to orbit · click keys or A–' to play · Z/X octave · pedals: click, or Q soft / R sostenuto / Space sustain · F8 replay script`;

	}

}

// ---------------------------------------------------------------------------
// boot

applyQuality( false );
setStyle( settings.style );
setMode( settings.mode );
// (the piano shows at once; the Berlin hall, still loading, after it: its bar over the scene meanwhile)
if ( ! params.has( 'loading' ) ) document.getElementById( 'loading' ).classList.add( 'hidden' );		// ?loading keeps it (design preview)
// URL flags applied once the scene exists (a script may change them again)
const flag = k => params.has( k ) && params.get( k ) !== '0';
if ( params.has( 'preset' ) ) gui.controllersRecursive().find( c => c.property === 'preset' )?.setValue( params.get( 'preset' ) );
if ( params.has( 'shake' ) ) gui.controllersRecursive().find( c => c.object === handheld && c.property === 'intensity' )?.setValue( Number( params.get( 'shake' ) ) );
if ( flag( 'handheld' ) ) gui.controllersRecursive().find( c => c._name === 'Handheld' )?.setValue( true );
if ( flag( 'screen' ) ) setScreenPower( true );
// the scene's state (src/scenestate.js): saved as JSON from the GUI, set again from it (tools/render-pt.mjs)
const stateContext = {
	settings, camera, controls, renderer, venue: () => venue, venues: { room, hall, luminara, azurea }, piano: () => piano, roll, handheld, midiPlayer, loadMidi: ( b, n ) => loadMidiBuffer( b, n ),
	setStyle, setScreenPower, applyQuality, refreshLighting,
	chosen: { tone: () => toneChosen, bloom: () => bloomChosen, set: ( t, b ) => { toneChosen = t; bloomChosen = b; } },
	updateGUI: () => gui.controllersRecursive().forEach( c => c.updateDisplay() ),
};
function downloadState() {

	const state = captureState( stateContext ), stamp = state.saved.replace( /[:.]/g, '-' ).slice( 0, 19 );
	const url = URL.createObjectURL( new Blob( [ JSON.stringify( state, null, '\t' ) ], { type: 'application/json' } ) );
	Object.assign( document.createElement( 'a' ), { href: url, download: `pianist-${ state.piano.style }-${ stamp }.json` } ).click();
	setTimeout( () => URL.revokeObjectURL( url ), 10000 );

}
window.__pianist = { captureState: () => captureState( stateContext ), applyState: st => applyState( stateContext, st ), ptSnapshot, scene, camera, renderer, room, hall, luminara, azurea, get venue() { return venue; }, settings, setStyle, setMode, pathTracer, controls, noteOn, noteOff, pedal, roll, composer, handheld, probe, setScreenPower, scriptPlayer, synth, midiPlayer, bokehPass, lens: { get held() { return lensLock.mode ? { mode: lensLock.mode, d: lensNow.d, blur: lensNow.blur } : null; }, get depth() { return depthProbe.d; }, get refocusLog() { return depthProbe.log; }, get exposureLag() { return ae.factor; }, get meter() { return ae.v; }, get autoExposure() { return AE.last; } }, get piano() { return piano; }, confine: { volume: () => venue.cameraVolume?.(), inside: ( p, m ) => insideVolume( venue.cameraVolume?.(), p, m ), get want() { return cameraConfine.want.toArray(); }, get drawn() { return cameraConfine.drawn.toArray(); }, get pushed() { return cameraConfine.pushed; } } };
if ( RENDER ) startRender(); else requestAnimationFrame( frame );

// ---------------------------------------------------------------------------
// offline render (rendermode.js, driven by tools/render-video.mjs): no 2D UI, no animation
// frames; `__render.step()` advances the render clock by one frame (timers due in it fire: the
// MIDI player's scheduler, fades) and draws the scene at that time. Frame k shows time k / fps.

function startRender() {

	const o = RENDER_OPTS, dt = 1 / o.fps;
	document.head.appendChild( Object.assign( document.createElement( 'style' ), {
		textContent: '.lil-gui, #hud, #power, #start, #drop, #loading, #hallbar { display: none !important; }',
	} ) );
	let frameNo = 0;		// frames drawn so far (time of the next: frameNo / fps)
	let out = null;		// 2D canvas for frame() (the old capture)
	// the frame's linear light, accumulated over its sub-frames, resolved and quantised (src/offline.js);
	// the composer stops before its tone mapping (the output pass: the offline frame's)
	const offline = new OfflineFrame( renderer, { filter: o.filter } );
	// auto exposure: the frame's sum metered and its exposure set before it is read (autoExposureFrom); at the frame's
	// time, so the path tracer's image (metered after the raster's, the same time) replaces the raster's in the window
	const aeOffline = () => {

		if ( ! settings.autoExposure ) return;
		const r = autoExposureFrom( aeMeterCells( offline.meter(), METER_W, METER_H ), clock.now() / 1000 );
		if ( o.aeLog && r ) console.warn( `ae frame ${ frameNo } t ${ r.t.toFixed( 3 ) } L ${ r.L.toFixed( 5 ) } Lwin ${ r.Lmean.toFixed( 5 ) } exposure ${ r.exposure.toFixed( 4 ) } ev ${ r.ev.toFixed( 3 ) } preset ${ lightExposure().toFixed( 3 ) }` );

	};
	composer.renderToScreen = false;
	outputPass.enabled = false;
	const SUB = o.subframes, shutter = Math.min( 1, Math.max( 0, o.shutter ) );
	// the watermark on every frame (frame()): WATERMARK, or the render's own (#?wm=…, the driver's
	// --watermark); px at 1080 lines, scaled for other sizes
	const wm = o.watermark === 'off' ? null : { ...WATERMARK, ...parseWatermark( o.watermark ) };
	const mark = new Image();
	let markTex = null;
	// The script player runs in sub-steps of at most SCRIPT_STEP s with the clock: it sees time
	// only when it is updated, so with one update per frame every event (and everything timed off
	// it with after: / gap:) fired up to a frame late, and the delays added up along the script
	// (at 1 fps the user's first line came 4.6 s late, at 25 fps still 0.04 s per event). The
	// rest of the frame (camera shake, roll, keys) is updated once with the frame's dt
	const SCRIPT_STEP = 0.005;
	/**
	 * The script and the clock on to `end` ms, in sub-steps of at most SCRIPT_STEP. After each sub-step the
	 * microtasks queued in it run (a few turns: chained ones): the script waits on promises (a MIDI file's
	 * start, a fade's end) before it times the next `gap:` off them; settled only between frames, those came
	 * up to a frame late, so the timeline depended on the frame rate and on a render's `from` (skipped frames
	 * run in one task: from 26 s the voice file had started 2 s later than in a render begun at 24 s).
	 */
	const advanceTo = async end => {

		const n = Math.max( 1, Math.ceil( ( end - clock.now() ) / ( 1000 * SCRIPT_STEP ) - 1e-9 ) );
		for ( let i = 1; i <= n; ++ i ) {

			const t = i === n ? end : clock.now() + ( end - clock.now() ) / ( n - i + 1 );
			const sdt = ( t - clock.now() ) / 1000;
			clock.advance( t - clock.now() );		// no drift: the last sub-step ends on the frame
			scriptPlayer.update( sdt );
			for ( let k = 0; k < 4; ++ k ) await null;

		}

	};
	// A frame: SUB sub-frames, the last at the frame's time, the others back across the shutter (open
	// for `shutter` of the frame); each one the scene moved on to its time and drawn, the camera shifted
	// by a sub-texel (Halton) between them, all added in linear light: the frame's motion blur and its
	// anti-aliasing. One sub-frame: as before, the scene at the frame's time. Not drawn (draw false):
	// the same sub-steps, so a render from `from` matches one from the start
	let jitterNo = 0;
	const step = async () => {

		const end = 1000 * frameNo * dt, size = renderer.getDrawingBufferSize( new THREE.Vector2() );
		if ( drawFrames ) offline.begin( size.x, size.y, SUB );
		for ( let k = 0; k < SUB; ++ k ) {

			handheld.restore();		// the script's camera moves work on the intended pose
			const t = frameNo > 0 ? end - 1000 * dt * shutter * ( SUB - 1 - k ) / SUB : 0;
			const before = clock.now();
			if ( frameNo > 0 ) await advanceTo( Math.max( t, clock.now() ) );
			else if ( k === 0 ) { scriptPlayer.update( 0 ); for ( let j = 0; j < 4; ++ j ) await null; }
			// (the first sub-frame also takes the time from the frame before up to the shutter's opening)
			frameBody( frameNo > 0 ? ( clock.now() - before ) / 1000 : 0, true, SUB > 1 && venue.mode !== 'pathtrace' ? halton2( ++ jitterNo ) : null );
			if ( drawFrames && drawnFrom ) offline.accumulate( drawnFrom );

		}
		if ( drawFrames ) aeOffline();
		frameNo ++;

	};
	// Path traced (#?pt=<spp>, the driver's --pt): the frame's state as the raster's (the step above: the script,
	// keys, roll, camera), then the path tracer's scene built from it (ptsnapshot.js: exclusive, a whole sample
	// a turn, a fence between) and its samples; its linear image (hdrClamp, saturation, bloom: ptpost.js) is the
	// offline frame's, which tone maps, resolves and dithers it as a raster frame's. Sub-frames are not used (the
	// samples are the anti-aliasing; no motion blur)
	const ptLinear = new PTPost();
	let renderSeed = 1;
	const stepPT = async () => {

		await step();
		if ( ! drawFrames ) return;
		await ptFrame();
		ptSnapshot.panel.hidden = true;

	};
	// the frame's sample noise from the seed and the frame alone (not Math.random: whatever this page drew or skipped
	// before, the frame's noise is the same; a new pattern each frame). Applied inside the path tracer's own reset:
	// WebGLPathTracer.reset() only queues it, and the real one (at the first sample) set the seed to 0 and put the
	// stratified sampler's strata back in order, unshuffled — sample k in stratum k: biased (~3.5 % brighter) and
	// ~30 % slower. Here, after it: the seed, a seeded generator (mulberry32: the library's LCG repeats within ~16 k
	// draws) and the sampler rebuilt, its strata shuffled from that seed
	const ptStepFrames = [];		// (--pt-steps: the frame's images on the way, taken by __render.ptSteps())
	let ptNoiseSeed = null;
	const ptSeedHook = r => {

		if ( r._ptSeedHooked ) return;
		r._ptSeedHooked = true;
		const reset = r.reset.bind( r );
		r.reset = () => {

			reset();
			if ( ptNoiseSeed === null ) return;
			const st = r.material.stratifiedTexture;
			r.material.seed = ptNoiseSeed % 1000003;
			let a = ptNoiseSeed;
			st.generator = { nextFloat: () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul( a ^ a >>> 15, 1 | a ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; } };
			st.stableNoise = true;
			// (on a page's first frame the table is still 1x1: left as it is, so the renderer's own init at the first
			// sample builds it from the fresh generator, as on every other frame; an init here first took draws from it)
			if ( st.image.width > 1 ) { st.sampler = null; st.init( st.image.height, st.image.width ); }

		};

	};
	const ptFrame = async () => {

		const size = renderer.getDrawingBufferSize( new THREE.Vector2() );
		{

			let h = Math.imul( renderSeed ^ 0x9E3779B9, 0x85EBCA6B ) ^ Math.imul( o.ptNoise === 'frozen' ? 0 : frameNo - 1, 0xC2B2AE35 );		// (frozen: the same for every frame)
			ptNoiseSeed = ( h ^ ( h >>> 13 ) ) >>> 0;

		}
		pathTracer.pt.stableNoise = true;
		ptSeedHook( pathTracer.pt._pathTracer );
		await ptSnapshot.start( { camera, samples: o.pt, exclusive: true } );
		if ( ! ptSnapshot.running ) throw new Error( 'render: the path tracer did not start' );
		const done = ptSnapshot.done;
		const steps = ( o.ptSteps ?? [] ).filter( n => n < o.pt );
		ptStepFrames.length = 0;
		for ( let settled = false; ! settled; ) {

			ptSnapshot.tick();
			settled = ! ptSnapshot.running;
			// (--pt-steps: the image as it stands at each of those sample counts, raw and denoised, at the output size)
			while ( ! settled && steps.length && ptSnapshot.samples >= steps[ 0 ] ) {

				const spp = steps.shift(), W = Math.round( size.x / o.pixelRatio ), H = Math.round( size.y / o.pixelRatio );
				for ( const dn of [ false, true ] ) {

					const keep = ptSnapshot.denoise; ptSnapshot.denoise = dn;
					const lin = ptLinear.renderLinear( renderer, ptSnapshot.linearTexture(), ptPostParams() );
					ptSnapshot.denoise = keep;
					offline.begin( size.x, size.y, 1 ); offline.accumulate( lin.texture ); aeOffline();
					ptStepFrames.push( { spp, denoised: dn, width: W, height: H, px: await toBase64( offline.read( W, H, { bits: 8, dither: o.dither, seed: frameNo } ) ) } );

				}

			}
			if ( ! settled ) await new Promise( r => setTimeout( r, 0 ) );

		}
		await done;
		const lin = ptLinear.renderLinear( renderer, ptSnapshot.linearTexture(), ptPostParams() );
		offline.begin( size.x, size.y, 1 );
		offline.accumulate( lin.texture );
		aeOffline();		// (the path tracer's image metered: its own light, not the raster's)

	};
	const ready = ( async () => {

		await synth.load();
		if ( ! synth.fluidReady ) throw new Error( 'soundfont piano failed to load' );
		audioLog.attach( synth.fluid );
		// script: a bare name is one of public/scripts/
		const base = new URL( import.meta.env.BASE_URL, location.href );
		const url = new URL( /[/:]/.test( o.script ) ? o.script.replace( /^\//, '' ) : 'scripts/' + o.script, base );
		const res = await fetch( url );
		if ( ! res.ok ) throw new Error( `${ url }: ${ res.status }` );
		await scriptPlayer.load( await res.text(), { name: o.script, baseURL: url, midiURL: new URL( 'midi/', base ), audioURL: new URL( 'audio/', base ) } );
		// the render's random seed (the script's `seed:`, else 1): the timeline's Math.random, the roll's particles,
		// the path tracer's sample noise (per frame from it: stepPT). A render is then the same frame for frame at
		// the same fps, from wherever it starts and on whichever GPU each frame falls
		renderSeed = Number( scriptPlayer.script?.seed ?? 1 ) >>> 0;
		reseedRandom( renderSeed );
		if ( roll ) roll.seed = renderSeed % 2147483646 + 1;
		// art and textures that load on their own: the person cut-out, the boot artwork, the chime
		const until = async ( ok, what ) => {

			for ( let i = 0; ! ok(); ++ i ) {

				if ( i > 600 ) throw new Error( `render: ${ what } did not load` );
				await new Promise( r => setTimeout( r, 50 ) );

			}

		};
		await hall.loading;		// ?hall=berlin: the packs
		await luminara.loading;		// its pack
		await azurea.loading;		// its pack
		await until( () => handheld.person.info, 'the person cut-out' );
		await until( () => roll.bootAnim?.ready, 'the boot artwork' );
		await until( () => roll.bootLength !== null, 'the power-on chime' );
		await document.fonts?.ready;
		if ( wm ) {

			mark.src = new URL( wm.src, base ).href;
			await mark.decode().catch( () => console.warn( `watermark ${ wm.src } did not load` ) );
			if ( mark.naturalWidth ) {

				// (its sRGB values as they are, blended as the 2D canvas did; its first row at v 0; mipmaps: it is drawn small)
				markTex = new THREE.Texture( mark );
				Object.assign( markTex, { flipY: false, premultiplyAlpha: false, colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true } );

			}

		}
		scriptPlayer.play();
		// skip to `from`: the frames before it are simulated (and drawn) but not captured
		// (yielding now and then: thousands of frames in one task lost the WebGL context, and a
		// MIDI file's start, which settles in a promise, stayed pending)
		// (not drawn: only the timeline moves, a few seconds instead of minutes on the GPU)
		drawFrames = false;
		while ( frameNo < Math.round( o.from * o.fps ) ) {

			await step();
			if ( frameNo % 50 === 0 ) await new Promise( r => setTimeout( r, 0 ) );

		}

		drawFrames = true;
		return { fps: o.fps, from: o.from, to: o.to, width: renderer.domElement.width, height: renderer.domElement.height, sampleRate: synth.context().sampleRate };

	} )();
	window.__render = {
		ready,
		// { draw: false }: advance without drawing (the sound track's pass needs the timeline only)
		step( { draw = true } = {} ) {

			const t0 = performance.now();
			drawFrames = draw;
			return ( o.pt > 0 ? stepPT() : step() ).then( () => { drawFrames = true; return { frame: frameNo - 1, time: ( frameNo - 1 ) * dt, ms: performance.now() - t0, state: scriptPlayer.playing }; } );

		},
		// the frame just drawn, at the output size: its linear light resolved and quantised (src/offline.js),
		// as raw rgb24 (8 bits) or rgb48le (10), base64. `legacy` (the old capture): tone mapped onto the
		// canvas at the drawing size, scaled by the 2D canvas's drawImage, PNG
		ptSteps: () => ptStepFrames.splice( 0 ),
		async frame( width, height ) {

			if ( ! o.legacy ) {

				const k = height / 1080, h = wm ? wm.height * k : 0, w = wm && mark.naturalHeight ? h * mark.naturalWidth / mark.naturalHeight : 0;
				const markOn = wm && mark.complete && mark.naturalWidth && markTex;
				const rect = markOn ? [ wm.x !== undefined ? width * wm.x - w / 2 : width - wm.right * k - w, height - wm.bottom * k - h, w, h ] : null;
				const px = offline.read( width, height, { bits: o.bits, dither: o.dither, seed: frameNo, hdr: o.hdr, hdrPeak: o.hdrPeak, mark: markOn ? { texture: markTex, rect, opacity: wm.opacity } : null } );
				return toBase64( px );

			}
			offline.toCanvas();
			// (from the WebGL canvas itself, preserveDrawingBuffer: a compositor screenshot sometimes caught
			// a frame before the canvas had been composited, the page background instead)
			const src = renderer.domElement;
			out ??= document.createElement( 'canvas' );
			if ( out.width !== width || out.height !== height ) Object.assign( out, { width, height } );
			const g = out.getContext( '2d' );
			g.imageSmoothingEnabled = true;
			g.imageSmoothingQuality = 'high';
			g.drawImage( src, 0, 0, width, height );
			if ( wm && mark.complete && mark.naturalWidth ) {

				const k = height / 1080, h = wm.height * k, w = h * mark.naturalWidth / mark.naturalHeight;
				// `x`: the centre at that fraction of the width; else `right` px from the right edge
				const x = wm.x !== undefined ? width * wm.x - w / 2 : width - wm.right * k - w;
				g.globalAlpha = wm.opacity;
				g.drawImage( mark, x, height - wm.bottom * k - h, w, h );
				g.globalAlpha = 1;

			}

			return out.toDataURL( 'image/png' ).slice( 22 );

		},
		audioSummary: () => audioLog.summary(),
		// the sound track of [from, to] s as WAV, in base64 chunks (page.evaluate returns strings)
		async audio( to = o.to ) {

			const { wav, peak } = await renderAudio( audioLog, { from: o.from, to, sampleRate: synth.context().sampleRate, volume: synth.volume } );
			const bytes = new Uint8Array( wav ), parts = [];
			for ( let i = 0; i < bytes.length; i += 0x8000 ) parts.push( String.fromCharCode( ...bytes.subarray( i, i + 0x8000 ) ) );
			this._wav = btoa( parts.join( '' ) );
			return { length: this._wav.length, peak };

		},
		wavChunk: ( i, size ) => window.__render._wav.slice( i, i + size ),
		// dry stems for the room simulation, and its mix (tools/render-audio.mjs)
		...roomAPI( audioLog, { from: o.from, sampleRate: synth.context().sampleRate, volume: () => synth.volume } ),
	};

}
