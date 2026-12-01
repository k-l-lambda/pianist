#!/usr/bin/env node
/**
 * Screenshots of one procedural ornament in the studio of tools/ornament-preview (the dev server must run):
 *   node tools/ornament-shot.mjs <name> <out prefix> [views json] [--url http://127.0.0.1:5187/] [--size 900]
 * views: [ { name, az, el, fov, dist, y } ] (default: front, the close-up's (from its front right, az 30), left, top).
 * Prints each view's info (size in m, triangles, materials, errors). Needs playwright-core (PLAYWRIGHT_CORE) and the GPU.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire( import.meta.url );
const { chromium } = require( process.env.PLAYWRIGHT_CORE ?? '/tmp/pianist-tools/node_modules/playwright-core' );
const argv = process.argv.slice( 2 ), opt = { url: 'http://127.0.0.1:5187/', size: 900 }, pos = [];
for ( let i = 0; i < argv.length; ++ i ) { if ( argv[ i ] === '--url' ) opt.url = argv[ ++ i ]; else if ( argv[ i ] === '--size' ) opt.size = Number( argv[ ++ i ] ); else pos.push( argv[ i ] ); }
const [ name, out, viewsJson ] = pos;
if ( ! name || ! out ) throw new Error( 'usage: node tools/ornament-shot.mjs <name> <out prefix> [views json]' );
const views = viewsJson ? JSON.parse( viewsJson ) : [ { name: 'front', az: 0, el: 4 }, { name: 'ref', az: 30, el: 2 }, { name: 'left', az: - 70, el: 8 }, { name: 'top', az: 0, el: 60 } ];
const browser = await chromium.launch( { executablePath: process.env.CHROME ?? path.join( process.env.HOME, '.cache/ms-playwright/chromium-1208/chrome-linux64/chrome' ), headless: true,
	env: { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: process.env.EGL_JSON ?? '/tmp/pianist-tools/nvidia_egl.json' }, args: [ '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist' ] } );
try {

	const page = await browser.newPage( { viewport: { width: opt.size, height: opt.size } } );
	page.on( 'pageerror', e => console.log( 'PAGEERR', e.message ) );
	page.on( 'console', m => { if ( m.type() === 'error' ) console.log( 'CONSOLE', m.text().slice( 0, 300 ) ); } );
	for ( const v of views ) {

		const qs = new URLSearchParams( { o: name, ...Object.fromEntries( Object.entries( v ).filter( ( [ k ] ) => k !== 'name' ).map( ( [ k, x ] ) => [ k, String( x ) ] ) ) } );
		await page.goto( `${ opt.url.replace( /\/$/, '' ) }/tools/ornament-preview/index.html?${ qs }`, { waitUntil: 'domcontentloaded' } );
		await page.waitForFunction( () => window.__ready, null, { timeout: 120000 } );
		const info = await page.evaluate( () => window.__info );
		const file = `${ out }-${ v.name ?? 'view' }.png`;
		await page.screenshot( { path: file } );
		console.log( file, JSON.stringify( info ) );

	}

} finally { await browser.close(); }
