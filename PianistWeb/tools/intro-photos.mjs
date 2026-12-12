#!/usr/bin/env node
// A scene script's stills repainted as photographs (seedream, image to image): the frame of a small
// paragraph of the script, rendered by tools/render-video.mjs --frames, is given as the reference, and
// the model keeps its composition — camera position, framing, field of view, every object in its
// place — and changes only the look: real materials, real light, the noise of a phone's sensor. One
// photo per shot, kept as sources together with the frame it came from and the prompt (shots.json).
//
//   node tools/render-video.mjs <script.yaml> --query "style=…" --fps 4 --from 0 --to 30 \
//        --size 1080x2160 --ss 2 --hq --no-audio --watermark off --frames <frames dir>
//   node tools/intro-photos.mjs berlinhall-intro --frames <frames dir> --out <dir> [--only slug,slug] [--force]
//
// The stills are 1:2 portrait (a phone held upright); seedream wants 3.69 MP or more, so 1440x2880.
// An existing photo is kept (a paid call; --force for a new one). POSTs 3 s apart.

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire( import.meta.url );
const sharp = require( 'sharp' );

const SIZE = '1440x2880';
const MODEL = process.env.SEEDREAM_MODEL ?? 'doubao-seedream-5-5-261028';

// The proxy's current seedream route: /v1/images/generations (the /v3/<model> route tools/bust-gen.mjs
// still posts to answers 404 "route not found"; seedream-5.0-lite itself is no longer on any route).
/** A photo (seedream); `ref`: the reference image's bytes (image to image); `size`: WxH. */
async function generate( text, ref, size = SIZE ) {

	const base = ( process.env.CLAUDE_BASE_URL ?? 'https://apiproxy.paigod.work' ).replace( /\/+$/, '' ), key = process.env.PAIGOD_API_KEY;
	if ( ! key ) throw new Error( 'PAIGOD_API_KEY not set' );
	const res = await fetch( `${ base }/v1/images/generations`, { method: 'POST', headers: { Authorization: `Bearer ${ key }`, 'Content-Type': 'application/json' },
		body: JSON.stringify( { model: MODEL, prompt: text, size, watermark: false, ...( ref ? { image: [ 'data:image/jpeg;base64,' + ref.toString( 'base64' ) ] } : {} ) } ), signal: AbortSignal.timeout( 300000 ) } );
	const body = await res.json().catch( () => ( {} ) ), urls = ( body.data ?? [] ).map( d => d.url ?? d ).concat( body.images ?? body.image_urls ?? [] );
	if ( ! res.ok || ! urls.length ) throw new Error( `HTTP ${ res.status } ${ JSON.stringify( body ).slice( 0, 300 ) }` );
	return Buffer.from( await ( await fetch( urls[ 0 ], { signal: AbortSignal.timeout( 300000 ) } ) ).arrayBuffer() );

}

// The look the model has to keep out of, shared by every shot: a rendered room dressed in real
// materials. The reference stands for the composition; all of this only for the surface of it.
const STYLE = 'Repaint this exact view as a real photograph taken on a phone held upright, in the available light of a 19th-century German concert hall: ' +
	'the very same scene, the same camera position, framing, perspective and field of view, every object in the same place and the same size, nothing added, nothing moved, nothing removed, no people. ' +
	'Real materials with their true grain and sheen: veined marble with soft polished reflections, gilded and painted plaster with fine edges, cut crystal chandeliers with real refraction and sparkle, ' +
	'red wool and velvet upholstery with visible weave, dark polished wood and black piano lacquer with true reflections, a lit keyboard of ivory and ebony. ' +
	'Physically believable light: warm pools from the chandeliers and sconces, soft contact shadows, gentle light falloff into the corners, a slight bloom around bright highlights. ' +
	'The piano\'s screen reads as a softly glowing display. Natural colour, a little low-light sensor noise, slight softness at the frame\'s edges. ' +
	'Photoreal, not a rendering: no CGI smoothness, no flat or faceted surfaces, no cartoon shading, no text, no watermark.';

