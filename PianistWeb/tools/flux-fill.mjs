#!/usr/bin/env node
// A rendered frame repainted by FLUX.1-Fill-dev-OneReward (mask-guided inpainting) on the render box: the
// piano and its bench kept exactly as rendered, the rest made a photograph (or, --repaint piano, the other
// way round). The mask is the frame's own silhouette, rendered with ?mask=1 (src/main.js drawMask):
//
//   node tools/render-video.mjs public/scripts/berlinhall-intro.yaml --query "style=grand-black" --fps 4 --from 4.5 --to 4.75 \
//        --size 720x1440 --hq --no-audio --watermark off --frames /tmp/f
//   node tools/render-video.mjs public/scripts/berlinhall-intro.yaml --query "style=grand-black&mask=1" --fps 4 --from 4.5 --to 4.75 \
//        --size 720x1440 --ss 1 --no-audio --watermark off --frames /tmp/m
//   ssh -N -L 8317:127.0.0.1:8317 196_2-camus-nested &        (the server: ~/work/OneReward/server.py there)
//   node tools/flux-fill.mjs --image /tmp/f/00018.png --mask /tmp/m/00018.png --out photo.png --prompt "…"
//
// --repaint rest|piano: what is repainted (default rest: everything but the piano and bench). --grow px: the
// repainted region grown by px (negative: shrunk) before it is sent, so the model's seam falls in the
// region it paints. --feather px: the soft edge the result is blended back into the frame with: outside the
// repainted region the frame's own pixels, untouched. --strength s (default 0.85): 1 paints the region from
// noise (the composition reinvented); less keeps it nearer the frame. --steps (50) --cfg (true CFG, 4)
// --seed (0) --mp (megapixels the model is run at, default 1.6; the result scaled back to the frame's
// size) --url (http://127.0.0.1:8317). --save-mask: also the mask as sent, next to the output. --no-raw: without
// the model's own unblended image (<out>-raw).

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire( import.meta.url );
const sharp = require( 'sharp' );

const opt = { repaint: 'rest', grow: 6, feather: 4, strength: 0.85, steps: 50, cfg: 4, seed: 0, mp: 1.6, url: 'http://127.0.0.1:8317', negative: 'cgi, 3d render, cartoon, illustration, plastic, blurry, text, watermark', saveMask: false, raw: true };
const argv = process.argv.slice( 2 );
for ( let i = 0; i < argv.length; ++ i ) {

	const a = argv[ i ], val = () => argv[ ++ i ];
	switch ( a ) {

		case '--image': opt.image = val(); break;
		case '--mask': opt.mask = val(); break;
		case '--out': opt.out = val(); break;
		case '--prompt': opt.prompt = val(); break;
		case '--negative': opt.negative = val(); break;
		case '--repaint': opt.repaint = val(); break;
		case '--grow': opt.grow = Number( val() ); break;
		case '--feather': opt.feather = Number( val() ); break;
		case '--strength': opt.strength = Number( val() ); break;
		case '--steps': opt.steps = Number( val() ); break;
		case '--cfg': opt.cfg = Number( val() ); break;
		case '--seed': opt.seed = Number( val() ); break;
		case '--mp': opt.mp = Number( val() ); break;
		case '--url': opt.url = val(); break;
		case '--save-mask': opt.saveMask = true; break;
		case '--no-raw': opt.raw = false; break;
		default: throw new Error( `unknown argument ${ a }` );

	}

}
if ( ! opt.image || ! opt.mask || ! opt.out || ! opt.prompt ) throw new Error( 'need --image, --mask, --out and --prompt' );
if ( opt.repaint !== 'rest' && opt.repaint !== 'piano' ) throw new Error( '--repaint rest|piano' );

const { width: W, height: H } = await sharp( opt.image ).metadata();

// the mask: white where repainted, at the frame's size (the silhouette thresholded, inverted for 'rest')
let m = await sharp( opt.mask ).resize( W, H, { fit: 'fill' } ).greyscale().threshold( 128 ).extractChannel( 0 ).raw().toBuffer();
if ( opt.repaint === 'rest' ) for ( let i = 0; i < m.length; ++ i ) m[ i ] = 255 - m[ i ];

