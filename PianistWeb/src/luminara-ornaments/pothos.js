// The packed pothos ends at the pot. Continue its foliage over the shelf lip in one mesh,
// local to the pot's foot (+z into the room). Leave a gap above the armillary on the shelf below.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function pothosTrails( lip ) {

	const parts = [], V = ( ...args ) => new THREE.Vector3( ...args );
	const paint = ( g, color ) => {

		const c = new Float32Array( 3 * g.attributes.position.count );
		for ( let i = 0; i < c.length; i += 3 ) color.toArray( c, i );
		g.setAttribute( 'color', new THREE.BufferAttribute( c, 3 ) );
		parts.push( g );

	};
	const olive = new THREE.Color( '#657335' ), lime = new THREE.Color( '#b0b957' );
	for ( const [ x, drop ] of [ [ - 0.135, 0.25 ], [ - 0.055, 0.12 ], [ 0.02, 0.19 ], [ 0.105, 0.32 ], [ 0.16, 0.21 ] ] ) {

		const z = lip + 0.043 + 0.012 * Math.cos( 45 * x );
		const vine = new THREE.CatmullRomCurve3( [ V( x * 0.4, 0.19, 0.045 ), V( x, 0.21, 0.16 ), V( x, 0.12, lip ),
			V( x, 0.045, z ), V( x + 0.012, - drop * 0.45, z ), V( x - 0.008, - drop, z + 0.012 ) ] );
		paint( new THREE.TubeGeometry( vine, 24, 0.002, 5 ), olive );
		const count = Math.ceil( vine.getLength() / 0.036 );
		for ( let i = 2; i <= count; i ++ ) {

			const t = i / count, phase = 47 * x + i * 2.41, side = i % 2 ? - 1 : 1;
			const base = vine.getPointAt( t ), length = 0.092 - 0.039 * t + 0.009 * Math.sin( phase );
			// A creased midrib and two rounded lobes tapering to a drooping point.
			const p = [], index = [], tilt = 0.58 * Math.sin( phase );
			for ( const [ j, [ u, w ] ] of [ [ 0, 0 ], [ 0.08, 0.32 ], [ 0.32, 0.42 ], [ 0.62, 0.31 ], [ 1, 0 ] ].entries() ) {

				for ( const k of [ - 1, 0, 1 ] ) {

					const a = k * w, h = j === 1 && k ? - 0.055 : u;
					p.push( base.x + length * ( side * 0.48 * h + a ), base.y + length * ( - h + side * 0.4 * a ),
						base.z + length * ( 0.38 * Math.sin( u * 2.5 ) + tilt * a - Math.abs( a ) * 0.25 ) );
					if ( j && k < 1 ) {

						const n = j * 3 + k + 1;
						if ( j < 4 ) index.push( n - 3, n, n + 1 );
						if ( j > 1 ) index.push( n - 3, n + 1, n - 2 );

					}

				}

			}
			const g = new THREE.BufferGeometry();
			g.setAttribute( 'position', new THREE.Float32BufferAttribute( p, 3 ) ); g.setIndex( index ); g.computeVertexNormals();
			paint( g, olive.clone().lerp( lime, 0.45 + 0.4 * Math.sin( phase ) ) );

		}

	}
	for ( const g of parts ) g.deleteAttribute( 'uv' );
	return mergeGeometries( parts );

}
