// Offline render mode (#?render=<script.yaml>&fps=25&from=0&to=10): the page renders a scene
// script frame by frame at a fixed rate, on a simulated clock, for tools/render-video.mjs to
// capture. Read once at module load, so the quality limits below can depend on it.
//
// The clock: in normal use `now()` / `setTimeout` / `setInterval` are the browser's. In render
// mode they run on simulated time that only `advance( ms )` moves; timers due within the step
// fire in order. Everything that affects what is drawn and keeps its own time (the MIDI player's
// scheduler, fades) uses this clock, so a frame shows exactly the scene at its time.

const hash = new URLSearchParams( location.hash.replace( /^#\??/, '' ) );
const query = new URLSearchParams( location.search );
const get = k => hash.get( k ) ?? query.get( k );

export const RENDER = get( 'render' ) !== null;
export const RENDER_OPTS = RENDER ? {
	script: get( 'render' ),
	fps: Number( get( 'fps' ) ?? 25 ),
	from: Number( get( 'from' ) ?? 0 ),
	to: get( 'to' ) !== null ? Number( get( 'to' ) ) : Infinity,
	pixelRatio: Number( get( 'ss' ) ?? 2 ),		// render scale (supersampling), downscaled by the capture
	watermark: get( 'wm' ),		// "off" or "opacity=0.12,right=60,bottom=60,height=96" (main.js: WATERMARK)
	// the frame's path to the encoder (src/offline.js): its linear light resolved, then quantised
	subframes: Math.max( 1, Math.round( Number( get( 'sub' ) ?? 1 ) ) ),		// renders a frame, across the shutter, the camera jittered between them
	shutter: Number( get( 'shutter' ) ?? 0.5 ),		// open for this part of the frame (0.5: a 180° shutter)
	bits: Number( get( 'bits' ) ?? 8 ),		// 8 (rgb24) or 10 (rgb48le)
	hdr: [ 'hlg', 'pq' ].includes( get( 'hdr' ) ) ? get( 'hdr' ) : null,		// an HDR frame (offline.js hdrQuad: BT.2020, HLG or PQ, 10 bits)
	hdrPeak: Number( get( 'hdrpeak' ) ?? 1000 ),		// its highlights' peak, nits
	// auto exposure (main.js autoExposure): the frame's own metered light sets its exposure (ae=0: the presets' as on the page);
	// aes its strength (1: the frame's alone; below, mixed in log with the preset's), aelim its range in EV either side of
	// the reference, aew the handheld camera's window (s: the mean of the past aew s of metered light), aehigh the
	// highlights' ceiling (stops); the meter clips each sample to the mean -1/+0.4 stop first (main.js)
	ae: get( 'ae' ) !== '0',
	aeStrength: Number( get( 'aes' ) ?? 1 ),
	aeLimit: Number( get( 'aelim' ) ?? 2.5 ),
	aeWindow: Number( get( 'aew' ) ?? 0.8 ),
	aeHighlights: Number( get( 'aehigh' ) ?? 3.9 ),		// stops: the highlights' log cube mean at most that far over middle grey
	aeMaxEv: get( 'aemax' ) !== undefined && get( 'aemax' ) !== '' ? Number( get( 'aemax' ) ) : Infinity,		// EV over the House-lights' metered light: past it, the exposure stops falling (the frame is not darkened further); default: no ceiling
	aeLog: get( 'aelog' ) === '1',		// each frame's meter and exposure to the console (a warning: the driver prints it)
	dither: get( 'dither' ) !== '0',
	filter: Number( get( 'filter' ) ?? 1.25 ),		// the resolve's window radius (output px)
	legacy: get( 'legacy' ) === '1',		// the old capture: tone mapped on the canvas, drawImage to the size, PNG
	hq: get( 'hq' ) === '1',		// the offline quality profile: the mirrors at full size, a finer probe, more AO samples
	pt: Math.max( 0, Math.round( Number( get( 'pt' ) ?? 0 ) ) ),		// path traced: samples per pixel a frame (0: the raster)
	denoise: get( 'dn' ) === '1',		// the path tracer's image denoised (ptdenoise.js)
	// path traced: the open sea's samples across a shutter open this part of the frame (0: its time held at the
	// frame's; src/azurea.js _ptSeaAttach): the glints' motion blur
	ptShutter: Math.min( 1, Math.max( 0, Number( get( 'pts' ) ?? 0 ) ) ),
	// path traced: `frozen` (ptnoise=frozen): every frame the same sample noise (the render's seed alone): a still
	// shot's noise holds still instead of crawling (no flicker), at the cost of a fixed grain the moving image slides
	// under; default `frame`: each frame its own (seed and frame number)
	ptNoise: get( 'ptnoise' ) === 'frozen' ? 'frozen' : 'frame',
	// path traced: also the frame's image at these sample counts on the way (e.g. 256,512,768): __render.ptSteps()
	ptSteps: ( get( 'ptsteps' ) ?? '' ).split( ',' ).map( Number ).filter( n => n > 0 ).sort( ( a, b ) => a - b ),
} : null;

// a render is reproducible: Math.random (wood grain offsets in geometry.js, ...) seeded (#?seed=, default 1);
// once the script is loaded, its `seed:` (if any) seeds it again for the timeline (reseedRandom)
let seed = 1;
export function reseedRandom( s ) { seed = Number( s ) >>> 0; }
if ( RENDER ) {

	seed = Number( get( 'seed' ) ?? 1 ) >>> 0;
	Math.random = () => {		// mulberry32

		seed = ( seed + 0x6D2B79F5 ) >>> 0;
		let t = seed;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

let simNow = 0;
let nextId = 1;
const timers = new Map();		// id -> { at, fn, every }

export const clock = RENDER ? {
	now: () => simNow,
	setTimeout( fn, ms = 0 ) {

		const id = nextId ++;
		timers.set( id, { at: simNow + Math.max( 0, ms ), fn, every: 0 } );
		return id;

	},
	setInterval( fn, ms ) {

		const id = nextId ++;
		timers.set( id, { at: simNow + Math.max( 1, ms ), fn, every: Math.max( 1, ms ) } );
		return id;

	},
	clearTimeout: id => timers.delete( id ),
	clearInterval: id => timers.delete( id ),
	/** Move simulated time forward by `ms`, firing due timers in time order. */
	advance( ms ) {

		const end = simNow + ms;
		for ( ; ; ) {

			let id = null, t = Infinity;
			for ( const [ k, v ] of timers ) if ( v.at <= end && ( v.at < t || ( v.at === t && k < id ) ) ) {

				id = k;
				t = v.at;

			}

			if ( id === null ) break;
			const v = timers.get( id );
			simNow = Math.max( simNow, v.at );
			if ( v.every ) v.at += v.every; else timers.delete( id );
			v.fn();

		}

		simNow = end;

	},
} : {
	now: () => performance.now(),
	setTimeout: ( fn, ms ) => setTimeout( fn, ms ),
	setInterval: ( fn, ms ) => setInterval( fn, ms ),
	clearTimeout: id => clearTimeout( id ),
	clearInterval: id => clearInterval( id ),
	advance() {},
};