/** The white region grown (r > 0) or shrunk (r < 0) by |r| px: a blur, thresholded low or high. */
async function grow( buf, r ) {

	if ( ! r ) return buf;
	const b = await sharp( buf, { raw: { width: W, height: H, channels: 1 } } ).blur( Math.abs( r ) / 2 + 0.3 ).extractChannel( 0 ).raw().toBuffer();
	const t = r > 0 ? 8 : 247;
	for ( let i = 0; i < b.length; ++ i ) b[ i ] = b[ i ] > t ? 255 : 0;
	return b;

}
const m0 = m;		// (the blend's: its soft edge then lies inside the grown band the model painted)
m = await grow( m, opt.grow );

// the model's size: about opt.mp megapixels, both sides multiples of 16
const k = Math.min( 1, Math.sqrt( opt.mp * 1e6 / ( W * H ) ) ), w = Math.round( W * k / 16 ) * 16, h = Math.round( H * k / 16 ) * 16;
const png = buf => buf.toString( 'base64' );
const image = await sharp( opt.image ).removeAlpha().resize( w, h, { fit: 'fill' } ).png().toBuffer();
const mask = await sharp( m, { raw: { width: W, height: H, channels: 1 } } ).resize( w, h, { fit: 'fill' } ).png().toBuffer();
if ( opt.saveMask ) await sharp( m, { raw: { width: W, height: H, channels: 1 } } ).png().toFile( opt.out.replace( /(\.\w+)?$/, '-mask.png' ) );

console.log( `${ W }x${ H } -> model ${ w }x${ h }, repaint ${ opt.repaint }, strength ${ opt.strength }, ${ opt.steps } steps, cfg ${ opt.cfg }, seed ${ opt.seed }` );
const t0 = Date.now();
const res = await fetch( `${ opt.url }/inpaint`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify( { image: png( image ), mask: png( mask ), prompt: opt.prompt, negative_prompt: opt.negative, steps: opt.steps, true_cfg: opt.cfg, guidance_scale: 1.0, strength: opt.strength, seed: opt.seed, width: w, height: h } ),
	signal: AbortSignal.timeout( 1800000 ) } );
const body = await res.json().catch( () => ( {} ) );
if ( ! res.ok || ! body.image ) throw new Error( `HTTP ${ res.status } ${ JSON.stringify( body ).slice( 0, 300 ) }` );
console.log( `painted in ${ ( ( Date.now() - t0 ) / 1000 ).toFixed( 1 ) } s` );

// blended back: the painted image where the (feathered) mask is white, the frame's own pixels elsewhere
const painted = await sharp( Buffer.from( body.image, 'base64' ) ).resize( W, H, { fit: 'fill', kernel: 'lanczos3' } ).removeAlpha().raw().toBuffer();
const frame = await sharp( opt.image ).removeAlpha().raw().toBuffer();
const soft = opt.feather > 0 ? await sharp( m0, { raw: { width: W, height: H, channels: 1 } } ).blur( opt.feather / 2 + 0.3 ).extractChannel( 0 ).raw().toBuffer() : m0;
const out = Buffer.alloc( W * H * 3 );
for ( let i = 0; i < W * H; ++ i ) {

	const a = soft[ i ] / 255;
	for ( let c = 0; c < 3; ++ c ) out[ 3 * i + c ] = Math.round( frame[ 3 * i + c ] * ( 1 - a ) + painted[ 3 * i + c ] * a );

}
fs.mkdirSync( path.dirname( path.resolve( opt.out ) ), { recursive: true } );
await sharp( out, { raw: { width: W, height: H, channels: 3 } } ).toFile( opt.out );
if ( opt.raw ) await sharp( painted, { raw: { width: W, height: H, channels: 3 } } ).toFile( opt.out.replace( /(\.\w+)?$/, '-raw$1' ) );
console.log( `wrote ${ opt.out }${ opt.raw ? ' (and the unblended -raw)' : '' }` );
