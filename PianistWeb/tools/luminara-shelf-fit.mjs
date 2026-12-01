#!/usr/bin/env node
/**
 * Fit a few of Luminara's light parameters to a reference picture of a shelving, region by region
 * (analysis by synthesis): the app rendered at a camera already fitted to the picture (a camera fit's
 * fit.json: position, target, fov; e.g. the azurea-camera branch's tools/azurea-camera-fit.py), the
 * same fixed rectangles measured in both (no masks chosen by colour: a fitter must not hide bad pixels
 * by recolouring them), a bounded coordinate descent over the parameters.
 *
 *   node tools/luminara-shelf-fit.mjs --reference ref.png --camera fit.json --regions regions.json \
 *     --params params.json --out DIR [--preset Afternoon] [--url http://127.0.0.1:5187/] [--budget 60] [--query '&nobake']
 *
 * regions.json: { name: { weight, rects: [ [ x0, y0, x1, y1 ], ... ] } } in the reference's pixels (the
 * render is made at the reference's size). params.json: [ { name, bounds: [ lo, hi ], initial?, key?, mix? } ]:
 * a light key (`key`, default `name`) set to the value, or, with `mix: [ colourA, colourB ]`, set to their
 * mix at the value (0..1). `exposure` sets the tone mapping's (settings.exposure × it).
 * Out: DIR/fit.json (parameters, loss, history, per-region stats), DIR/before.png, DIR/after.png, DIR/sheet.png.
 *
 * The search is our own implementation of img2threejs's bounded coordinate descent
 * (forge/stage4_review/fit_params.py, Apache-2.0): quarter-range steps, the negative then the positive
 * proposal, halve on no improvement, plateau and oscillation stops, an evaluation budget, a cache. The
 * region objective (linear rgb, luma, chroma, the histogram's EMD, tonal and blowout parity) follows
 * its divine_eye.py, as tools/azurea-sky-fit.mjs (branch feature/azurea-sky) did.
 * Needs the dev server, playwright-core (PLAYWRIGHT_CORE, as tools/luminara-bake.mjs), sharp and the GPU.
 */
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire( import.meta.url );
const sharp = require( 'sharp' );
const { chromium } = require( process.env.PLAYWRIGHT_CORE ?? '/tmp/pianist-tools/node_modules/playwright-core' );

const args = {};
for ( let i = 2; i < process.argv.length; i += 2 ) args[ process.argv[ i ].replace( /^--/, '' ) ] = process.argv[ i + 1 ];
for ( const k of [ 'reference', 'camera', 'regions', 'params', 'out' ] ) if ( ! args[ k ] ) throw new Error( `--${ k } required (see the header)` );
const preset = args.preset ?? 'Afternoon', url = args.url ?? 'http://127.0.0.1:5187/', budget = Number( args.budget ?? 60 );
const BINS = 12;
const linear = c => c <= 0.04045 ? c / 12.92 : ( ( c + 0.055 ) / 1.055 ) ** 2.4;

/** Per region: mean linear rgb, luma, chroma, a 12-bin histogram of encoded luma, the blown-out share. */
async function regionStats( image, regions, W, H ) {

	const { data, info } = await sharp( image ).resize( W, H, { fit: 'fill' } ).removeAlpha().raw().toBuffer( { resolveWithObject: true } );
	const out = {};
	for ( const [ name, r ] of Object.entries( regions ) ) {

		const rgb = [ 0, 0, 0 ], hist = Array( BINS ).fill( 0 ), seen = new Set();
		let n = 0, luma = 0, chroma = 0, blown = 0;
		for ( const [ x0, y0, x1, y1 ] of r.rects ) for ( let y = y0; y < y1; ++ y ) for ( let x = x0; x < x1; ++ x ) {

			const k = y * W + x;
			if ( seen.has( k ) ) continue;
			seen.add( k );
			const s = [ 0, 1, 2 ].map( c => data[ k * info.channels + c ] / 255 ), c = s.map( linear );
			const Y = 0.2126 * c[ 0 ] + 0.7152 * c[ 1 ] + 0.0722 * c[ 2 ], Ye = 0.2126 * s[ 0 ] + 0.7152 * s[ 1 ] + 0.0722 * s[ 2 ];
			for ( let j = 0; j < 3; ++ j ) rgb[ j ] += c[ j ];
			++ n; luma += Y; chroma += Math.max( ...c ) - Math.min( ...c );
			hist[ Math.min( BINS - 1, Math.floor( Ye * BINS ) ) ] ++;
			if ( Ye >= 0.95 ) ++ blown;

		}
		if ( ! n ) throw new Error( `empty region ${ name }` );
		out[ name ] = { rgb: rgb.map( v => v / n ), luma: luma / n, chroma: chroma / n, histogram: hist.map( v => v / n ), blowout: blown / n };

	}
	return out;

}

