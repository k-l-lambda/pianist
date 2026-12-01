/**
 * metronome: a pyramid metronome in a clear acrylic case, as the close-up 22a45a68 (the right panel's top shelf):
 * a satin champagne base box (a ring knob and a screw on its front, a knob on its right), a lip plate on it, a clear
 * truncated-pyramid case (flat-shaded, a thin bright edge at each corner), inside it a dark trapezoid scale with two
 * columns of light marks either side of a slot, a pendulum rod tilted a little left with a gold slider weight, brass
 * pins on the case's sides, a gold cross-arm with two bobs across the pendulum. Its base on y 0, its front +z; 0.31 m
 * high (the venue scales the shelves' procedural ornaments: PROC_SCALE). Detail inventory:
 * Footages.local/render/luminara-ornaments-1201/metronome/inventory.md.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { phys } from './common.js';
import { clearMaterial, setClearMode } from '../clearglass.js';

/** The scale's face: charcoal, a lighter slot down its middle, two columns of tick dots, a few numerals. */
function scaleTexture() {

	const W = 128, H = 512, c = document.createElement( 'canvas' );
	c.width = W; c.height = H;
	const g = c.getContext( '2d' );
	g.fillStyle = '#1d1b1a'; g.fillRect( 0, 0, W, H );
	g.fillStyle = '#6f6962'; g.fillRect( W * 0.38, 0, W * 0.24, H );		// (the slot: wider and paler than the face, the rod's track)
	g.fillStyle = '#a9a196'; g.fillRect( W * 0.46, 0, W * 0.08, H );
	for ( let k = 0; k < 18; ++ k ) {

		const y = 24 + k * ( H - 48 ) / 17;
		g.fillStyle = k % 3 === 0 ? '#e9d6ad' : '#c9b48a';
		for ( const x of [ 0.2, 0.8 ] ) { g.beginPath(); g.ellipse( W * x, y, 6, 4, 0, 0, 2 * Math.PI ); g.fill(); }
		

	}
	const t = new THREE.CanvasTexture( c );
	t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

/** A truncated pyramid's four sides (no caps): w0 × d0 at y0, w1 × d1 at y1, flat-shaded. */
function frustum( w0, d0, w1, d1, y0, y1 ) {

	const b = [ [ - w0 / 2, y0, d0 / 2 ], [ w0 / 2, y0, d0 / 2 ], [ w0 / 2, y0, - d0 / 2 ], [ - w0 / 2, y0, - d0 / 2 ] ];
	const t = [ [ - w1 / 2, y1, d1 / 2 ], [ w1 / 2, y1, d1 / 2 ], [ w1 / 2, y1, - d1 / 2 ], [ - w1 / 2, y1, - d1 / 2 ] ];
	const P = [];
	for ( let i = 0; i < 4; ++ i ) { const j = ( i + 1 ) % 4; P.push( ...b[ i ], ...b[ j ], ...t[ j ], ...b[ i ], ...t[ j ], ...t[ i ] ); }
	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) );
	g.computeVertexNormals();
	return g;

}