// [ slug, the frame of <frames>/ (fps 4: its time is its number / 4 s), the view, what it holds ]
export const SHOTS = {

	'berlinhall-intro': [
		[ '01-corridor-door-ajar', '00006', 'the corridor behind the stage-right door, the door swung part way open',	// 1.50 s
			'a tall panelled wooden door standing open at the right of the frame, its brass lever handle catching the light, the hall beyond seen through the opening: a black concert grand in a wide pool of warm light on the stage, gilded balconies, plaster busts and a chandelier above, the corridor\'s dark carpet and skirting below' ],
		[ '02-door-open-hall-beyond', '00008', 'the doorway standing open onto the dark hall',	// 2.00 s
			'a black concert grand piano far beyond in a pool of warm spotlight on the stage, a dark bench before it, the hall\'s dim balconies, columns and plaster busts around, the door\'s jamb at the right' ],
		[ '03-house-lights-up', '00018', 'the piano on the stage, the house lights coming up',	// 4.50 s
			'a black concert grand with its open lid catching the light, a tufted black leather bench before it, the screen lit, marble walls behind with a stage door, gilded candelabra sconces and an oval-framed white plaster relief above, a balcony above' ],
		[ '04-piano-zoom', '00022', 'the piano closer, from the terrace',						// 5.50 s
			'the black lacquered case with its keyboard of white and black keys, the open lid above, the tufted leather bench on the marble floor, behind it a marble wall with a painted door, two gilded candelabra sconces and an oval-framed plaster relief' ],
		[ '05-organ-and-choir', '00036', 'the organ and the choir behind the stage',			// 9.00 s
			'the tall white organ case with its silver pipes and gilded carved ornament, marble columns and a heavy dark curtain beside it, a white plaster balustrade with relief panels, the stage\'s shallow riser steps below' ],
		[ '06-hall-from-the-stage', '00040', 'the whole hall seen from the stage',				// 10.00 s
			'the coffered ceiling with painted and gilded panels, three great cut-crystal chandeliers on gilded chains, two tiers of balconies with ornate plaster balustrades and gilded crests, rows of red upholstered seats and the marble floor' ],
		[ '07-hall-over-the-stalls', '00044', 'the hall from the stage\'s edge, over the stalls',	// 11.00 s
			'a huge chandelier of crystal and candles hanging over the hall, a balcony tier with white statues along its top, columns and a dark curtain at the far end, rows of red seats, the marble floor with its brass grilles and star medallions, plaster busts in oval frames on the walls' ],
		[ '08-arriving-at-the-keyboard', '00055', 'the piano up close, arriving at the keyboard',	// 13.75 s
			'the black case from its left front, the keyboard of white and black keys, the open lid rising past the top of the frame, the tufted leather bench behind the keys, a lit screen above the keyboard, the hall\'s balconies and tall windows behind' ],
		[ '09-leaning-in-keys', '00060', 'leaning in beside the bench: the screen and the keys',	// 15.00 s
			'the keyboard in sharp detail across the middle of the frame, the dark screen above it lit with a soft green glow, the black lacquered cheek and the underside of the open lid, the corner of the tufted leather bench below, the hall out of focus behind' ],
		[ '10-organ-again', '00064', 'back out, a look left at the organ and the choir',			// 16.00 s
			'the white organ case with tall silver pipes, gilded carved ornament above them, marble columns and a heavy dark curtain, the white plaster balustrade with its relief panels across the frame' ],
		[ '11-ceiling-chandeliers', '00074', 'up at the ceiling and the chandeliers',			// 18.50 s
			'the coffered ceiling with painted panels in their gilded frames and rosettes, three cut-crystal chandeliers hanging in a row, their many candles and drops bright against the ivory and red panels' ],
		[ '12-over-the-stalls', '00080', 'out over the stalls',									// 20.00 s
			'rows of red upholstered seats with pale wooden frames on the marble floor with its medallions, the coffered ceiling and chandeliers above, a balcony with statues at the right' ],
		[ '13-back-to-the-piano', '00084', 'back to the piano',									// 21.00 s
			'the piano\'s keyboard and its dark lid from close, the screen above the keys a dark grey panel with only an indistinct soft glow on it, nothing readable, nothing written, the tufted leather bench below, the marble floor with its brass grille, a marble wall and balconies behind' ],
		[ '14-onto-the-back-of-the-stage', '00112', 'walking on to the back of the stage, over the hall',	// 28.00 s
			'the rows of red seats and their aisles seen from the stage, marble doorways with plaster busts in oval frames above them, two tiers of balconies, the coffered ceiling with chandeliers' ],
		[ '15-look-up-ish', '00119', 'the hall, the phone turning up',							// 29.75 s
			'the hall from the stage\'s edge: the piano\'s raised black lid and lit screen at the right, rows of red seats, marble doorways and busts, the chandeliers and the coffered ceiling above' ],
	],

};

