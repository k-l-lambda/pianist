/** Gold-framed record on a geometric cream mount, upper right shelving in 22a45a68. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { phys } from './common.js';

function artwork() {

	const c = document.createElement( 'canvas' ); c.width = 440; c.height = 560;
	const g = c.getContext( '2d' );
	g.fillStyle = '#fff9ee'; g.fillRect( 0, 0, 440, 560 );
	g.fillStyle = '#eee2d3'; g.fillRect( 42, 45, 356, 470 );
	for ( const [ color, pts ] of [
		[ '#c5a484', [ [ 42, 315 ], [ 325, 45 ], [ 398, 45 ], [ 398, 123 ], [ 42, 474 ] ] ],
		[ '#86604e', [ [ 42, 360 ], [ 190, 250 ], [ 227, 390 ], [ 132, 478 ], [ 42, 478 ] ] ],
		[ '#fbf3e9', [ [ 126, 515 ], [ 398, 193 ], [ 398, 358 ], [ 275, 515 ] ] ],
		[ '#9a7760', [ [ 245, 515 ], [ 398, 342 ], [ 398, 515 ] ] ],
	] ) {

		g.beginPath(); for ( const p of pts ) g.lineTo( ...p ); g.closePath(); g.fillStyle = color; g.fill();

	}
	g.fillStyle = '#b39670'; g.fillRect( 203, 245, 2, 251 );
	const t = new THREE.CanvasTexture( c ); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
	return t;

}

export function build() {

	const group = new THREE.Group(), frame = new THREE.Group(); group.add( frame );
	const gold = phys( { color: '#e4bc80', metalness: 1, roughness: 0.22 } );
	frame.add( new THREE.Mesh( new RoundedBoxGeometry( 0.44, 0.56, 0.024, 2, 0.0025 ), gold ) );
	frame.add( new THREE.Mesh( new THREE.PlaneGeometry( 0.42, 0.54 ).translate( 0, 0, 0.0125 ), phys( { map: artwork(), roughness: 0.77 } ) ) );

	// Polar UVs: the specular highlight fans out across the grooves as the viewer moves.
	const disc = new THREE.RingGeometry( 0.044, 0.14, 128 );
	const { uv } = disc.attributes;
	for ( let i = 0; i < uv.count; ++ i ) uv.setXY( i, ( i % 129 ) / 128, Math.floor( i / 129 ) );
	const vinyl = phys( { color: '#392e2b', roughness: 0.21, anisotropy: 0.93, clearcoat: 0.2, clearcoatRoughness: 0.24 } );
	frame.add( new THREE.Mesh( disc.translate( - 0.015, 0.034, 0.014 ), vinyl ) );
	frame.add( new THREE.Mesh( new THREE.CircleGeometry( 0.044, 64 ).translate( - 0.015, 0.034, 0.014 ), phys( { color: '#c89368', roughness: 0.55 } ) ) );
	frame.add( new THREE.Mesh( new THREE.SphereGeometry( 0.0045, 16, 8 ).translate( - 0.015, 0.034, 0.014 ), gold ) );

	frame.rotation.x = - 0.14;
	const b = new THREE.Box3().setFromObject( frame, true );
	// The lean changes the projected height; size the complete assembly to 56 cm.
	frame.scale.setScalar( 0.56 / ( b.max.y - b.min.y ) );
	frame.position.set( 0, - b.min.y, - ( b.min.z + b.max.z ) / 2 ).multiplyScalar( frame.scale.x );
	return group;

}