function objective( ref, ren, regions ) {

	let total = 0, weights = 0;
	const details = {};
	for ( const [ name, { weight } ] of Object.entries( regions ) ) {

		const a = ref[ name ], b = ren[ name ];
		let cdf = 0, emd = 0, tv = 0;
		for ( let i = 0; i < BINS; ++ i ) { cdf += a.histogram[ i ] - b.histogram[ i ]; emd += Math.abs( cdf ) / BINS; tv += Math.abs( a.histogram[ i ] - b.histogram[ i ] ) / 2; }
		const c = { rgb: a.rgb.reduce( ( s, v, i ) => s + Math.abs( v - b.rgb[ i ] ), 0 ) / 3, luma: Math.abs( a.luma - b.luma ), chroma: Math.abs( a.chroma - b.chroma ), emd, tv, blowout: Math.min( 1, 4 * Math.abs( a.blowout - b.blowout ) ) };
		const loss = 0.45 * c.rgb + 0.2 * c.luma + 0.15 * c.chroma + 0.15 * emd + 0.03 * tv + 0.02 * c.blowout;
		details[ name ] = { ...c, loss, refLuma: a.luma, renLuma: b.luma };
		total += weight * loss; weights += weight;

	}
	return { loss: total / weights, regions: details };

}

/** Bounded coordinate descent (img2threejs fit_params.py's recipe). */
async function fit( initial, defs, evaluate, cfg ) {

	let p = [ ...initial ], best = await evaluate( p ), evaluations = 1, steps = defs.map( d => ( d.bounds[ 1 ] - d.bounds[ 0 ] ) / 4 ), plateaus = 0, flips = 0, last = {};
	const cache = new Map( [ [ JSON.stringify( p ), best ] ] ), history = [ { iteration: 0, evaluations, loss: best.loss, p: [ ...p ] } ];
	const result = status => ( { parameters: p, loss: best.loss, best, status, evaluations, history } );
	for ( let it = 1; it <= cfg.maxIterations; ++ it ) {

		const start = best.loss, dirs = {};
		let improved = false;
		for ( let i = 0; i < p.length; ++ i ) {

			const origin = [ ...p ];
			let cand = p, candR = best, dir = 0;
			for ( const sign of [ - 1, 1 ] ) {

				const v = Math.max( defs[ i ].bounds[ 0 ], Math.min( defs[ i ].bounds[ 1 ], origin[ i ] + sign * steps[ i ] ) );
				if ( v === origin[ i ] ) continue;
				const q = [ ...origin ]; q[ i ] = v;
				let r = cache.get( JSON.stringify( q ) );
				if ( ! r ) {

					if ( evaluations >= cfg.maxEvaluations ) { p = cand; best = candR; return result( 'max-evaluations' ); }
					r = await evaluate( q ); ++ evaluations; cache.set( JSON.stringify( q ), r );

				}
				if ( r.loss < candR.loss ) { cand = q; candR = r; dir = sign; }

			}
			if ( dir ) { p = cand; best = candR; dirs[ i ] = dir; improved = true; }

		}
		if ( start - best.loss < cfg.minImprovement ) { ++ plateaus; flips = Object.entries( dirs ).some( ( [ i, d ] ) => last[ i ] && last[ i ] !== d ) ? flips + 1 : 0; last = dirs; } else { plateaus = 0; flips = 0; last = {}; }
		history.push( { iteration: it, evaluations, loss: best.loss, p: [ ...p ], steps: [ ...steps ] } );
		console.log( `iteration ${ it }: loss ${ best.loss.toFixed( 5 ) } (${ evaluations } renders) ${ defs.map( ( d, i ) => `${ d.name } ${ p[ i ].toFixed( 3 ) }` ).join( ', ' ) }` );
		if ( flips >= cfg.oscillationFlips ) return result( 'oscillation' );
		if ( plateaus >= cfg.plateauIterations ) return result( 'plateau' );
		if ( ! improved ) steps = steps.map( s => s / 2 );

	}
	return result( 'max-iterations' );

}

const mixHex = ( a, b, t ) => '#' + [ 0, 1, 2 ].map( i => { const x = parseInt( a.slice( 1 + 2 * i, 3 + 2 * i ), 16 ), y = parseInt( b.slice( 1 + 2 * i, 3 + 2 * i ), 16 ); return Math.round( x + ( y - x ) * t ).toString( 16 ).padStart( 2, '0' ); } ).join( '' );
/** The light keys a parameter vector sets. */
const lightOf = ( defs, p ) => Object.fromEntries( defs.map( ( d, i ) => [ d.key ?? d.name, d.mix ? mixHex( ...d.mix, p[ i ] ) : p[ i ] ] ) );

