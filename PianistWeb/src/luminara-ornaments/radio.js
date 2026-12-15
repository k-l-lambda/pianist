/**
 * radio: a retro table radio on two stacked books, as the close-up 22a45a68 (its right panel's cabinet top, left;
 * an img2threejs pass: Footages.local/render/luminara-ornaments-1201/radio/inventory.md). A cream satin body
 * (rounded box), a horizontal-slat grille over its left part, a round dial at its right (a champagne-brass bezel,
 * an ivory face with fine lines, a fluted gold rosette at its centre), a thin line framing the front, a brass hairline across the face, brass buttons under the
 * dial, four dark-brass feet; under it a grey-blue and a white book, silvery satin covers, spines to the front lettered in small serif type.
 * Its base on y 0 (the lower book's bottom), centred in x and z, its front +z.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { phys } from './common.js';

/** The dial's face: an ivory disc, a fine ring, four radial lines, ticks, a cross hair (sRGB canvas). */
function dialTexture() {

	const N = 512, c = document.createElement( 'canvas' ); c.width = c.height = N;
	const g = c.getContext( '2d' ), m = N / 2;
	g.fillStyle = '#f2ede6'; g.fillRect( 0, 0, N, N );
	const grad = g.createRadialGradient( m, m, 0, m, m, m ); grad.addColorStop( 0, 'rgba(255,255,255,0.35)' ); grad.addColorStop( 1, 'rgba(200,190,175,0.25)' );
	g.fillStyle = grad; g.fillRect( 0, 0, N, N );
	g.strokeStyle = 'rgba(176,150,105,0.75)'; g.lineWidth = 3;
	for ( let k = 0; k < 4; ++ k ) { const a = Math.PI / 4 + k * Math.PI / 2; g.beginPath(); g.moveTo( m + Math.cos( a ) * 60, m + Math.sin( a ) * 60 ); g.lineTo( m + Math.cos( a ) * 230, m + Math.sin( a ) * 230 ); g.stroke(); }
	g.lineWidth = 2; g.strokeStyle = 'rgba(176,150,105,0.6)';
	g.beginPath(); g.moveTo( 20, m ); g.lineTo( N - 20, m ); g.stroke();
	g.beginPath(); g.arc( m, m, 200, 0, 2 * Math.PI ); g.stroke();
	g.fillStyle = 'rgba(150,125,90,0.8)';
	for ( let k = 0; k < 12; ++ k ) { const a = k * Math.PI / 6; g.beginPath(); g.arc( m + Math.cos( a ) * 175, m + Math.sin( a ) * 175, k % 3 ? 3 : 5, 0, 2 * Math.PI ); g.fill(); }
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

/** A book's spine: its cover colour, a title and a publisher's mark in small letter-spaced serif type (sRGB canvas). */
function spineTexture( base, ink, words ) {

	const W = 2048, H = 180, c = document.createElement( 'canvas' ); c.width = W; c.height = H;		// (≈ the spine's aspect, 0.5 × 0.044 m)
	const g = c.getContext( '2d' );
	g.fillStyle = base; g.fillRect( 0, 0, W, H );
	const sheen = g.createLinearGradient( 0, 0, 0, H ); sheen.addColorStop( 0, 'rgba(255,255,255,0.18)' ); sheen.addColorStop( 0.5, 'rgba(255,255,255,0)' ); sheen.addColorStop( 1, 'rgba(0,0,0,0.08)' );
	g.fillStyle = sheen; g.fillRect( 0, 0, W, H );
	g.fillStyle = ink; g.textBaseline = 'middle';
	g.font = '500 56px "Times New Roman", Georgia, serif'; g.letterSpacing = '9px';
	g.fillText( words[ 0 ], 60, H * 0.52 );
	const subtitleX = 140 + g.measureText( words[ 0 ] ).width;
	g.font = '400 40px "Times New Roman", Georgia, serif'; g.letterSpacing = '6px';
	g.globalAlpha = 0.85; g.fillText( words[ 1 ], subtitleX, H * 0.54 );
	g.globalAlpha = 1; g.font = '600 64px "Times New Roman", Georgia, serif'; g.letterSpacing = '0px';
	g.fillText( words[ 2 ], W * 0.79, H * 0.52 );
	g.font = '400 34px "Times New Roman", Georgia, serif'; g.letterSpacing = '4px';
	g.fillText( words[ 3 ], W * 0.86, H * 0.54 );
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
	return t;

}

/** The dial's centre: a gold rosette (eight raised petals round a domed boss, Ø 29 mm), round +z, its back on z 0. */
function rosette( brass ) {

	const g = new THREE.Group();
	// (its petals: the outline's radius waving eight times round, deeper towards the rim, so they read at a shelf's distance)
	const petal = q => 1 + 0.16 * Math.cos( 8 * q );
	const prof = [ [ 0.3, 0.0085 ], [ 0.5, 0.008 ], [ 0.7, 0.0068 ], [ 0.88, 0.0048 ], [ 1.0, 0.0022 ], [ 1.0, 0 ] ], seg = 96, P = [], I = [];
	prof.forEach( ( [ r, z ] ) => { for ( let i = 0; i < seg; ++ i ) { const q = 2 * Math.PI * i / seg, k = 1 + ( petal( q ) - 1 ) * r; P.push( 0.0125 * r * k * Math.cos( q ), 0.0125 * r * k * Math.sin( q ), z ); } } );
	for ( let j = 0; j < prof.length - 1; ++ j ) for ( let i = 0; i < seg; ++ i ) { const a = j * seg + i, b = j * seg + ( i + 1 ) % seg; I.push( a, b + seg, b, a, a + seg, b + seg ); }
	const geo = new THREE.BufferGeometry(); geo.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); geo.setIndex( I ); geo.computeVertexNormals();
	g.add( new THREE.Mesh( geo, brass ) );
	g.add( new THREE.Mesh( new THREE.SphereGeometry( 0.0048, 24, 12, 0, 2 * Math.PI, 0, Math.PI / 2 ).rotateX( Math.PI / 2 ).translate( 0, 0, 0.0075 ), brass ) );		// (the boss, domed)
	return g;

}