// ---- arguments ----
const argv = process.argv.slice( 2 );
const opt = { script: null, frames: null, out: null, only: null, force: false };
for ( let i = 0; i < argv.length; ++ i ) {

	const a = argv[ i ], val = () => {

		if ( i + 1 >= argv.length ) throw new Error( `${ a }: missing value` );
		return argv[ ++ i ];

	};
	if ( a === '--frames' ) opt.frames = val();
	else if ( a === '--out' ) opt.out = val();
	else if ( a === '--only' ) opt.only = val().split( ',' ).map( s => s.trim() );
	else if ( a === '--force' ) opt.force = true;
	else if ( a.startsWith( '-' ) ) throw new Error( `unknown option ${ a }` );
	else opt.script = a;

}
if ( ! opt.script || ! SHOTS[ opt.script ] ) throw new Error( `usage: node tools/intro-photos.mjs <${ Object.keys( SHOTS ).join( '|' ) }> --frames <dir> --out <dir> [--only slug,…] [--force]` );
if ( ! opt.frames ) throw new Error( 'needs --frames: the directory tools/render-video.mjs --frames wrote' );
if ( ! opt.out ) throw new Error( 'needs --out: where the photographs are kept' );
fs.mkdirSync( opt.out, { recursive: true } );

const prompts = path.join( opt.out, 'shots.json' );
const meta = fs.existsSync( prompts ) ? JSON.parse( fs.readFileSync( prompts, 'utf8' ) ) : { script: opt.script, model: MODEL, size: SIZE, style: STYLE, shots: {} };
const fps = 4;

for ( const [ slug, frame, view, holds ] of SHOTS[ opt.script ] ) {

	if ( opt.only && ! opt.only.includes( slug ) ) continue;
	const photo = path.join( opt.out, `${ slug }.jpg` );
	if ( fs.existsSync( photo ) && ! opt.force ) { console.log( `${ slug }: kept` ); continue; }
	const src = path.join( opt.frames, `${ frame }.png` );
	if ( ! fs.existsSync( src ) ) { console.log( `${ slug }: no frame ${ src }` ); continue; }

	// the reference: the frame as a JPEG (the API takes JPEG bytes)
	const ref = await sharp( src ).jpeg( { quality: 94 } ).toBuffer();
	const text = `Photograph of ${ view } as in the reference image, and of the very same view: ${ holds }. ${ STYLE }`;
	const t = ( parseInt( frame, 10 ) / fps ).toFixed( 2 );
	process.stdout.write( `${ slug } (${ frame }, ${ t } s)…` );
	for ( let attempt = 1; ; ++ attempt ) {

		try {

			const jpg = await generate( text, ref, SIZE );
			fs.writeFileSync( photo, jpg );
			await sharp( src ).jpeg( { quality: 92 } ).toFile( path.join( opt.out, `${ slug }-scene.jpg` ) );
			meta.shots[ slug ] = { frame, time: Number( t ), view, prompt: text, size: SIZE, generated: new Date().toISOString() };
			fs.writeFileSync( prompts, JSON.stringify( meta, null, '\t' ) + '\n' );
			console.log( ` ${ ( jpg.length / 1024 ).toFixed( 0 ) } kB` );
			break;

		} catch ( err ) {

			if ( attempt >= 2 ) throw err;
			console.log( ` ${ err.message.slice( 0, 160 ) }: retried` );
			await new Promise( r => setTimeout( r, 5000 ) );

		}

	}
	await new Promise( r => setTimeout( r, 3000 ) );

}

console.log( `${ Object.keys( meta.shots ).length } shot(s) in ${ opt.out }` );
