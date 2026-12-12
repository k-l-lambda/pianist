#!/usr/bin/env node
// Every shot of a scene script's photograph set (tools/intro-photos.mjs and its shots.json) repainted by
// FLUX Fill on the piano's mask: for each shot the frame and its mask (src/main.js drawMask, ?mask=1) are
// rendered at the shot's own time — one run each, from the same start, so the handheld camera is the same
// in both — and the piano and bench are kept as rendered while the rest becomes a photograph.
//
//   node tools/intro-maskfill.mjs [--shots <photoreal/shots.json>] [--script public/scripts/berlinhall-intro.yaml]
//        [--query "style=grand-black"] [--size 1080x2160] [--out <dir>] [--only slug,slug] [--force]
//        [--repaint rest|piano] [--strength 0.85] [--steps 50] [--seed 0] [--mp 1.6] [--url http://127.0.0.1:8317]
//        [--stills <dir>] [--no-raw]
//
// Needs the FLUX server (196_2: ~/work/OneReward/start.sh) behind an ssh tunnel on --url, and
// PLAYWRIGHT_CORE for the renders. Per shot, <out>/ holds <slug>.png (the frame with the painted rest),
// <slug>-scene.png (the frame), <slug>-mask.png (the mask) and <slug>-raw.png (the model's own image).
// <slug>-compare.jpg: the frame and the result side by side. --stills <dir>: the frames and masks taken from an
// earlier run's <slug>-scene.png / <slug>-mask.png there, not rendered again (another strength or seed on the
// same stills). --no-raw: no <slug>-raw.png. An existing <slug>.png is kept (--force for a new one).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const sharp = createRequire( import.meta.url )( 'sharp' );

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const opt = { shots: null, script: 'public/scripts/berlinhall-intro.yaml', query: 'style=grand-black', size: '1080x2160', out: null, stills: null, only: null, force: false, raw: true };
const flux = { repaint: 'rest', strength: 0.85, steps: 50, seed: 0, mp: 1.6, url: 'http://127.0.0.1:8317' };
const argv = process.argv.slice( 2 );
for ( let i = 0; i < argv.length; ++ i ) {

	const a = argv[ i ], val = () => argv[ ++ i ];
	if ( a === '--shots' ) opt.shots = val();
	else if ( a === '--script' ) opt.script = val();
	else if ( a === '--query' ) opt.query = val();
	else if ( a === '--size' ) opt.size = val();
	else if ( a === '--out' ) opt.out = val();
	else if ( a === '--only' ) opt.only = val().split( ',' ).map( s => s.trim() );
	else if ( a === '--force' ) opt.force = true;
	else if ( a === '--stills' ) opt.stills = val();
	else if ( a === '--no-raw' ) opt.raw = false;
	else if ( a === '--repaint' ) flux.repaint = val();
	else if ( a === '--strength' ) flux.strength = Number( val() );
	else if ( a === '--steps' ) flux.steps = Number( val() );
	else if ( a === '--seed' ) flux.seed = Number( val() );
	else if ( a === '--mp' ) flux.mp = Number( val() );
	else if ( a === '--url' ) flux.url = val();
	else throw new Error( `unknown argument ${ a }` );

}
opt.shots ??= path.join( root, '..', 'Footages.local', 'render', 'berlinhall-intro', 'photoreal', 'shots.json' );
opt.out ??= path.join( path.dirname( opt.shots ), 'mask-fill' );
fs.mkdirSync( opt.out, { recursive: true } );

const shots = JSON.parse( fs.readFileSync( opt.shots, 'utf8' ) ).shots;

/** Run a command, its output streamed; resolves when it exits 0. */
function run( cmd, args ) {

	return new Promise( ( resolve, reject ) => {

		const p = spawn( cmd, args, { cwd: root, stdio: [ 'ignore', 'inherit', 'inherit' ] } );
		p.on( 'exit', code => code === 0 ? resolve() : reject( new Error( `${ cmd } exited ${ code }` ) ) );

	} );

}