export function build() {

	const group = new THREE.Group();
	const mesh = ( geo, mat ) => { const o = new THREE.Mesh( geo, mat ); group.add( o ); return o; };
	const cream = phys( { color: '#f3ece0', roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.2 } );
	const recess = phys( { color: '#b3a48e', roughness: 0.75 } );		// (the slats' gaps: dark, as the close-up's)
	const brass = phys( { color: '#dbbb80', metalness: 1, roughness: 0.26 } );
	const footBrass = phys( { color: '#9c8460', metalness: 1, roughness: 0.4 } );
	const face = phys( { map: dialTexture(), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.05 } );
	// Paper signatures on the three exposed edges. The page blocks' box UVs run vertically on all three.
	const paper = new Uint8Array( 128 * 4 );
	for ( let i = 0; i < 128; ++ i ) {

		const v = i % 16 === 0 ? 155 : i % 4 === 0 ? 201 : 250;
		paper.set( [ v, v, v, 255 ], i * 4 );

	}
	const grain = new THREE.DataTexture( paper, 1, 128 );
	grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.needsUpdate = true;
	const pages = phys( { color: '#f5ebda', roughness: 0.85, map: grain } );
	const edge = phys( { color: '#d9c7a2', metalness: 0.6, roughness: 0.35 } );		// (the thin line framing the front)
	// the books: [ width, height, depth, cover, ink, x offset, z offset ], bottom up
	let y = 0;
	for ( const [ w, h, d, cover, ink, dx, dz, words ] of [ [ 0.5, 0.044, 0.3, '#d6d5d3', '#77736c', 0, 0, [ 'MAISON LUMIÈRE', 'interiors & light', 'R', 'éd.' ] ], [ 0.49, 0.04, 0.29, '#a9b0ba', '#e3c48a', - 0.004, 0.004, [ 'NOCTURNES', 'a quiet room in music', 'A', 'vol.' ] ] ] ) {

		const spine = phys( { map: spineTexture( cover, ink, words ), roughness: 0.38, metalness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.25 } );
		const coverM = phys( { color: cover, roughness: 0.4, metalness: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.3 } );
		const t = 0.0035, binding = 0.009, cy = y + h / 2;
		// The hard boards overhang the paper on both ends and at the back. The spine wraps
		// around the ends: project the lettering from the front so it appears only once.
		for ( const top of [ - 1, 1 ] ) mesh( new RoundedBoxGeometry( w, t, d - binding, 1, 0.001 )
			.translate( dx, cy + top * ( h - t ) / 2, dz - binding / 2 ), coverM );
		mesh( new THREE.BoxGeometry( w - 0.012, h - 2 * t, d - binding - 0.006 ).translate( dx, cy, dz - binding / 2 + 0.003 ), pages );
		const back = new RoundedBoxGeometry( w, h, binding, 2, 0.003 );
		const { uv, position } = back.attributes;
		for ( let i = 0; i < position.count; ++ i ) uv.setXY( i, 0.5 + position.getX( i ) / w, 0.5 + position.getY( i ) / h );
		mesh( back.translate( dx, cy, dz + ( d - binding ) / 2 ), spine );
		y += h;

	}
	// the radio: its body, on four feet, a little right on the books, its front just behind their spines; built at the
	// origin and scaled 1.12 (the close-up: its body 216 px wide over its books' 242)
	const radio = new THREE.Group(), RS = 1.12;
	const W = 0.41, H = 0.18, D = 0.17, foot = 0.009, x0 = 0, z0 = 0, yb = foot;
	const part = ( geo, mat ) => { const o = new THREE.Mesh( geo, mat ); radio.add( o ); return o; };
	part( new RoundedBoxGeometry( W, H, D, 4, 0.013 ).translate( x0, yb + H / 2, z0 ), cream );
	for ( const [ fx, fz ] of [ [ - 1, 1 ], [ 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ] ) part( new THREE.CylinderGeometry( 0.009, 0.0095, foot, 16 ).translate( x0 + fx * ( W / 2 - 0.04 ), foot / 2, z0 + fz * ( D / 2 - 0.03 ) ), footBrass );
	const zf = z0 + D / 2;		// (the front face)
	// the grille: a recessed panel, horizontal slats across it
	const gx0 = x0 - W / 2 + 0.016, gx1 = x0 - W / 2 + 0.016 + 0.255, gy0 = yb + 0.022, gy1 = yb + H - 0.02;
	part( new THREE.BoxGeometry( gx1 - gx0, gy1 - gy0, 0.003 ).translate( ( gx0 + gx1 ) / 2, ( gy0 + gy1 ) / 2, zf - 0.001 ), recess );
	const slats = [], n = 22, pitch = ( gy1 - gy0 ) / n;
	for ( let k = 0; k < n; ++ k ) slats.push( new RoundedBoxGeometry( gx1 - gx0 - 0.004, pitch * 0.5, 0.004, 1, 0.0012 ).translate( ( gx0 + gx1 ) / 2, gy0 + pitch * ( k + 0.5 ), zf + 0.0008 ) );
	part( mergeGeometries( slats ), cream );
	// the dial: an ivory face, a brass bezel, a gold centre knob, a hairline across, a dot above
	const dx = x0 + W / 2 - 0.075, dy = yb + H * 0.6, R = 0.047;
	part( new THREE.CircleGeometry( R - 0.004, 64 ).translate( dx, dy, zf + 0.002 ), face );
	part( new THREE.TorusGeometry( R, 0.0055, 12, 72 ).scale( 1, 1, 0.7 ).translate( dx, dy, zf + 0.0025 ), brass );
	part( new THREE.CylinderGeometry( R - 0.004, R - 0.004, 0.003, 64, 1, true ).rotateX( Math.PI / 2 ).translate( dx, dy, zf + 0.0005 ), brass );
	{ const r = rosette( brass ); r.position.set( dx, dy, zf + 0.0025 ); radio.add( r ); }
	part( new THREE.BoxGeometry( 0.115, 0.0012, 0.0012 ).translate( dx, dy, zf + 0.0009 ), brass );
	part( new THREE.CylinderGeometry( 0.0025, 0.0025, 0.002, 12 ).rotateX( Math.PI / 2 ).translate( dx, dy + R + 0.009, zf + 0.001 ), brass );
	// the buttons under the dial: a round one in a brass rim, pills and a small round either side
	const by = yb + 0.03;
	part( new THREE.TorusGeometry( 0.0105, 0.0022, 8, 36 ).translate( dx, by, zf + 0.0015 ), brass );
	part( new THREE.CylinderGeometry( 0.0085, 0.0085, 0.003, 32 ).rotateX( Math.PI / 2 ).translate( dx, by, zf + 0.0012 ), cream );
	part( new THREE.CylinderGeometry( 0.0045, 0.0045, 0.003, 24 ).rotateX( Math.PI / 2 ).translate( dx + 0.026, by, zf + 0.001 ), brass );
	for ( const [ ox, w ] of [ [ - 0.031, 0.016 ], [ 0.041, 0.01 ] ] ) part( new RoundedBoxGeometry( w, 0.0055, 0.003, 2, 0.0025 ).translate( dx + ox, by, zf + 0.0008 ), brass );
	// a thin line framing the front panel, a little in from its rounded edge
	{

		const ex = W / 2 - 0.008, ey = H / 2 - 0.008, t = 0.0012, z = zf + 0.0004, cy = yb + H / 2;
		for ( const [ w, h, x, yy ] of [ [ 2 * ex, t, 0, ey ], [ 2 * ex, t, 0, - ey ], [ t, 2 * ey, ex, 0 ], [ t, 2 * ey, - ex, 0 ] ] ) part( new THREE.BoxGeometry( w, h, 0.0008 ).translate( x0 + x, cy + yy, z ), edge );

	}
	// Allow for the projecting tuning knob as well as the body, keeping both inside the books' footprint.
	radio.scale.setScalar( RS ); radio.position.set( 0.012, y, 0.3 / 2 - ( z0 + D / 2 ) * RS - 0.022 );
	group.add( radio );
	group.traverse( o => { if ( o.isMesh ) { for ( const m of [ o.material ].flat() ) m.side = THREE.FrontSide; } } );
	// centred in x and z
	const b = new THREE.Box3().setFromObject( group ), c = b.getCenter( new THREE.Vector3() );		// (its parts' positions: the radio's group a child too)
	for ( const o of group.children ) { o.position.x -= c.x; o.position.z -= c.z; }
	return group;

}