const regions = JSON.parse( await readFile( args.regions, 'utf8' ) ), defs = JSON.parse( await readFile( args.params, 'utf8' ) );
const cam = JSON.parse( await readFile( args.camera, 'utf8' ) ).camera ?? JSON.parse( await readFile( args.camera, 'utf8' ) );
const meta = await sharp( args.reference ).metadata(), W = meta.width, H = meta.height;
const refStats = await regionStats( args.reference, regions, W, H );
await mkdir( args.out, { recursive: true } );
const browser = await chromium.launch( { executablePath: process.env.CHROME ?? path.join( process.env.HOME, '.cache/ms-playwright/chromium-1208/chrome-linux64/chrome' ), headless: true,
	env: { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: process.env.EGL_JSON ?? '/tmp/pianist-tools/nvidia_egl.json' }, args: [ '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist' ] } );
try {

	const page = await browser.newPage( { viewport: { width: W, height: H } } );
	page.on( 'pageerror', e => console.log( 'PAGEERR', e.message ) );
	await page.goto( `${ url }?style=grand-white&preset=${ encodeURIComponent( preset ) }${ args.query ?? '' }`, { waitUntil: 'domcontentloaded' } );
	await page.waitForFunction( () => window.__pianist?.luminara?.pack && window.__pianist.venue === window.__pianist.luminara, null, { timeout: 300000 } );
	await page.addStyleTag( { content: '.lil-gui,#hud,#power,#ptshot,#play,#start,#hallbar{display:none!important}' } );
	await page.waitForTimeout( 4000 );
	await page.evaluate( c => {

		const P = window.__pianist, d = c.target.map( ( v, i ) => v - c.position[ i ] ), L = Math.hypot( ...d );
		P.settings.autoExposure = false;
		if ( P.piano ) P.piano.group.visible = false;
		P.camera.position.set( ...c.position ); P.controls.target.set( ...c.position.map( ( v, i ) => v + d[ i ] / L ) ); P.controls.update();		// (the controls clamp their distance: the target 1 m off)
		P.camera.fov = c.fov; P.camera.updateProjectionMatrix();

	}, cam );
	const base = await page.evaluate( () => ( { ...window.__pianist.luminara.light } ) );
	const render = async p => {

		await page.evaluate( L => {

			const P = window.__pianist, V = P.luminara;
			Object.assign( V.light, L );
			V.updateLights();
			P.renderer.toneMappingExposure = P.settings.exposure * V.light.exposure;

		}, lightOf( defs, p ) );
		await page.evaluate( () => new Promise( r => requestAnimationFrame( () => requestAnimationFrame( () => requestAnimationFrame( r ) ) ) ) );
		await page.waitForTimeout( 250 );
		return page.screenshot();

	};
	const evaluate = async p => { const img = await render( p ); return { ...objective( refStats, await regionStats( img, regions, W, H ), regions ), img }; };
	const initial = defs.map( d => d.initial ?? ( d.mix ? 0.5 : base[ d.key ?? d.name ] ) );
	const res = await fit( initial, defs, evaluate, { maxEvaluations: budget, maxIterations: 20, minImprovement: 1e-5, plateauIterations: 3, oscillationFlips: 2 } );
	const before = await evaluate( initial ), after = await evaluate( res.parameters );
	await writeFile( path.join( args.out, 'before.png' ), before.img );
	await writeFile( path.join( args.out, 'after.png' ), after.img );
	const drop = ( { img, ...r } ) => r;
	await writeFile( path.join( args.out, 'fit.json' ), JSON.stringify( { preset, initial: lightOf( defs, initial ), fitted: lightOf( defs, res.parameters ), status: res.status, evaluations: res.evaluations,
		lossBefore: before.loss, lossAfter: after.loss, before: drop( before ).regions, after: drop( after ).regions, history: res.history }, null, 1 ) );
	// a sheet: the reference, before, after, side by side, the regions outlined
	const svg = Buffer.from( `<svg xmlns="http://www.w3.org/2000/svg" width="${ W }" height="${ H }">${ Object.entries( regions ).flatMap( ( [ n, r ] ) => r.rects.map( ( [ x0, y0, x1, y1 ] ) => `<rect x="${ x0 }" y="${ y0 }" width="${ x1 - x0 }" height="${ y1 - y0 }" fill="none" stroke="#00e0ff" stroke-width="2"/>` ) ).join( '' ) }</svg>` );
	const tile = async img => sharp( await sharp( img ).resize( W, H, { fit: 'fill' } ).composite( [ { input: svg } ] ).png().toBuffer() ).toBuffer();
	await sharp( { create: { width: 3 * W, height: H, channels: 3, background: '#ffffff' } } )
		.composite( [ { input: await tile( await readFile( args.reference ) ), left: 0, top: 0 }, { input: await tile( before.img ), left: W, top: 0 }, { input: await tile( after.img ), left: 2 * W, top: 0 } ] )
		.png().toFile( path.join( args.out, 'sheet.png' ) );
	console.log( `${ res.status }: loss ${ before.loss.toFixed( 5 ) } -> ${ after.loss.toFixed( 5 ) } in ${ res.evaluations } renders`, JSON.stringify( lightOf( defs, res.parameters ) ) );

} finally { await browser.close(); }