/** The frame and the result side by side (each 720 px tall), labelled. */
async function compare( scene, result, to, note ) {

	const h = 1440, { width, height } = await sharp( scene ).metadata(), w = Math.round( width * h / height ), bar = 64, gap = 16;
	const label = ( text, x ) => `<text x="${ x }" y="44" font-family="Noto Sans CJK SC, sans-serif" font-size="32" fill="#eee">${ text }</text>`;
	const svg = Buffer.from( `<svg width="${ 2 * w + gap }" height="${ bar }" xmlns="http://www.w3.org/2000/svg">${ label( '原渲染', 20 ) }${ label( `mask edit · ${ note }`, w + gap + 20 ) }</svg>` );
	await sharp( { create: { width: 2 * w + gap, height: h + bar, channels: 3, background: '#111' } } ).composite( [
		{ input: svg, left: 0, top: 0 },
		{ input: await sharp( scene ).resize( w, h ).toBuffer(), left: 0, top: bar },
		{ input: await sharp( result ).resize( w, h ).toBuffer(), left: w + gap, top: bar },
	] ).jpeg( { quality: 90 } ).toFile( to );

}

const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'maskfill-' ) );

try {

	for ( const [ slug, shot ] of Object.entries( shots ) ) {

		if ( opt.only && ! opt.only.includes( slug ) ) continue;
		const out = path.join( opt.out, `${ slug }.png` );
		if ( fs.existsSync( out ) && ! opt.force ) { console.log( `${ slug }: kept` ); continue; }
		const from = shot.time, to = ( shot.time + 0.25 ).toFixed( 2 );
		console.log( `\n${ slug } (${ shot.frame }, ${ from } s)` );
		const still = kind => path.join( opt.out, `${ slug }-${ kind }.png` );
		const reuse = kind => opt.stills && path.join( opt.stills, `${ slug }-${ kind }.png` );
		for ( const kind of [ 'scene', 'mask' ] ) {

			if ( reuse( kind ) && fs.existsSync( reuse( kind ) ) ) { if ( path.resolve( reuse( kind ) ) !== path.resolve( still( kind ) ) ) fs.copyFileSync( reuse( kind ), still( kind ) ); continue; }
			// the frame and its mask: each its own run from the shot's time (the same camera path either way)
			const frames = path.join( tmp, `${ slug }-${ kind }` ), query = kind === 'mask' ? `${ opt.query }&mask=1` : opt.query;
			await run( 'node', [ 'tools/render-video.mjs', opt.script, '--query', query, '--fps', '4', '--from', String( from ), '--to', String( to ),
				'--size', opt.size, '--ss', '2', '--hq', '--no-audio', '--watermark', 'off', '--frames', frames, '--out', path.join( tmp, `${ slug }-${ kind }.mp4` ) ] );
			if ( ! fs.existsSync( path.join( frames, `${ shot.frame }.png` ) ) ) throw new Error( `${ slug }: no ${ kind } frame ${ shot.frame }` );
			fs.copyFileSync( path.join( frames, `${ shot.frame }.png` ), still( kind ) );		// (kept with the result)

		}
		await run( 'node', [ 'tools/flux-fill.mjs', '--image', still( 'scene' ), '--mask', still( 'mask' ), ...( opt.raw ? [] : [ '--no-raw' ] ),
			'--out', out, '--prompt', shot.prompt, '--repaint', flux.repaint, '--strength', String( flux.strength ), '--steps', String( flux.steps ),
			'--seed', String( flux.seed ), '--mp', String( flux.mp ), '--url', flux.url ] );
		await compare( still( 'scene' ), out, path.join( opt.out, `${ slug }-compare.jpg` ), `strength ${ flux.strength }` );

	}

} finally {

	fs.rmSync( tmp, { recursive: true, force: true } );

}

console.log( `\n${ opt.out }` );
