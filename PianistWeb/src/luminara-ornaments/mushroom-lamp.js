/**
 * The mushroom table lamp, built from the close-up 22a45a68 (the right panel's cabinet top; its inventory in
 * Footages.local/render/luminara-ornaments-1201/mushroom-lamp/inventory.md): a polished pale-gold dome shade (Ø 265,
 * a little flatter than a hemisphere, its side near vertical at a rolled rim, a small finial on its crown), its inside
 * white and lit, a frosted bulb under it; a slim polished rod (Ø 16) from a socket collar down to a flat drum base
 * (Ø 150 × 40, its top edge rounded, brushed). 0.39 m high. Glowing: the bulb and the shade's inside (userData.emissive);
 * its light a warm spot down from the bulb (userData.lights: the venue scales it with the sconces), a soft additive
 * halo under the rim.
 */
import * as THREE from 'three';
import { phys, envBlur } from './common.js';

/** A lathe round y from [ r, y ] points (a smooth surface; `seg` round). */
const lathe = ( pts, seg = 64 ) => new THREE.LatheGeometry( pts.map( ( [ r, y ] ) => new THREE.Vector2( r, y ) ), seg );

export function build() {

	const gold = envBlur( phys( { color: '#efd8b4', metalness: 1, roughness: 0.12, name: 'lampGold' } ), 0.3 );		// (paler than it reads: the room's light warm; the room it mirrors read soft: the ceiling's rings broad arcs, not contour lines, as the close-up's)
	const rod = phys( { color: '#efd8b4', metalness: 1, roughness: 0.16, anisotropy: 0.8, anisotropyRotation: Math.PI / 2, name: 'lampRod' } );		// (brushed along: its highlights two lines down it)
	const brushed = phys( { color: '#ecd4ae', metalness: 1, roughness: 0.22, name: 'lampGoldBrushed' } );
	const inside = phys( { color: '#fbf6ee', roughness: 0.6, emissive: new THREE.Color( '#ffdcb0' ), emissiveIntensity: 1.6, side: THREE.DoubleSide, name: 'lampShadeInside' } );
	const bulb = phys( { color: '#fff8ee', roughness: 0.4, emissive: new THREE.Color( '#ffdcb0' ), emissiveIntensity: 3, name: 'lampBulb' } );
	const group = new THREE.Group(), add = ( g, m ) => { const o = new THREE.Mesh( g, m ); o.castShadow = o.receiveShadow = true; group.add( o ); return o; };
	// the base: a flat drum, a fine step at its top, its top edge rounded
	const H = 0.038, Rb = 0.075;
	add( lathe( [ [ 0, 0 ], [ Rb - 0.002, 0 ], [ Rb, 0.002 ], [ Rb, H - 0.008 ], [ Rb - 0.0015, H - 0.003 ], [ Rb - 0.005, H - 0.0005 ], [ Rb - 0.009, H ], [ Rb - 0.0105, H + 0.0015 ], [ 0.02, H + 0.0018 ], [ 0, H + 0.0018 ] ], 96 ), brushed );
	// the rod's foot ring, the rod, the socket collar
	const r0 = H + 0.0018, top = 0.262;		// (the rod's top: the shade's rim's level less the collar)
	add( lathe( [ [ 0, r0 ], [ 0.011, r0 ], [ 0.011, r0 + 0.005 ], [ 0.0095, r0 + 0.008 ], [ 0, r0 + 0.008 ] ], 32 ), gold );
	add( new THREE.CylinderGeometry( 0.008, 0.008, top - r0, 32, 1, true ).translate( 0, ( top + r0 ) / 2, 0 ), rod );
	add( lathe( [ [ 0, top - 0.02 ], [ 0.0105, top - 0.02 ], [ 0.011, top - 0.016 ], [ 0.011, top + 0.004 ], [ 0.009, top + 0.006 ], [ 0, top + 0.006 ] ], 32 ), gold );
	// the bulb: a frosted half-sphere under the shade's crown
	add( new THREE.SphereGeometry( 0.03, 32, 16 ).scale( 1, 0.8, 1 ).translate( 0, top + 0.03, 0 ), bulb ).userData.noShadow = true;
	// the shade: a dome from its rim (y 0.275) to its crown (0.39 − finial), its side near vertical at the rim; a rolled lip
	const rim = 0.266, Rs = 0.1325, hs = 0.104, outer = [], inner = [];
	outer.push( [ Rs + 0.0025, rim - 0.0005 ], [ Rs + 0.003, rim + 0.0015 ], [ Rs + 0.0012, rim + 0.0035 ] );		// (the lip)
	for ( let k = 0; k <= 24; ++ k ) {

		const t = k / 24, a = t * Math.PI / 2;		// (a superellipse: fuller than a circle at its shoulder)
		const c = Math.cos( a ), s = Math.sin( a );
		outer.push( [ Rs * Math.pow( c, 0.9 ), rim + 0.004 + hs * Math.pow( s, 1.05 ) ] );

	}
	outer[ outer.length - 1 ][ 0 ] = 0;
	add( lathe( outer, 96 ), gold );
	for ( let k = 24; k >= 0; -- k ) {

		const a = k / 24 * Math.PI / 2, c = Math.cos( a ), s = Math.sin( a );
		inner.push( [ ( Rs - 0.0015 ) * Math.pow( c, 0.9 ), rim + 0.003 + ( hs - 0.0015 ) * Math.pow( s, 1.05 ) ] );

	}
	inner[ 0 ][ 0 ] = 0;
	inner.push( [ Rs + 0.0025, rim - 0.0005 ] );
	add( lathe( inner, 96 ), inside ).userData.noShadow = true;
	// the finial: a neck and a cap on the crown
	const cr = rim + 0.004 + hs;
	add( lathe( [ [ 0, cr - 0.002 ], [ 0.007, cr - 0.002 ], [ 0.006, cr + 0.006 ], [ 0.0045, cr + 0.009 ], [ 0.0045, cr + 0.012 ], [ 0.0085, cr + 0.014 ], [ 0.009, cr + 0.018 ], [ 0.0075, cr + 0.021 ], [ 0, cr + 0.022 ] ], 32 ), gold );
	// its light: a wide warm spot down from the bulb (the shade cuts it at ~65° off down: the pool on the shelf, the wall
	// behind lit below the rim), short range, no shadow (cost)
	const spot = new THREE.SpotLight( '#ffcf99', 4, 1.3, THREE.MathUtils.degToRad( 70 ), 0.5, 2 );
	spot.position.set( 0, top + 0.028, 0 ); spot.target.position.set( 0, 0, - 0.12 );		// (a little back: the wall behind it lit too)
	spot.name = 'lampLight';
	// its shadows: the ornaments beside it and its own rod on the shelf and the wall (a small map, soft; the bulb and the
	// shade's inside, round the light, cast none: userData.noShadow)
	spot.castShadow = true; spot.shadow.mapSize.set( 512, 512 ); spot.shadow.camera.near = 0.03; spot.shadow.camera.far = 1.3;
	spot.shadow.bias = - 0.0005; spot.shadow.normalBias = 0.01; spot.shadow.radius = 3;
	group.add( spot, spot.target );
	// a soft halo under the rim: a horizontal additive disc, a radial falloff, brightest round the bulb
	const cv = document.createElement( 'canvas' ); cv.width = cv.height = 128;
	const cx = cv.getContext( '2d' ), gr = cx.createRadialGradient( 64, 64, 0, 64, 64, 64 );
	gr.addColorStop( 0, 'rgba(255,226,186,0.9)' ); gr.addColorStop( 0.35, 'rgba(255,214,166,0.45)' ); gr.addColorStop( 0.8, 'rgba(255,200,150,0.08)' ); gr.addColorStop( 1, 'rgba(255,200,150,0)' );
	cx.fillStyle = gr; cx.fillRect( 0, 0, 128, 128 );
	const tex = new THREE.CanvasTexture( cv ); tex.colorSpace = THREE.SRGBColorSpace;
	const halo = new THREE.MeshBasicMaterial( { map: tex, color: new THREE.Color( 1.6, 1.6, 1.6 ), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: true, name: 'lampHalo' } );
	const disc = new THREE.Mesh( new THREE.CircleGeometry( Rs * 1.08, 48 ).rotateX( Math.PI / 2 ).translate( 0, rim - 0.003, 0 ), halo );
	disc.renderOrder = 2; disc.castShadow = disc.receiveShadow = false; disc.userData.noShadow = true; group.add( disc );
	group.userData.emissive = [ inside, bulb ];
	group.userData.lights = [ spot ];
	return group;

}