export function build() {

	const group = new THREE.Group(), mesh = ( g, m ) => { const o = new THREE.Mesh( g, m ); group.add( o ); return o; };
	const champagne = phys( { color: '#dcc49a', metalness: 1, roughness: 0.42 } );		// (warm, bright on its lit side)
	const brass = phys( { color: '#e0c48c', metalness: 1, roughness: 0.22 } );
	const darkBrass = phys( { color: '#8c7350', metalness: 1, roughness: 0.3 } );
	const silver = phys( { color: '#e4e4e2', metalness: 1, roughness: 0.18 } );
	const face = phys( { map: scaleTexture(), roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.2 } );
	const panelEdge = phys( { color: '#1d1b1a', roughness: 0.5 } );
	const glass = clearMaterial( { ior: 1.49, roughness: 0.02, thickness: 0.003, dispersion: 0.5, tint: '#f8fbfb', haze: 0.015, flatShading: true } );		// (near invisible: its edges carry it)
	const edge = clearMaterial( { ior: 1.49, roughness: 0.03, thickness: 0.008, dispersion: 0.5, tint: '#f4f8f8', haze: 0.12, mirror: 2.5, clearcoat: 0.6, clearcoatRoughness: 0.05 } );		// (a corner's polished thickness: bright lines)
	// the base box, a lip plate on it
	const bw = 0.14, bd = 0.12, bh = 0.072;		// (wider: the close-up's base 82 px across its 155 px height, seen turned)
	mesh( new RoundedBoxGeometry( bw, bh, bd, 3, 0.004 ).translate( 0, bh / 2, 0 ), champagne );
	mesh( new RoundedBoxGeometry( bw + 0.004, 0.005, bd + 0.004, 2, 0.002 ).translate( 0, bh + 0.0025, 0 ), champagne );
	// its front: a ring knob (lower left), a screw above it; its right side: a small knob
	const fz = bd / 2;
	mesh( new THREE.TorusGeometry( 0.0072, 0.0022, 10, 28 ).translate( - 0.026, 0.024, fz + 0.002 ), darkBrass );
	mesh( new THREE.CylinderGeometry( 0.0052, 0.0052, 0.004, 24 ).rotateX( Math.PI / 2 ).translate( - 0.026, 0.024, fz + 0.002 ), brass );
	mesh( new THREE.CylinderGeometry( 0.0036, 0.0036, 0.003, 20 ).rotateX( Math.PI / 2 ).translate( - 0.024, 0.05, fz + 0.0015 ), brass );
	mesh( new THREE.CylinderGeometry( 0.0045, 0.0045, 0.006, 20 ).rotateZ( Math.PI / 2 ).translate( bw / 2 + 0.003, 0.036, 0 ), darkBrass );
	// the case: a clear truncated pyramid from the lip's top, its corners thin bright rods, a small flat top
	const y0 = bh + 0.005, y1 = 0.31, w0 = 0.13, d0 = 0.108, w1 = 0.056, d1 = 0.042;
	mesh( frustum( w0, d0, w1, d1, y0, y1 - 0.004 ), glass );
	mesh( new RoundedBoxGeometry( w1 + 0.004, 0.006, d1 + 0.004, 2, 0.0025 ).translate( 0, y1 - 0.003, 0 ), edge );
	for ( const [ sx, sz ] of [ [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ] ] ) {

		const a = new THREE.Vector3( sx * w0 / 2, y0, sz * d0 / 2 ), b = new THREE.Vector3( sx * w1 / 2, y1 - 0.004, sz * d1 / 2 ), L = a.distanceTo( b );
		const rod = new THREE.CylinderGeometry( 0.0019, 0.0019, L, 8 ).translate( 0, L / 2, 0 );
		const o = mesh( rod, edge ); o.position.copy( a ); o.quaternion.setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() );

	}
	// the scale: a dark trapezoid panel, its face textured, set back a little inside the case
	{

		const h = 0.205, fw = 0.084, tw = 0.042, z = - 0.006, th = 0.006;		// (wide: filling the case to near its top)
		const s = new THREE.Shape(); s.moveTo( - fw / 2, 0 ); s.lineTo( fw / 2, 0 ); s.lineTo( tw / 2, h ); s.lineTo( - tw / 2, h ); s.closePath();
		const g = new THREE.ExtrudeGeometry( s, { depth: th, bevelEnabled: false } ).translate( 0, y0, z - th );
		// (the extrusion's caps: its UVs the shape's x, y; mapped to the texture's 0..1)
		const uv = g.attributes.uv, pos = g.attributes.position;
		for ( let i = 0; i < uv.count; ++ i ) uv.setXY( i, ( pos.getX( i ) + fw / 2 ) / fw, ( pos.getY( i ) - y0 ) / h );
		const o = mesh( g, [ face, panelEdge ] );
		o.userData.scale = true;

	}
	// the pendulum: a rod pivoted at the scale's foot, tilted a little left, a gold slider weight 40 % up its length
	{

		const p = new THREE.Group(), L = 0.2;
		p.add( new THREE.Mesh( new THREE.CylinderGeometry( 0.0014, 0.0014, L, 10 ).translate( 0, L / 2, 0 ), silver ) );
		const wgt = new THREE.Mesh( new THREE.CylinderGeometry( 0.0075, 0.009, 0.016, 6 ).translate( 0, 0.085, 0 ), brass );
		p.add( wgt );
		p.add( new THREE.Mesh( new THREE.SphereGeometry( 0.003, 12, 8 ).translate( 0, L, 0 ), silver ) );
		// the gold cross-arm across it at 40 % of its height, a bob at each end, a little lower than its middle (a V)
		const yA = 0.4 * L;
		for ( const s of [ 1, - 1 ] ) {

			const a = new THREE.Vector3( 0, yA, 0.004 ), b = new THREE.Vector3( s * 0.044, yA - 0.012, 0.004 ), len = a.distanceTo( b );
			const arm = new THREE.Mesh( new THREE.CylinderGeometry( 0.0011, 0.0011, len, 8 ).translate( 0, len / 2, 0 ), brass );
			arm.position.copy( a ); arm.quaternion.setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() );
			p.add( arm );
			p.add( new THREE.Mesh( new THREE.SphereGeometry( 0.0042, 14, 10 ).scale( 1, 1.3, 1 ).translate( b.x, b.y - 0.003, b.z ), brass ) );

		}
		p.add( new THREE.Mesh( new THREE.CylinderGeometry( 0.0032, 0.0032, 0.007, 12 ).rotateX( Math.PI / 2 ).translate( 0, yA, 0.004 ), brass ) );		// (its hub)
		p.position.set( 0, y0 + 0.012, 0.002 ); p.rotation.z = THREE.MathUtils.degToRad( 8 );
		group.add( p );

	}
	// brass pins on the case's slanted sides, 0.1 m up
	for ( const s of [ 1, - 1 ] ) {

		const y = y0 + 0.1, t = ( y - y0 ) / ( y1 - y0 ), x = s * ( w0 + ( w1 - w0 ) * t ) / 2;
		mesh( new THREE.CylinderGeometry( 0.003, 0.003, 0.006, 16 ).rotateZ( Math.PI / 2 ).translate( x + s * 0.002, y, 0.01 ), brass );

	}
	for ( const m of [ glass, edge ] ) setClearMode( m, false );		// (alpha glass until the venue sets its mode: its quality's)
	group.traverse( o => { if ( o.isMesh ) for ( const m of [ o.material ].flat() ) if ( ! m.userData.clear ) m.side = THREE.FrontSide; } );
	return group;

}
